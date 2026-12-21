const { JSDOM } = require('jsdom');
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8');
const dom = new JSDOM(`<!doctype html><html><body>
<header role="banner" style="position:fixed"><input type="search"><a id="hdr" href="#">Open app</a></header>
<div id="feed"><div data-grid-item>nice sofa</div></div>
<script type="application/json" id="d">{"x":"Open app now"}</script>
</body></html>`, { runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.eval('window.__COIN_DEBUG=false;' + src);
const d = w.document;
const wait = () => new Promise(r => setTimeout(r, 50));
(async () => {
  await wait();
  // Case 1: modal with a Not now button
  d.body.style.overflow = 'hidden';
  const m = d.createElement('div'); m.setAttribute('role','dialog');
  m.innerHTML = '<p>Things look better in the app</p><button id="nn">Not now</button><button>Open</button>';
  let clicked = false; d.body.appendChild(m); m.querySelector('#nn').addEventListener('click', () => clicked = true);
  // click listener added after append; MutationObserver fires async so it's in time
  await wait(); await wait();
  console.log('modal Not now clicked:', clicked);
  // Case 2: fixed sheet with no dismiss button
  const s = d.createElement('div'); s.style.position = 'fixed';
  s.innerHTML = '<div><span>Get the app for the best experience</span></div><a href="intent://x">Open</a>';
  d.body.appendChild(s); await wait();
  console.log('sheet hidden:', s.style.display === 'none', '| scroll unlocked:', d.body.style.overflow === '');
  // Case 3: header button must hide only the button
  console.log('header still visible:', d.querySelector('header').style.display !== 'none', '| header button hidden:', d.getElementById('hdr').style.display === 'none');
  // Case 4: normal content untouched
  console.log('feed untouched:', d.getElementById('feed').style.display === '');
})();
