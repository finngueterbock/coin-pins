const { JSDOM } = require('jsdom');
const src = require('fs').readFileSync(process.argv[2], 'utf8');
const dom = new JSDOM('<!doctype html><body><div id="g"></div></body>', { runScripts: 'outside-only' });
const w = dom.window; w.eval('window.__COIN_DEBUG=false;' + src);
const d = w.document, g = d.getElementById('g');
const tiles = {
  plain: '<a><img src="x"><div>Japandi living room</div></a>',
  coffee: '<div>Cosy coffee shop corner</div>',
  price: '<div>Rattan lamp</div><span>£45.00</span>',
  etsy: '<div>Handmade rug</div><div>Etsy</div>',
  shoplabel: '<div>Boucle chair</div><span>Shop</span>',
  promoted: '<div>Sofa</div><span>Promoted</span>',
};
for (const [k, h] of Object.entries(tiles)) { const t = d.createElement('div'); t.setAttribute('data-grid-item',''); t.id = k; t.innerHTML = h; g.appendChild(t); }
setTimeout(() => {
  for (const k of Object.keys(tiles)) console.log(k.padEnd(10), d.getElementById(k).style.display === 'none' ? 'HIDDEN' : 'shown');
}, 50);
