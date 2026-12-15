'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
function fullscreenHarness({webkit = false, unsupported = false, reject = false, syncThrow = false, denied = false} = {}) {
  const listeners = {};
  const attrs = {};
  const button = {textContent: '', disabled: false, title: '', setAttribute: (key, value) => { attrs[key] = value; }, addEventListener: (type, fn) => { listeners['button:' + type] = fn; }};
  const status = {textContent: '', hidden: true};
  const calls = [];
  const document = {
    documentElement: {}, fullscreenElement: null, webkitFullscreenElement: null,
    getElementById: id => id === 'fullscreenButton' ? button : id === 'fullscreenStatus' ? status : null,
    addEventListener: (type, fn) => { listeners[type] = fn; }
  };
  const emit = () => listeners[webkit ? 'webkitfullscreenchange' : 'fullscreenchange']?.();
  const enter = function () {
    assert.equal(this, document.documentElement);
    calls.push('enter');
    if (syncThrow) throw new Error('blocked');
    if (reject) return Promise.reject(new Error('blocked'));
    document[webkit ? 'webkitFullscreenElement' : 'fullscreenElement'] = document.documentElement;
    emit();
    return webkit ? undefined : Promise.resolve();
  };
  const exit = function () {
    assert.equal(this, document);
    calls.push('exit');
    document[webkit ? 'webkitFullscreenElement' : 'fullscreenElement'] = null;
    emit();
    return webkit ? undefined : Promise.resolve();
  };
  if (!unsupported) {
    document.documentElement[webkit ? 'webkitRequestFullscreen' : 'requestFullscreen'] = enter;
    document[webkit ? 'webkitExitFullscreen' : 'exitFullscreen'] = exit;
    document[webkit ? 'webkitFullscreenEnabled' : 'fullscreenEnabled'] = !denied;
  }
  vm.runInNewContext(read('fullscreen.js'), {document});
  return {button, attrs, status, calls, document, emit, listeners, click: () => listeners['button:click']()};
}
const base = name => execFileSync('git', ['show', '801d76b2b439033faa07de0688759f87e2bc5e6a:' + name], {cwd: root, encoding: 'utf8'});

test('Русский интерфейс TCD Strategy сохраняет игровые селекторы и лицензию', () => {
  const html = read('index.html');
  assert.match(html, /<html lang="ru" translate="no">/);
  assert.match(html, /<meta name="google" content="notranslate">/);
  assert.match(html, /<title>TCD Strategy<\/title>/);
  assert.doesNotMatch(html, /\p{Script=Han}|Aether|encrypted|зашифрован/iu);
  assert.match(html, /Локальная игра/);
  const copy = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').replace(/TCD Strategy|WASD|Shift|SHIFT|Esc|ESC|Ctrl|F1|[QSPMI]/g, '');
  assert.doesNotMatch(copy, /[A-Za-z]{2,}/);
  for (const id of [...base('index.html').matchAll(/\bid="([^"]+)"/g)].map(m => m[1])) {
    assert.ok(html.includes(`id="${id}"`), `Сохранён id=${id}`);
  }
  for (const token of [...base('index.html').matchAll(/\b(?:class|data-difficulty|data-objective)="([^"]+)"/g)].map(m => m[0])) {
    assert.ok(html.includes(token), `Сохранён селектор ${token}`);
  }
  assert.equal(read('LICENSE'), base('LICENSE'));
});

test('Справка использует те же названия войск, что и игровой интерфейс', () => {
  const html = read('index.html');
  assert.doesNotMatch(html, /первопроходц|стражи|лучники/iu);
  assert.match(html, /Инженеры/);
  assert.match(html, /Гвардейцы/);
  assert.match(html, /стрелки/);
  assert.doesNotMatch(html, /без сервера/iu);
});

test('Синяя и угольная палитра заменяет зелёные и золотые цвета, сохраняя опасность', () => {
  const css = read('style.css');
  assert.match(css, /#2389ff|#168bff/i);
  assert.match(css, /system-ui/);
  assert.doesNotMatch(css, /YaHei|PingFang|KaiTi/);
  assert.match(css, /--danger:\s*#ff705f/);
  assert.match(css, /--enemy:\s*#ff755f/);
  for (const name of ['style.css', 'index.html', 'assets/favicon.svg']) {
    const source = read(name);
    const colors = [...source.matchAll(/#([0-9a-f]{6})(?:[0-9a-f]{2})?\b/gi)].map(m => [m[0], ...m[1].match(/../g).map(x => parseInt(x, 16))]);
    for (const m of source.matchAll(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g)) colors.push([m[0], +m[1], +m[2], +m[3]]);
    for (const [literal, r, g, b] of colors) {
      const green = g > r && g > b;
      const gold = r > g && g > b && r - b > 35 && g > 140;
      assert.ok(!green && !gold, `${name}: старый оттенок ${literal}`);
    }
  }
});

test('Полный экран включается только нажатием глобальной кнопки', async () => {
  const html = read('index.html');
  assert.equal([...html.matchAll(/id="fullscreenButton"/g)].length, 1);
  assert.match(html, /<script src="fullscreen.js"><\/script>/);
  assert.ok(html.indexOf('id="fullscreenButton"') > html.indexOf('id="helpScreen"'));
  const h = fullscreenHarness();
  assert.deepEqual(h.calls, []);
  assert.equal(h.attrs['aria-pressed'], 'false');
  assert.equal(h.button.textContent, 'На весь экран');
  assert.equal(h.attrs['aria-label'], 'Включить полноэкранный режим');
  assert.equal(h.button.title, h.attrs['aria-label']);
  await h.click();
  assert.deepEqual(h.calls, ['enter']);
  assert.equal(h.document.fullscreenElement, h.document.documentElement);
});

test('Кнопка выходит из полного экрана и синхронизируется после Esc', async () => {
  const h = fullscreenHarness();
  await h.click();
  assert.equal(h.attrs['aria-pressed'], 'true');
  assert.equal(h.button.textContent, 'В окне');
  assert.equal(h.attrs['aria-label'], 'Выйти из полноэкранного режима');
  assert.match(h.button.title, /Esc/);
  await h.click();
  assert.deepEqual(h.calls, ['enter', 'exit']);
  assert.equal(h.attrs['aria-pressed'], 'false');
  await h.click();
  h.document.fullscreenElement = null;
  h.emit();
  assert.equal(h.attrs['aria-pressed'], 'false');
  assert.equal(h.button.textContent, 'На весь экран');
});

test('Отказ браузера и синхронная ошибка показаны по-русски без необработанного отклонения', async () => {
  for (const options of [{reject: true}, {syncThrow: true}]) {
    const h = fullscreenHarness(options);
    await assert.doesNotReject(h.click());
    assert.equal(h.status.hidden, false);
    assert.match(h.status.textContent, /Не удалось.*полноэкранный режим/);
    assert.doesNotMatch(h.status.textContent, /blocked/);
    assert.equal(h.attrs['aria-pressed'], 'false');
    assert.equal(h.button.disabled, false);
  }
});

test('Недоступный или запрещённый полный экран отключает кнопку с объяснением', () => {
  for (const options of [{unsupported: true}, {denied: true}]) {
    const h = fullscreenHarness(options);
    assert.equal(h.button.disabled, true);
    assert.equal(h.attrs['aria-pressed'], 'false');
    assert.match(h.button.title, /не поддерживается|недоступен/);
    assert.match(h.attrs['aria-label'], /не поддерживается|недоступен/);
    assert.equal(h.status.hidden, false);
    assert.match(h.status.textContent, /Полноэкранный режим/);
    assert.deepEqual(h.calls, []);
  }
});

test('WebKit использует префиксные методы и событие для входа, выхода и Esc', async () => {
  const h = fullscreenHarness({webkit: true});
  assert.equal(h.button.disabled, false);
  await h.click();
  assert.equal(h.attrs['aria-pressed'], 'true');
  await h.click();
  assert.equal(h.attrs['aria-pressed'], 'false');
  assert.deepEqual(h.calls, ['enter', 'exit']);
  await h.click();
  h.document.webkitFullscreenElement = null;
  h.emit();
  assert.equal(h.attrs['aria-pressed'], 'false');
});

test('Глобальная кнопка имеет отдельное место рядом с HUD и видимую область статуса', () => {
  const css = read('style.css');
  assert.match(css, /\.fullscreen-button\s*\{[^}]*position:\s*fixed;[^}]*z-index:\s*40;/);
  assert.match(css, /\.top-actions\s*\{[^}]*margin-right:\s*150px;/);
  assert.match(css, /\.fullscreen-status\s*\{[^}]*position:\s*fixed;/);
  assert.match(css, /\.fullscreen-button:disabled/);
  assert.match(css, /\.fullscreen-status\[hidden\]/);
});

test('Событие ошибки WebKit показывает объяснение, успешная повторная попытка убирает его', async () => {
  const h = fullscreenHarness({webkit: true});
  assert.equal(typeof h.listeners.webkitfullscreenerror, 'function');
  h.listeners.webkitfullscreenerror();
  assert.equal(h.status.hidden, false);
  assert.match(h.status.textContent, /Не удалось/);
  await h.click();
  assert.equal(h.status.hidden, true);
  assert.equal(h.attrs['aria-pressed'], 'true');
});

test('Русские команды на обычном экране получают три широкие колонки и отдельную строку подсказок', () => {
  const css = read('style.css');
  assert.match(css, /@media\s*\(min-width:\s*1181px\)\s*\{[\s\S]*?\.command-grid\s*\{\s*grid-template-columns:\s*repeat\(3,\s*minmax\(110px,\s*1fr\)\)/);
  assert.match(css, /\.tip-rail,\s*\.control-hints\s*\{\s*bottom:\s*222px/);
});

test('Полный CSS сохраняет адаптивные правила и сбалансированные блоки', () => {
  const css = read('style.css').replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  for (const char of css) {
    if (char === '{') depth++;
    if (char === '}') depth--;
    assert.ok(depth >= 0);
  }
  assert.equal(depth, 0);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /\.minimap-panel\s*\{[^}]*transform:\s*scale\(0\.74\)/);
});

test('Основные кнопки сохраняют светлый текст на насыщенном синем фоне', () => {
  const css = read('style.css');
  assert.match(css, /background: linear-gradient\(100deg, #175fc2, #2389ff\)/);
  assert.match(css, /background: linear-gradient\(110deg, #175fc2, #2389ff\)/);
});
