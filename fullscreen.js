(() => {
  'use strict';
  const button = document.getElementById('fullscreenButton');
  const root = document.documentElement;
  const request = root.requestFullscreen || root.webkitRequestFullscreen;
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  const permitted = root.requestFullscreen ? document.fullscreenEnabled : document.webkitFullscreenEnabled;
  const active = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  function syncState() {
    const enabled = active();
    const label = enabled ? 'Выйти из полноэкранного режима' : 'Включить полноэкранный режим';
    button.textContent = enabled ? 'В окне' : 'На весь экран';
    button.setAttribute('aria-pressed', String(enabled));
    button.setAttribute('aria-label', label);
    button.title = label + (enabled ? ' (Esc)' : '');
  }
  document.addEventListener('fullscreenchange', syncState);
  document.addEventListener('webkitfullscreenchange', syncState);
  syncState();
  const status = document.getElementById('fullscreenStatus');
  if (typeof request !== 'function' || typeof exit !== 'function' || permitted === false) {
    const message = 'Полноэкранный режим недоступен в этом браузере.';
    button.disabled = true;
    button.title = message;
    button.setAttribute('aria-label', message);
    status.textContent = message;
    status.hidden = false;
    return;
  }
  function showError() {
    status.textContent = 'Не удалось переключить полноэкранный режим. Проверьте разрешения браузера и попробуйте ещё раз.';
    status.hidden = false;
    syncState();
  }
  document.addEventListener('fullscreenerror', showError);
  document.addEventListener('webkitfullscreenerror', showError);
  button.addEventListener('click', async () => {
    status.hidden = true;
    status.textContent = '';
    try {
      if (active()) await exit.call(document);
      else await request.call(root);
    } catch {
      showError();
    }
    syncState();
  });
})();
