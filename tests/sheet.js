// The "better in the app" sheet that comes up when a pin is tapped (markup from the phone, Dec 2026).
// Pinterest opens the pin once the sheet is closed, so it must be closed, not just hidden.
const { JSDOM } = require('jsdom');
const src = require('fs').readFileSync(process.argv[2], 'utf8');
const w = new JSDOM('<!doctype html><body><div id="feed">feed</div></body>',
  { url: 'https://uk.pinterest.com/', runScripts: 'outside-only', pretendToBeVisual: true }).window;
const d = w.document;
w.eval(src);

let closed = 0; let openedApp = 0;
const tapPin = () => {
  d.body.style.touchAction = 'none'; // Pinterest locks the page behind the sheet
  const host = d.createElement('div');
  host.innerHTML = `<div role="dialog" aria-label="" style="position:fixed">
    <div data-test-id="mobile-modal-mask-overlay" role="button" tabindex="0" aria-label="Mobile sign-up modal mask"></div>
    <div data-test-id="mobile-signup-mask" style="position:fixed"><div data-test-id="appUpsell-iframe">
      <div data-test-id="appUpsell-continue"><button aria-label="close icon background" type="button"></button></div>
      <h3>Pinterest is better in the app</h3><div>Continue in the app for the full experience</div>
      <button type="button" id="open"><div>Open app</div></button></div></div></div>`;
  host.querySelector('[data-test-id="appUpsell-continue"] button').onclick = () => { closed++; host.remove(); d.body.style.touchAction = 'auto'; };
  host.querySelector('#open').onclick = () => { openedApp++; };
  d.body.append(host);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  tapPin(); await wait(20);
  console.log('first tap: closed once:', closed === 1, '| page unlocked:', d.body.style.touchAction !== 'none');
  tapPin(); await wait(20);
  console.log('second tap: closed again:', closed === 2, '| never pressed Open app:', openedApp === 0);
  // A sheet with nothing to press is still hidden, without leaving the page locked.
  d.body.style.touchAction = 'none';
  d.body.insertAdjacentHTML('beforeend', '<div role="dialog" id="bare" style="position:fixed"><h3>Pinterest is better in the app</h3></div>');
  await wait(20);
  console.log('no close button: hidden:', d.getElementById('bare').style.display === 'none', '| page unlocked:', d.body.style.touchAction !== 'none');
  process.exit(0);
})();
