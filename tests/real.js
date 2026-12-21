const src = require('fs').readFileSync(process.argv[2], 'utf8');
class X{}; global.window={__COIN_DEBUG:false}; global.XMLHttpRequest=X; require('./nodom');
// Field values copied from the user's real uk.pinterest.com responses
const organic = (id, extra={}) => ({ id, type:'pin', images:{'236x':{}}, image_signature:'x', domain:'Uploaded by user',
  is_promoted:false, promoter:null, sponsorship:null, is_active_ad:false, promoted_is_lead_ad:false,
  promoted_is_removable:false, is_promotable:true, is_quick_promotable:false, has_been_boost_promoted:false,
  product_pin_data:null, rich_metadata:null, board:{ id:'b1', type:'board', owner:{ id:'u1', type:'user', image_medium_url:'x' } },
  pinner:{ id:'u1', type:'user', is_ads_only_profile:false, ads_only_profile_site:null }, ...extra });
const feed = { resource_response: { data: [
  organic('446419381837749018'),                                            // lamp, keep
  organic('426856870955815478', { domain:'instagram.com', is_promotable:true }), // stairs, keep
  organic('835488168415427702', { domain:'ca.puma.com' }),                  // brand site, not a shop listing: keep
  organic('4600778990238202432', { domain:'decovive.com', rich_metadata:{ products:[] } }), // article, keep
  organic('741897738658277335', { domain:'etsy.com', rich_metadata:{ products:[{ offer_summary:{ price:'£173.68' } }] } }), // Etsy rug: shopping
  organic('395753886021142101', { domain:'urbanoutfitters.com', rich_metadata:{ products:[{ offer_summary:{ price:'£120' } }] } }), // priced product: shopping
  organic('AQNRHBUwgUXcShM88k6_AbVFXgggVKfSepWS-AdsAxFd1DLfOxGXrt9bKezdsmPl8XzNLP447rt55LlBM1J-ssk', { domain:'aldi.co.uk' }), // ad by id
  organic('111', { is_promoted:true }),                                       // ad by flag
  organic('222', { promoter:{ id:'549765162926' } }),                         // ad by promoter
]}};
window.fetch=async()=>new Response(JSON.stringify(feed),{headers:{'content-type':'application/json'}});
new Function('window','XMLHttpRequest',src)(window,X);
window.fetch('x').then(r=>r.json()).then(j=>{
  const ids=j.resource_response.data.map(p=>p.id);
  console.log('kept:', ids.join(', '));
  const want=['446419381837749018','426856870955815478','835488168415427702','4600778990238202432'];
  console.log(JSON.stringify(ids)===JSON.stringify(want) ? 'PASS: organic kept, ads + shopping removed' : 'FAIL');
  console.log('nested board/user objects intact:', j.resource_response.data.every(p=>p.board && p.board.owner && p.pinner));
});
