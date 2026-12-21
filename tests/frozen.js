// Pinterest replaces window.JSON.parse after page load with a wrapper that hands
// back the feed's data array frozen (seen on the phone, Dec 2026). The filter must
// still remove ads, on fetch, XHR text and XHR json.
const src = require('fs').readFileSync(process.argv[2], 'utf8');
class FakeXHR { constructor() { this.readyState = 4; this.responseType = ''; this._t = ''; } }
Object.defineProperty(FakeXHR.prototype, 'responseText', { configurable: true, get() { return this._t; } });
Object.defineProperty(FakeXHR.prototype, 'response', { configurable: true, get() {
  if (this.responseType !== 'json') return this._t;
  return this._json || (this._json = deepFreeze(nativeParse(this._t))); } }); // browsers return the same object each read
global.window = { __COIN_DEBUG: false };
global.XMLHttpRequest = FakeXHR; require('./nodom');

const nativeParse = JSON.parse;
const deepFreeze = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(deepFreeze); Object.freeze(o); } return o; };

// Shape copied from a real UserHomefeedResource response (Dec 2026): the ad sits
// at data[5] with an opaque id and a promoter object, and no is_promoted field.
const pin = (id, extra = {}) => ({ id, type: 'pin', images: { '236x': {} }, promoter: null, sponsorship: null, is_promotable: true, ...extra });
const ad = pin('AVV2LpF0Tj83ockkijUuPExQLZGLiDMx_HwlpsUXgMM1v6O8E1DI24a3mvm-o4P8JDx6BpBeSV8DdO8451ZVl8c', {
  promoter: { id: '1', type: 'user', username: 'cletyalighting' }, ad_match_reason: 0, ad_data: {},
  promoted_is_removable: true, insertion_id: 'x', pin_promotion_id: '9', tracking_params: 'x' });
const feed = { resource_response: { status: 'success', data: ['108909', '459120', '102456', '421790', '665195']
  .map((id) => pin(id)).concat([ad], ['596656', '382524'].map((id) => pin(id))) } };
const body = JSON.stringify(feed);
window.fetch = async () => new Response(body, { headers: { 'content-type': 'application/json' } });

new Function('window', 'XMLHttpRequest', src)(window, FakeXHR);

// Now Pinterest's code loads and swaps JSON.parse for a freezing wrapper.
JSON.parse = function (t, r) { return deepFreeze(nativeParse(t, r)); };

const ids = (j) => j.resource_response.data.map((p) => p.id).join(',');
(async () => {
  const f = await (await window.fetch('x')).text();
  console.log('fetch:', ids(nativeParse(f)));
  const x = new FakeXHR(); x._t = body;
  console.log('xhr text:', ids(nativeParse(x.responseText)));
  const y = new FakeXHR(); y.responseType = 'json'; y._t = body;
  console.log('xhr json:', ids(y.response), '| same object twice:', y.response === y.response);
})();
