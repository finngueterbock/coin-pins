const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8');
// Minimal browser stubs
class FakeXHR { constructor(){ this.readyState=4; this.responseType=''; this._t=''; } }
Object.defineProperty(FakeXHR.prototype,'responseText',{configurable:true,get(){return this._t;}});
Object.defineProperty(FakeXHR.prototype,'response',{configurable:true,get(){return this.responseType==='json'?JSON.parse(this._t):this._t;}});
global.window = { __COIN_DEBUG:false, fetch: async () => new Response(JSON.stringify(feed), {headers:{'content-type':'application/json'}}) };
global.XMLHttpRequest = FakeXHR;
require('./nodom');
const feed = { resource_response: { data: [
  {id:'1', type:'pin', images:{}, title:'nice room'},
  {id:'2', type:'pin', images:{}, title:'buy this sofa', is_promoted:true, promoter:{id:'x'}},
  {id:'3', type:'pin', images:{}, title:'rug', promoter:null, is_promoted:false},
  {id:'4', nested:{items:[{id:'5',type:'pin',images:{},promoter:{id:'y'}},{id:'6'}]}}
]}};
new Function('window','XMLHttpRequest', src.replace(/window\./g,'window.'))(window, XMLHttpRequest);
(async () => {
  const r = await window.fetch('x'); const j = await r.json();
  console.log('fetch ids:', JSON.stringify(j.resource_response.data.map(p=>p.id)), JSON.stringify(j.resource_response.data[2].nested.items.map(p=>p.id)));
  const x = new FakeXHR(); x._t = JSON.stringify(feed);
  console.log('xhr text ids:', JSON.parse(x.responseText).resource_response.data.map(p=>p.id).join(','));
  console.log('xhr response ids:', JSON.parse(x.response).resource_response.data.map(p=>p.id).join(','));
  const y = new FakeXHR(); y.responseType='json'; y._t = JSON.stringify(feed);
  console.log('xhr json ids:', y.response.resource_response.data.map(p=>p.id).join(','));
  const z = new FakeXHR(); z._t = 'not json';
  console.log('non-json untouched:', z.responseText);
})();
