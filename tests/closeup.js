const { JSDOM } = require('jsdom');
const src = require('fs').readFileSync(process.argv[2], 'utf8');
const dom = new JSDOM('<!doctype html><body><main id="page"></main></body>', { runScripts: 'outside-only' });
const w = dom.window; w.eval('window.__COIN_DEBUG=false;' + src);
const d = w.document;
const t = (id, l) => `<div id="${id}"><a><img src="i.jpg"></a><div><span>T</span>${l ? `<span>${l}</span>` : ''}</div></div>`;
// Closeup page rendered in one go: main pin with exact price + related grid with an ad
d.getElementById('page').innerHTML =
  `<section id="closeup"><div><img src="big.jpg"></div><div><h1>Rattan lamp</h1><span>£30</span><span>Etsy</span></div></section>` +
  `<section id="related"><div class="col">${t('r1')}${t('r2','Sponsored')}${t('r3')}</div><div class="col">${t('r4')}${t('r5','£12')}</div></section>`;
setTimeout(() => {
  for (const id of ['closeup','related','r1','r2','r3','r4','r5']) console.log(id.padEnd(8), d.getElementById(id).style.display === 'none' ? 'HIDDEN' : 'shown');
}, 80);
