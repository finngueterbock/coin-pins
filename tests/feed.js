const { JSDOM } = require('jsdom');
const src = require('fs').readFileSync(process.argv[2], 'utf8');
const dom = new JSDOM('<!doctype html><body><div id="grid"></div><div id="closeup"><img src="big.jpg"><p>Lamp, was £45 now £30</p><span>£30</span></div></body>', { runScripts: 'outside-only' });
const w = dom.window; w.eval('window.__COIN_DEBUG=false;' + src);
const d = w.document, grid = d.getElementById('grid');
let resizes = 0; w.addEventListener('resize', () => resizes++);
// Mimic the screenshot: two columns of tiles, image link + footer with title and label.
const tile = (id, title, label) => `<div id="${id}" style="position:absolute"><div><a href="/pin/1"><img src="i.jpg"></a></div>` +
  `<div><div><span>${title}</span></div>${label ? `<div><span>${label}</span></div>` : ''}<button>…</button></div></div>`;
grid.innerHTML = `<div class="col">${tile('curtain','')}${tile('omhu','OMHU','Sponsored')}${tile('monkey','')}</div>` +
                 `<div class="col">${tile('washer','')}${tile('cavari','Cavari Bathrooms','Sponsored')}${tile('bath','')}</div>`;
setTimeout(() => {
  // Lazy label: text node changes from '' to 'Sponsored' later
  const late = d.createElement('div'); late.innerHTML = tile('late','Brand','x'); d.querySelector('.col').appendChild(late.firstChild);
  setTimeout(() => { d.querySelector('#late span:last-of-type') ; const sp = d.querySelectorAll('#late span'); sp[sp.length-1].firstChild.data = 'Sponsored';
    setTimeout(() => {
      for (const id of ['curtain','omhu','monkey','washer','cavari','bath','late']) console.log(id.padEnd(8), d.getElementById(id).style.display === 'none' ? 'HIDDEN' : 'shown');
      console.log('closeup', d.getElementById('closeup').style.display === 'none' ? 'HIDDEN (bad)' : 'shown');
      console.log('resize nudges:', resizes);
    }, 300);
  }, 20);
}, 50);
