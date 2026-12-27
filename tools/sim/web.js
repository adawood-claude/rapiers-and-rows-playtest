// Headless harness: runs the web demo's own game engine (play/index.html) in jsdom.
// The web demo mirrors the iOS engine, so balance measured here tracks the app.
const fs = require('fs');
const { JSDOM } = require('jsdom');

function load(htmlPath, extraModes) {
  let html = fs.readFileSync(htmlPath, 'utf8');
  html = html.replace(/<link[^>]*>/g, '').replace(/<script[^>]+src=[^>]*><\/script>/g, '');
  // Export internals instead of starting the draw loop.
  const hook = `window.__matOf = matOf; window.__sim = { MODES, get G() { return G; }, newGame, update, move, rotate, hardDrop, choose,
    collides, cellsOf, setDifficulty, rotMat, get lastResult() { return lastResult; } };`;
  const i = html.lastIndexOf('  requestAnimationFrame(frame);\n})();');
  if (i < 0) throw new Error('hook point not found');
  html = html.slice(0, i) + hook + '\n})();' + html.slice(i + '  requestAnimationFrame(frame);\n})();'.length);
  if (extraModes) html = html.replace('  const MODES = {', '  const MODES = {\n' + extraModes);
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: false, url: 'https://example.test/play/',
    beforeParse(w) {
      const noop = new Proxy(function () {}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(4) }) : noop), apply: () => noop, set: () => true });
      w.HTMLCanvasElement.prototype.getContext = () => noop;
      w.HTMLCanvasElement.prototype.toDataURL = () => '';
      w.requestAnimationFrame = () => 0;
      w.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
      w.fetch = () => Promise.reject(new Error('offline'));
      w.Image = class { set src(v) {} };
      w.console.warn = () => {}; w.console.error = () => {};
    },
  });
  const S = dom.window.__sim;
  if (!S) throw new Error('engine did not load');
  S.window = dom.window;
  return S;
}
module.exports = { load };
