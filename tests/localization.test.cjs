'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'game.js'), 'utf8');
const baseline = execFileSync('git', ['show', 'main:game.js'], { cwd: root, encoding: 'utf8' });
// Node ships Acorn for its own parser tooling: no installed dependency is needed.
// Fail explicitly if a future Node release removes this internal bundled copy.
const bundled = process.binding('natives')['internal/deps/acorn/acorn/dist/acorn'];
assert.ok(bundled, 'Run with a Node version containing bundled Acorn (verified on Node 26)');
const parserModule = { exports: {} };
new Function('exports', 'module', bundled)(parserModule.exports, parserModule);
const acorn = parserModule.exports;
function tokens(text) {
  acorn.parse(text, { ecmaVersion: 'latest' });
  return [...acorn.tokenizer(text, { ecmaVersion: 'latest' })].map(token => ({
    type: token.type.label, raw: text.slice(token.start, token.end), start: token.start,
  }));
}
function skeleton(text) {
  return tokens(text).map(({ type, raw }) => [type, ['string', 'template'].includes(type) ? '<text>' : raw]);
}
function permittedText(raw) {
  return /\p{Script=Han}/u.test(raw) || /#[a-f\d]{6}\b|rgba\(/i.test(raw) ||
    /^(?:["'](?:CORE|MISSION ACCOMPLISHED|OPERATION FAILED|GRID 07 \/\/ AETHER BASIN|SECTOR R-13)["']|DEPLOY |\/min)/.test(raw);
}
test('all Chinese interface text is localized', () => {
  assert.doesNotMatch(source, /\p{Script=Han}/u);
});
test('decorative English labels and income units are Russian', () => {
  const oldLabels = tokens(source).filter(({ type, raw }) =>
    ['string', 'template'].includes(type) &&
    /\b(?:CORE|MISSION ACCOMPLISHED|OPERATION FAILED|GRID 07|AETHER BASIN|SECTOR R-13|DEPLOY)\b|\/min\b/.test(raw));
  assert.deepEqual(oldLabels, []);
  assert.match(source, /TCD Strategy/);
  assert.match(source, /\/мин/);
});
test('friendly faction and cosmetic effects use electric blue rather than teal or gold', () => {
  const body = source.slice(source.indexOf('function teamColor'), source.indexOf('function teamDark'));
  assert.match(body, /bright \? "#168bff" : "#2389ff"/);
  assert.match(body, /"#ffb1a6" : "#ff7563"/);
  assert.doesNotMatch(source, /#(?:65f6d2|9affe9|ffd49a|d5bf86|11201c|16271f|1a2820)\b/i);
});
test('lexer preserves nested template expressions, regex and escaped quotes', () => {
  const a = 'const x = `old ${fn({a: `inner ${value + 1}`}, /["`]/)} end`; // ignored';
  const b = 'const x = `новый ${fn({a: `внутри ${value + 1}`}, /["`]/)} конец`; /* ignored */';
  assert.deepEqual(skeleton(a), skeleton(b));
  assert.notDeepEqual(skeleton(a), skeleton(b.replace('value + 1', 'value + 2')));
  assert.notDeepEqual(skeleton(a), skeleton(b.replace('fn(', 'other(')));
  assert.deepEqual(skeleton('const s = "a\\\"b";'), skeleton('const s = "text";'));
});
function maskedSource(text) {
  let end = 0;
  let result = '';
  for (const token of tokens(text)) {
    if (!['string', 'template'].includes(token.type)) continue;
    result += text.slice(end, token.start) + '<text>';
    end = token.start + token.raw.length;
  }
  return result + text.slice(end);
}
test('functions, control flow, whitespace and comments are byte-identical outside string chunks', () => {
  // Template interpolation expressions stay in the comparison, not hidden by a regex.
  assert.equal(maskedSource(source), maskedSource(baseline));
});
test('all non-string tokens, including numbers and template expressions, match main', () => {
  assert.deepEqual(skeleton(source), skeleton(baseline));
  const numbers = text => tokens(text).filter(token => token.type === 'num').map(token => token.raw);
  assert.deepEqual(numbers(source), numbers(baseline));
});
test('machine strings, selectors, entity kinds, commands and APIs remain unchanged', () => {
  const before = tokens(baseline);
  const after = tokens(source);
  assert.equal(after.length, before.length);
  before.forEach((token, index) => {
    if (['string', 'template'].includes(token.type) && !permittedText(token.raw)) {
      assert.equal(after[index].raw, token.raw, `Protected string at original offset ${token.start}`);
    }
  });
});
