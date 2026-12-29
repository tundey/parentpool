// Installing BoundFor on a phone or computer.
export const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const needsSafari = () => isApple() && /CriOS|FxiOS|EdgiOS|GSA|FBAN|FBAV|Instagram/.test(navigator.userAgent);

export function startWorker() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('Offline use is not available', e));
}
// Uses the browser's own prompt when there is one. Returns the steps to show otherwise.
export async function install() {
  const p = window.installPrompt;
  if (p) { window.installPrompt = null; p.prompt(); await p.userChoice; return null; }
  if (isApple()) return [...(needsSafari() ? ['Open this page in Safari.'] : []), 'Tap the Share button.', 'Scroll down and tap “Add to Home Screen”.', 'Tap “Add”.'];
  if (/Android/.test(navigator.userAgent)) return ['Open the browser menu, the three dots.', 'Tap “Install app” or “Add to Home screen”.', 'Tap “Install”.'];
  return ['Open this page in Chrome or Edge.', 'Choose the install icon at the right end of the address bar.', 'Choose “Install”.'];
}
