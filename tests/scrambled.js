// Scrambled ad fields: Pinterest packs every pin's ad fields into one string that only its own code can read.
// fixtures/search-kitchen.json is a real "kitchen" search response (Dec 2026, 25 pins, 14 of them ads) cut down to
// the fields that matter. Ad ids, advertisers and tracking data are made up, and adFields holds what was in the pack.
// pack/unpack below stand in for Pinterest's scrambling: same behaviour, much simpler cipher.
const { JSDOM } = require('jsdom');
const src = require('fs').readFileSync(process.argv[2], 'utf8');
const fixture = require('./fixtures/search-kitchen.json');

const organic = fixture.filter((p) => !p.adFields.promoter).map((p) => p.id).join();
const pack = (key) => fixture.map(({ adFields, ...pin }) => ({ ...pin, [key]: btoa(JSON.stringify(adFields)).padEnd(5466, '=') }));
const unpack = (key, node) => {
  if (Array.isArray(node)) return Object.freeze(node.map((v) => unpack(key, v)));
  if (!node || typeof node !== 'object') return node;
  const out = Object.fromEntries(Object.entries(node).map(([k, v]) => [k, unpack(key, v)]));
  if (typeof out[key] === 'string') { Object.assign(out, JSON.parse(atob(out[key].replace(/=+$/, '')))); delete out[key]; }
  return out;
};
const sameAsOrganic = (pins) => pins.map((p) => p.id).join() === organic;

const load = (html, body) => {
  const w = new JSDOM(html, { url: 'https://uk.pinterest.com/search/pins/?q=kitchen', runScripts: 'outside-only', pretendToBeVisual: true }).window;
  w.XMLHttpRequest = class { get readyState() { return 4; } get responseType() { return ''; } get responseText() { return body; } get response() { return body; } };
  w.Response = Response; w.fetch = async () => new Response(body, { headers: { 'content-type': 'application/json' } });
  return w;
};

(async () => {
  // Search results, with two different keys because the name changes with every Pinterest release.
  for (const key of ['b8rh6hhx', 'q2w9zk4d']) {
    const w = load('<!doctype html><body></body>', JSON.stringify({ resource_response: { data: { results: pack(key) } } }));
    w.eval(src);
    const native = w.JSON.parse;
    w.JSON.parse = (t, r) => unpack(key, native(t, r)); // Pinterest's code loads
    // Its request code reads the raw text, then unscrambles it privately, not through JSON.parse.
    const pageSees = (text) => unpack(key, JSON.parse(text)).resource_response.data.results;
    const raw = JSON.parse(new w.XMLHttpRequest().responseText).resource_response.data.results;
    console.log(`${key} xhr: only organic pins:`, sameAsOrganic(pageSees(new w.XMLHttpRequest().responseText)), '| still packed:', raw.every((p) => key in p));
    console.log(`${key} fetch: only organic pins:`, sameAsOrganic(pageSees(await (await w.fetch('x')).text())));
  }

  // First screen: scrambled with a one-off key nothing can undo, but the HTML labels the ads.
  const w = load('<!doctype html><body></body>', '');
  const d = w.document;
  await new Promise((r) => w.addEventListener('load', r)); // jsdom's own load events first, then replay a slow page
  let state = 'loading';
  Object.defineProperty(d, 'readyState', { get: () => state });
  w.eval(src);
  const add = (html) => { const t = d.createElement('div'); t.innerHTML = html; d.body.append(...t.childNodes); };
  const tick = () => new Promise((r) => setTimeout(r, 5));
  add(`<script id="__PWS_INITIAL_PROPS__" type="application/json">${JSON.stringify({ results: pack('msv28p8n') })}</script>`);
  add('<script id="__PWS_INITIAL_PROPS_COMPLETE__" type="application/json">{}</script>');
  await tick();
  console.log('first screen: page held back:', !d.getElementById('__PWS_INITIAL_PROPS_COMPLETE__'));
  fixture.forEach((p, i) => add(`<div data-grid-item="true" class="tile"><template id="B:${i}"></template></div>`));
  fixture.forEach((p, i) => add(`<div hidden id="S:${i}"><div data-test-pin-id="${p.id}"><img src="${p.images['236x'].url}"></div>${p.adFields.promoter ? '<div>Sponsored<!-- -->​</div>' : ''}</div>`));
  add('<div aria-hidden="true"><div data-grid-item="true" id="bait"><a>Sponsored</a></div></div>');
  await tick();
  state = 'interactive';
  d.dispatchEvent(new w.Event('DOMContentLoaded'));
  await tick();
  console.log('first screen: page released:', !!d.getElementById('__PWS_INITIAL_PROPS_COMPLETE__'));
  console.log('first screen: data only organic:', sameAsOrganic(JSON.parse(d.getElementById('__PWS_INITIAL_PROPS__').textContent).results));
  const left = [...d.querySelectorAll('.tile template')].map((t) => ({ id: d.getElementById(t.id.replace('B', 'S')).firstChild.getAttribute('data-test-pin-id') }));
  console.log('first screen: tiles match data:', sameAsOrganic(left), '| none hidden:', [...d.querySelectorAll('.tile')].every((t) => t.style.display !== 'none'));
  console.log('bait tile left alone:', d.getElementById('bait').style.display !== 'none');
  process.exit(0);
})();
