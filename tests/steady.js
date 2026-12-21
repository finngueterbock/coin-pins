// Layer 7: steadier closeups and the feed-ready check used when going back.
const { JSDOM } = require('jsdom');
const src = require('fs').readFileSync(process.argv[2], 'utf8');
const dom = new JSDOM('<!doctype html><head></head><body><div id="closeup"></div><div id="feed"></div></body>',
  { url: 'https://uk.pinterest.com/', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
Object.defineProperty(w, 'innerWidth', { value: 375 });
Object.defineProperty(w, 'innerHeight', { value: 765 });
Object.defineProperty(w, 'devicePixelRatio', { value: 2.875 });
let y = 0; Object.defineProperty(w, 'scrollY', { get: () => y });
// Layout stand-ins: images use data-w, tiles use data-top.
w.HTMLImageElement.prototype.getBoundingClientRect = function () { const cw = +this.dataset.w || 0; return { width: cw, height: cw, top: 0, left: 0, right: cw, bottom: cw }; };
w.HTMLDivElement.prototype.getBoundingClientRect = function () { const t = +(this.dataset.top ?? -9999); return { width: 175, height: 200, top: t, bottom: t + 200, left: 0, right: 175 }; };
w.Image = class { set src(u) { this._s = u; setTimeout(() => { this.naturalWidth = 1200; this.onload(); }, 5); } get src() { return this._s; } decode() { return Promise.resolve(); } };
w.eval('window.__COIN_DEBUG=false;' + src);
const d = w.document;
const out = (k, v) => console.log(k.padEnd(22), v);

// Stylesheet goes in once, in <head>.
setTimeout(() => {
  const css = [...d.querySelectorAll('style')].map((s) => s.textContent).join('');
  out('style in head:', d.head.contains([...d.querySelectorAll('style')].find((s) => s.textContent.includes('pin-closeup-image'))));
  out('quick-render rule:', /pin-closeup-image"\]:not\(\[data-test-id="closeup-container"\] \*\)[^}]*margin: 4px 12px 0/.test(css));
  out('no-fade rule:', /div\[style\*="transition"\] \{ transition: none !important/.test(css));
}, 10);

// Upgrade a closeup once, then re-render it with a fresh 236px <img>: the known
// upgrade must be applied within the mutation callback, before any timer runs.
d.getElementById('closeup').innerHTML = '<img id="first" data-w="352" src="https://i.pinimg.com/736x/aa/pin.jpg">';
setTimeout(() => {
  out('first upgraded:', d.getElementById('first').getAttribute('src').includes('/1200x/'));
  d.getElementById('closeup').innerHTML = '<img id="again" data-w="352" src="https://i.pinimg.com/236x/aa/pin.jpg">';
  Promise.resolve().then(() => Promise.resolve()).then(() => {
    out('re-render instant:', d.getElementById('again').getAttribute('src').replace('https://i.pinimg.com/', ''));
  });
}, 200);

// Feed ready: on "/", near where the pin was opened from, 2+ loaded tiles on screen.
setTimeout(() => {
  const ready = () => w.__coinFeedReady();
  y = 19623; w.dispatchEvent(new w.Event('touchstart')); // tap that opened the pin
  const feed = d.getElementById('feed');
  out('no tiles yet:', ready());
  feed.innerHTML = '<div data-grid-item data-top="100"><img></div><div data-grid-item data-top="320"><img></div><div data-grid-item><img></div>';
  const imgs = feed.querySelectorAll('img');
  imgs.forEach((i) => Object.defineProperty(i, 'naturalWidth', { value: 245 }));
  y = 0; out('tiles but at top:', ready());
  y = 19723; out('restored, loaded:', ready());
  Object.defineProperty(imgs[1], 'complete', { value: false }); out('only 1 loaded:', ready());
}, 400);
