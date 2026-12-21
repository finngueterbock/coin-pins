// Sharper closeups: on the phone (Dec 2026) a pin's closeup <img> is the 736px
// file (or the 236px one just after launch), 352 CSS px wide at devicePixelRatio
// 2.875 (about 1012 device px), sometimes laid out a few hundred ms late.
const { JSDOM } = require('jsdom');
const src = require('fs').readFileSync(process.argv[2], 'utf8');
const dom = new JSDOM('<!doctype html><body><div id="feed"></div><div id="closeup"></div></body>', { runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
Object.defineProperty(w, 'innerWidth', { value: 375 });
Object.defineProperty(w, 'devicePixelRatio', { value: 2.875 });
// No layout in jsdom: give each image the width it has on the phone.
w.HTMLImageElement.prototype.getBoundingClientRect = function () { const cw = this.dataset.late && Date.now() < late ? 0 : +this.dataset.w; return { width: cw, height: cw, top: 0, left: 0, right: cw, bottom: cw }; };
// The CDN: 1200x exists for "big", only originals exist for "small".
const loads = [];
const late = Date.now() + 250; // 'late' images have no width until then
w.Image = class { set src(u) { this._s = u; loads.push(u.replace('https://i.pinimg.com/', ''));
  setTimeout(() => { if (/1200x\/aa\/small/.test(u)) return this.onerror(); this.naturalWidth = /1200x/.test(u) ? 1200 : 2400; this.onload(); }, 5); }
  get src() { return this._s; } decode() { return Promise.resolve(); } };
w.eval('window.__COIN_DEBUG=false;' + src);
const d = w.document;
const img = (id, size, name, cw, extra = '') => `<img id="${id}" data-w="${cw}" src="https://i.pinimg.com/${size}/aa/${name}.jpg" ${extra}>`;

d.getElementById('feed').innerHTML = `<div data-grid-item="true">${img('tile', '736x', 'tile', 175)}</div>`;
d.getElementById('closeup').innerHTML = img('big', '736x', 'big', 352) + img('small', '736x', 'small', 352) +
  img('avatar', '736x', 'avatar', 30) + img('from236', '236x', 'from236', 352) + img('late', '736x', 'late', 352, 'data-late="1"') +
  img('rs', '75x75_RS', 'rs', 352) + img('moved', '736x', 'moved', 352);
// "moved": the page switches this <img> to another pin before the bigger one arrives.
setTimeout(() => { d.getElementById('moved').src = 'https://i.pinimg.com/736x/aa/otherpin.jpg'; }, 20);

setTimeout(() => {
  for (const id of ['big', 'small', 'tile', 'avatar', 'from236', 'late', 'rs', 'moved'])
    console.log(id.padEnd(9), d.getElementById(id).getAttribute('src').replace('https://i.pinimg.com/', ''));
  console.log('fetched:', loads.sort().join(' '));
}, 1500);
