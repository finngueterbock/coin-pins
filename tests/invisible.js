// Real ad label on the phone (Dec 2026): "Sponsored" + U+200B zero-width space,
// about 20 levels below its [data-grid-item] tile. Also checks the label-only
// climb (no data-grid-item) copes with deep nesting.
const { JSDOM } = require('jsdom');
const src = require('fs').readFileSync(process.argv[2], 'utf8');
const dom = new JSDOM('<!doctype html><body><div id="grid"></div><div id="bare"></div></body>', { runScripts: 'outside-only' });
const w = dom.window; w.eval('window.__COIN_DEBUG=false;' + src);
const d = w.document;

const nest = (n, inner) => '<div>'.repeat(n) + inner + '</div>'.repeat(n);
// Image part, then a footer with the advertiser name and the label, as captured.
const card = (name, label, gridItem) =>
  `<div ${gridItem ? 'data-grid-item="true" role="listitem"' : ''} id="${name}">` +
  nest(8, `<div data-test-id="pin">${nest(3, '<img src="i.jpg">')}` +
    nest(8, `<div title="${name}">${name}</div>` + (label ? `<div class="subtle">${label}</div>` : '')) + '</div>') +
  '</div>';

d.getElementById('grid').innerHTML = [card('plain1', '', true), card('Cletya', 'Sponsored​', true),
  card('plain2', '', true), card('Soft', 'Spon­sored', true), card('plain3', '', true)].join('');
d.getElementById('bare').innerHTML = [card('bare1', '', false), card('BareAd', '​Promoted﻿', false), card('bare2', '', false)].join('');

setTimeout(() => {
  for (const id of ['plain1', 'Cletya', 'plain2', 'Soft', 'plain3', 'bare1', 'BareAd', 'bare2'])
    console.log(id.padEnd(8), d.getElementById(id).style.display === 'none' ? 'HIDDEN' : 'shown');
}, 300);
