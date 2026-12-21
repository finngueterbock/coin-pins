// coin pins: strips promoted pins from Pinterest's data before the page renders it.
// Injected at document start by MainActivity. Layers:
//   1. fetch and XMLHttpRequest responses (infinite scroll, search, related pins)
//   2. inline JSON <script> blocks (the first page of the feed, server-rendered)
//   3. a DOM fallback that hides any grid tile still labelled as an ad
//   4. "better in the app" nags
//   5. shopping clutter (price tags, shop labels, chosen shop names)
//   6. sharper pin closeups (swap the stretched 736px image for a bigger one)
//   7. steadier closeups (no size jump or fade) and a feed-ready check that
//      MainActivity uses to cover the blank moment when going back to the feed
(() => {
  if (window.__coinPins) return;
  window.__coinPins = true;

  const DEBUG = window.__COIN_DEBUG === true;
  const log = (...a) => { if (DEBUG) console.log('[coin]', ...a); };

  // Keep the browser's own JSON functions. Pinterest replaces window.JSON.parse
  // with a wrapper that returns feed arrays frozen, so editing its result in
  // place throws (confirmed on the phone, Dec 2026). This script runs at
  // document start, before Pinterest's code, so these are the native ones.
  const parse = JSON.parse;
  const stringify = JSON.stringify;

  // Settings. Shopping pins (shop domains below, product pins, anything with a
  // price) are hidden while HIDE_SHOPPING is true. Edit SHOP_WORDS to taste.
  const HIDE_SHOPPING = true;
  const SHOP_WORDS = ['etsy', 'amazon', 'temu', 'shein', 'aliexpress', 'ebay'];
  // Swap a pin's closeup image for a sharper version once it is on screen.
  const SHARP_CLOSEUPS = true;
  // Keep the closeup image still while it opens (see layer 7).
  const STEADY_CLOSEUPS = true;

  // Ad markers, taken from real uk.pinterest.com feed data (Dec 2026). Every
  // organic pin carries these as false/null. NOT is_promotable: that is true on
  // ordinary pins (it means "could be promoted"), so never match on it.
  //   is_promoted / isPromoted  true on ads
  //   promoter, sponsorship     null on organic pins
  //   is_active_ad, promoted_is_lead_ad
  //   id                        ads use a long opaque id ("AQNRHB...") where
  //                             organic pins use a plain number
  const looksLikePin = (o) =>
    o.type === 'pin' ||
    (o.id != null && o.type !== 'user' && o.type !== 'board' && ('images' in o || 'image_signature' in o));
  const isAdId = (id) => typeof id === 'string' && /^A[\w-]{40,}$/.test(id);
  const isPromoted = (o) => {
    if (o.is_promoted === true || o.isPromoted === true) return true;
    if (!looksLikePin(o)) return false;
    return (o.promoter != null && typeof o.promoter === 'object') ||
      o.sponsorship != null ||
      o.is_active_ad === true ||
      o.promoted_is_lead_ad === true ||
      isAdId(o.id);
  };

  // Shopping pins: a shop domain from SHOP_WORDS, product pin data, or product
  // metadata with a price. Removed at the data level so no gap is left.
  const isShopping = (o) => {
    if (!HIDE_SHOPPING || !looksLikePin(o)) return false;
    const dom = String(o.domain || '').toLowerCase();
    if (SHOP_WORDS.some((w) => dom === `${w}.com` || dom.startsWith(`${w}.`) || dom.includes(`.${w}.`))) return true;
    if (o.product_pin_data) return true;
    const prods = o.rich_metadata && o.rich_metadata.products;
    return Array.isArray(prods) && prods.some((p) => p && p.offer_summary && p.offer_summary.price);
  };

  // Discovery: report any key that looks ad-related and has a truthy value.
  const AD_KEY = /promot|sponsor|advert|(^|_)ads?(_|$)/i;
  const seenKeys = new Set();
  const discover = (o) => {
    if (!DEBUG) return;
    for (const k of Object.keys(o)) {
      if (AD_KEY.test(k) && o[k] && !seenKeys.has(k)) {
        seenKeys.add(k);
        let sample;
        try { sample = stringify(o[k]).slice(0, 120); } catch (_) { sample = String(o[k]); }
        log('ad-ish keys:', k, '=', sample, '| sibling keys:', Object.keys(o).slice(0, 25).join(','));
      }
    }
  };

  // Since late Dec 2026 Pinterest sends every pin, ad or not, with its ad fields
  // (promoter, the ad id, is_promoted...) scrambled into one string under a key
  // that changes with each release. In the raw data an ad looks like an ordinary
  // pin. The page's own JSON.parse puts the fields back, so ask it which pins are
  // ads, then drop those from the raw data. The page still gets its data in the
  // form it expects. Returns the set of raw pin objects that are really ads.
  // adImages: image hashes already known to be ads (first screen only, see 2b).
  const NO_ADS = new Set();
  const hiddenAds = (root, adImages) => {
    const pageParse = JSON.parse;
    if (pageParse === parse && !adImages) return NO_ADS; // not replaced (yet): nothing can unscramble
    const pins = [];
    const collect = (node, depth) => {
      if (depth > 40 || node === null || typeof node !== 'object') return;
      const inArray = Array.isArray(node);
      for (const k of Object.keys(node)) {
        const v = node[k];
        if (inArray && v && typeof v === 'object' && looksLikePin(v)) pins.push(v);
        collect(v, depth + 1);
      }
    };
    collect(root, 0);
    if (!pins.length) return NO_ADS;
    if (adImages) return new Set(pins.filter((pin) => adImages.has(pin.image_signature)));
    const ads = new Set();
    try {
      // Keyed, not a list: the page's parser leaves out pins it can't read.
      const box = {};
      pins.forEach((pin, i) => { box[`pin${i}`] = pin; });
      const open = pageParse(stringify(box));
      pins.forEach((pin, i) => { const o = open[`pin${i}`]; if (o && isPromoted(o)) ads.add(pin); });
    } catch (e) {
      log('unscrambling failed:', String(e));
    }
    return ads;
  };

  // Walk any JSON tree and drop promoted objects from every array. Never edits
  // the input: anything that changes is rebuilt as a copy, so frozen or sealed
  // data (see parse above) is fine. Returns { value, removed }; value is the
  // original object when nothing was removed.
  const clean = (node, depth, st) => {
    if (depth > 40 || node === null || typeof node !== 'object') return node;
    if (Array.isArray(node)) {
      let changed = false;
      const out = [];
      for (const v of node) {
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          discover(v);
          if (st.ads.has(v) || isPromoted(v) || isShopping(v)) { st.dropped.push(v); changed = true; continue; }
        }
        const c = clean(v, depth + 1, st);
        if (c !== v) changed = true;
        out.push(c);
      }
      return changed ? out : node;
    }
    discover(node);
    let copy = null;
    for (const k of Object.keys(node)) {
      const v = node[k];
      const c = clean(v, depth + 1, st);
      if (c !== v) { if (!copy) copy = { ...node }; copy[k] = c; }
    }
    return copy || node;
  };
  const prune = (node, adImages) => {
    const st = { dropped: [], ads: hiddenAds(node, adImages) };
    const value = clean(node, 0, st);
    return { value, removed: st.dropped.length, dropped: st.dropped };
  };

  const looksJson = (s) => typeof s === 'string' && /^\s*[[{]/.test(s);

  const cleanText = (text, where) => {
    if (!looksJson(text)) return text;
    let data;
    try { data = parse(text); } catch (_) { return text; } // not JSON after all
    try {
      const { value, removed } = prune(data);
      if (removed) { log(`removed ${removed} from ${where}`); return stringify(value); }
    } catch (e) {
      log(`clean failed for ${where}:`, String(e)); // never fail silently: this hid the frozen-array bug
    }
    return text;
  };

  // 1a. fetch
  const origFetch = window.fetch;
  if (origFetch) {
    window.fetch = async function (...args) {
      const res = await origFetch.apply(this, args);
      try {
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('json')) return res;
        const text = await res.clone().text();
        const out = cleanText(text, 'fetch');
        if (out === text) return res;
        return new Response(out, { status: res.status, statusText: res.statusText, headers: res.headers });
      } catch (_) {
        return res;
      }
    };
  }

  // 1b. XMLHttpRequest: override the response getters so the page only ever sees clean data.
  const XHR = XMLHttpRequest.prototype;
  const rtDesc = Object.getOwnPropertyDescriptor(XHR, 'responseText');
  const rDesc = Object.getOwnPropertyDescriptor(XHR, 'response');
  const textCache = new WeakMap();
  const jsonCache = new WeakMap(); // browser-parsed response object -> cleaned copy

  const cleanXhrText = (xhr, raw) => {
    const hit = textCache.get(xhr);
    if (hit && hit.raw === raw) return hit.out;
    const out = cleanText(raw, 'xhr');
    textCache.set(xhr, { raw, out });
    return out;
  };

  if (rtDesc && rtDesc.get) {
    Object.defineProperty(XHR, 'responseText', {
      configurable: true,
      get() {
        const raw = rtDesc.get.call(this);
        return this.readyState === 4 ? cleanXhrText(this, raw) : raw;
      },
    });
  }
  if (rDesc && rDesc.get) {
    Object.defineProperty(XHR, 'response', {
      configurable: true,
      get() {
        const raw = rDesc.get.call(this);
        if (this.readyState !== 4) return raw;
        const t = this.responseType;
        if (t === '' || t === 'text') return cleanXhrText(this, raw);
        if (t === 'json' && raw && typeof raw === 'object') {
          if (!jsonCache.has(raw)) {
            let out = raw;
            try {
              const { value, removed } = prune(raw);
              if (removed) { out = value; log(`removed ${removed} from xhr(json)`); }
            } catch (e) { log('clean failed for xhr(json):', String(e)); }
            jsonCache.set(raw, out);
          }
          return jsonCache.get(raw);
        }
        return raw;
      },
    });
  }

  // 2. Inline JSON blocks. Pinterest's bundle reads these after they're parsed, so
  //    rewriting them as they land in the DOM gets the first screen too.
  const cleanScript = (el) => {
    if (el.__coinDone) return;
    el.__coinDone = true;
    const type = (el.getAttribute('type') || '').toLowerCase();
    if (!type.includes('json') || (el.id === PROPS && document.readyState === 'loading')) return; // PROPS: see 2b
    const before = el.textContent;
    const after = cleanText(before, `inline script #${el.id || '?'}`);
    if (after !== before) el.textContent = after;
  };

  // 2b. The first screen. The server sends it twice: as inline JSON, scrambled with
  //     a one-off key that JSON.parse can't undo, and as finished HTML, where ads do
  //     have a "Sponsored" label. So let the HTML say which pins are ads (matched by
  //     image) and drop those from both before Pinterest starts up. Its code waits
  //     for the PROPS_DONE element before reading the JSON, so that element is held
  //     back until the HTML is complete (about 0.1 s on the phone, Dec 2026).
  const PROPS = '__PWS_INITIAL_PROPS__';
  const PROPS_DONE = '__PWS_INITIAL_PROPS_COMPLETE__';
  let held = null;
  const holdFirstScreen = (el) => {
    if (held || el.id !== PROPS_DONE || document.readyState !== 'loading') return;
    held = el;
    el.removeAttribute('id');
    document.addEventListener('DOMContentLoaded', () => {
      try { cleanFirstScreen(); } catch (e) { log('first screen clean-up failed:', String(e)); }
      held.id = PROPS_DONE; // always: Pinterest never starts without it
    }, { once: true, capture: true });
  };

  const imageHash = (url) => (/\/([0-9a-f]{32})\.\w+$/.exec(url || '') || [])[1];
  const cleanFirstScreen = () => {
    const props = document.getElementById(PROPS);
    if (!props) return;
    // A tile is drawn empty with a <template id="B:n">, and its contents sit in a
    // hidden <div id="S:n"> further down until React moves them in.
    const tiles = [];
    for (const tile of document.querySelectorAll('[data-grid-item]')) {
      if (isBait(tile)) continue;
      const slot = tile.querySelector('template[id^="B:"]');
      const body = (slot && document.getElementById(slot.id.replace('B:', 'S:'))) || tile;
      const hashes = Array.from(body.querySelectorAll('img'), (i) => imageHash(i.getAttribute('src'))).filter(Boolean);
      tiles.push({ tile, body, hashes, ad: hasAdLabel(body) });
    }
    const adImages = new Set(tiles.filter((t) => t.ad).flatMap((t) => t.hashes));
    const before = props.textContent;
    const { value, removed, dropped } = prune(parse(before), adImages);
    if (!removed) return;
    props.textContent = stringify(value);
    // Take the same tiles out of the HTML, so it still matches the data.
    const gone = new Set(dropped.map((o) => o.image_signature));
    for (const t of tiles) {
      if (!t.hashes.some((h) => gone.has(h))) continue;
      t.tile.remove();
      if (t.body !== t.tile) t.body.remove();
    }
    log(`removed ${removed} from the first screen`);
  };

  // 3. DOM fallback for anything that slipped through layers 1 and 2.
  //    [data-grid-item] is the real tile wrapper (confirmed on the phone, Dec 2026).
  const AD_LABEL = /^(promoted|promoted by|sponsored|ad)$/i;

  // Pinterest pads ad labels with invisible characters ("Sponsored" + U+200B on
  // the phone, Dec 2026) so exact matches fail. trim() does not remove these.
  const INVISIBLE = /[\u00AD\u200B-\u200F\u2060-\u2064\uFEFF]/g;
  const norm = (s) => String(s || '').replace(INVISIBLE, '').trim();

  // 5. Shopping clutter on screen: price tags, shop labels, shop names
  //    (settings at the top of the file).
  const PRICE = /(^|\s)[£$€]\s?\d/;
  const SHOP_LABEL = /^(shop|shop now|shop the look|buy|buy now|available at .+|free shipping|in stock|sale)$/i;
  const SHOP_WORD = new RegExp(`\\b(${SHOP_WORDS.join('|')})\\b`, 'i');

  // Pinterest plants a 1px, off-screen tile labelled "Sponsored" to see whether
  // something hides it. It is not an ad and takes no space, so leave it alone.
  const isBait = (el) => !!el.closest('[aria-hidden="true"]');

  const hasAdLabel = (root) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (AD_LABEL.test(norm(n.textContent))) return true;
    return false;
  };

  const hideTile = (tile) => {
    if (tile.__coinChecked || isBait(tile)) return;
    for (const el of tile.querySelectorAll('div, span, a, p, h2, h3')) {
      if (el.childElementCount !== 0) continue;
      const t = norm(el.textContent);
      if (!t) continue;
      let why = null;
      if (AD_LABEL.test(t)) why = 'ad label';
      else if (HIDE_SHOPPING && (PRICE.test(t) || SHOP_LABEL.test(t) || SHOP_WORD.test(t))) why = `shopping: ${t.slice(0, 40)}`;
      if (why) {
        tile.style.setProperty('display', 'none', 'important');
        tile.__coinChecked = true;
        log('hid a tile:', why);
        relayout();
        return;
      }
    }
  };

  // 3b. Label-first fallback that doesn't rely on Pinterest's markup. Find a text
  //     node that is exactly an ad label (or an exact price / shop name), climb to
  //     the tile around it, hide it. Exact matches only, so a pin description that
  //     mentions a price never takes out a whole page.
  const EXACT_PRICE = /^[£$€]\s?\d[\d,.]*$/;
  const EXACT_SHOP = new RegExp(`^(${SHOP_WORDS.join('|')})$`, 'i');
  const labelWhy = (t) => {
    if (AD_LABEL.test(t)) return 'ad label';
    if (HIDE_SHOPPING && (EXACT_PRICE.test(t) || SHOP_LABEL.test(t) || EXACT_SHOP.test(t))) return `shopping: ${t}`;
    return null;
  };
  const hasImg = (el) => el.tagName === 'IMG' || !!el.querySelector('img, video');

  // The tile is the first ancestor that holds an image and sits next to at
  // least one sibling that also holds an image (other tiles in the column).
  // A tile holds a few images at most, and so do its neighbours. That stops a
  // pin's closeup page (one big image next to a whole related-pins grid) from
  // being mistaken for a tile.
  const imgCount = (el) => (el.tagName === 'IMG' ? 1 : el.querySelectorAll('img, video').length);
  const isTileSized = (el) => { const n = imgCount(el); return n >= 1 && n <= 3; };
  // On the phone (Dec 2026) a feed tile is a [data-grid-item] about 20 levels
  // above its "Sponsored" label, so use that when present and climb as a fallback.
  const findTile = (el) => {
    const item = el.closest('[data-grid-item]');
    if (item) return item;
    for (let i = 0; el && el !== document.body && i < 30; i++, el = el.parentElement) {
      const p = el.parentElement;
      if (!p) return null;
      if (!hasImg(el)) continue;
      if (!isTileSized(el)) return null; // climbed past tile level: give up
      if (Array.from(p.children).some((c) => c !== el && isTileSized(c))) return el;
    }
    return null;
  };

  const hideByLabel = (textNode) => {
    const t = norm(textNode.textContent);
    if (!t || t.length > 40) return;
    const why = labelWhy(t);
    if (!why) return;
    const el = textNode.parentElement;
    if (!el || el.closest('script, style, noscript, template')) return;
    const tile = findTile(el);
    if (!tile || tile.__coinHidden || isBait(tile)) return;
    tile.__coinHidden = true;
    tile.style.setProperty('display', 'none', 'important');
    log('hid a tile by label:', why);
    relayout();
  };

  const scanLabels = (root) => {
    if (root.nodeType === Node.TEXT_NODE) { hideByLabel(root); return; }
    if (!(root instanceof Element)) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) hideByLabel(n);
  };

  // Pinterest's masonry grid positions tiles absolutely; a resize event makes it
  // re-measure, which should close the gap a hidden tile leaves. Debounced.
  let relayoutTimer = 0;
  const relayout = () => {
    clearTimeout(relayoutTimer);
    relayoutTimer = setTimeout(() => window.dispatchEvent(new Event('resize')), 150);
  };

  // 4. "Things look better in the app" nags. Matched by text, not class names,
  //    because Pinterest's classes are generated and change between releases.
  const UPSELL = /better in the app|open (the )?app|get the (pinterest )?app|use the app|download the app|continue in (the )?app|try the app|in the pinterest app/i;
  const DISMISS = /^(not now|maybe later|no thanks|close( icon( background)?| button)?|dismiss|continue (to|in|on) (the )?(web|website|browser)|stay (on|in) (the )?(web|website|browser)|use (the )?(web|website|browser)( instead)?)$/i;

  const isOverlay = (el) => {
    if (el.getAttribute('role') === 'dialog' || el.getAttribute('aria-modal') === 'true') return true;
    const pos = getComputedStyle(el).position;
    return pos === 'fixed' || pos === 'sticky';
  };

  const unlockScroll = () => {
    for (const el of [document.documentElement, document.body]) {
      if (!el) continue;
      if (el.style.overflow === 'hidden') el.style.overflow = '';
      if (el.style.touchAction === 'none') el.style.touchAction = '';
    }
  };

  const NAV = 'input, form, nav, [role="navigation"], [role="search"], [role="banner"]';

  const killUpsell = (textNode) => {
    let el = textNode.parentElement;
    if (!el || el.closest('script, style, noscript, template')) return;

    // An "Open app" button inside real navigation (header, search bar): hide just the button.
    const clickable = el.closest('a, button, [role="button"]');
    const navHost = el.closest(NAV) || (clickable && clickable.parentElement && clickable.parentElement.closest(NAV));
    let overlay = null;
    let banner = null;
    for (let i = 0; el && el !== document.body && i < 25; i++, el = el.parentElement) {
      if (isOverlay(el)) overlay = el; // keep climbing: the outermost overlay is the whole sheet
      else if (!overlay && el.offsetWidth >= innerWidth * 0.9 && el.offsetHeight > 0 &&
               el.offsetHeight < innerHeight * 0.35) banner = el;
    }
    const target = overlay || banner;
    if (target && target.querySelector(NAV) || navHost) {
      if (clickable && !clickable.__coinUpsell) {
        clickable.__coinUpsell = true;
        clickable.style.setProperty('display', 'none', 'important');
        log('upsell: hid button in navigation', stringify(norm(textNode.textContent).slice(0, 60)));
      }
      return;
    }
    if (!target || target.__coinUpsell) return;
    target.__coinUpsell = true;

    // Press the site's own "Not now" or close button rather than hiding the nag.
    // On a new sign-in, tapping a pin on the home feed brings up a "better in the
    // app" sheet first, and the pin only opens once that sheet is closed. Hidden
    // but not closed, it left the feed dead (seen on the phone, Dec 2026). Its
    // close button is labelled "close icon background".
    const buttons = target.querySelectorAll('button, [role="button"], a');
    for (const b of buttons) {
      const label = norm(b.getAttribute('aria-label') || b.textContent);
      if (DISMISS.test(label)) {
        b.click();
        setTimeout(() => { target.__coinUpsell = false; }, 1000); // the sheet may come back
        log('upsell: clicked', stringify(label));
        setTimeout(unlockScroll, 300);
        return;
      }
    }
    target.style.setProperty('display', 'none', 'important');
    unlockScroll();
    log('upsell: hid', overlay ? 'overlay' : 'banner', stringify(norm(textNode.textContent).slice(0, 60)));
  };

  const scanUpsell = (root) => {
    if (root.nodeType === Node.TEXT_NODE) {
      if (UPSELL.test(norm(root.textContent))) killUpsell(root);
      return;
    }
    if (!(root instanceof Element)) return;
    if (!UPSELL.test(norm(root.textContent))) return; // cheap pre-check
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (UPSELL.test(norm(n.textContent))) killUpsell(n);
    }
  };

  // 6. Sharper closeups. A pin's closeup reuses whatever file its feed tile
  //    loaded (736px, or even 236px just after launch), with no srcset, stretched
  //    to about 1000 device pixels on the phone (Dec 2026). That appears instantly
  //    from cache, so leave it, fetch the 1200px version (else the original) and
  //    swap it in once decoded.
  const PINIMG_SIZED = /^(https:\/\/i\.pinimg\.com\/)(\d+)x(\/.+)$/; // 236x, 474x, 736x... (not 75x75_RS avatars)
  const nextFrame = (cb) => (window.requestAnimationFrame ? requestAnimationFrame(cb) : setTimeout(cb, 16));
  const sharpen = (img) => {
    const src = img.currentSrc || img.src || '';
    if (img.__coinSharp === src) return;
    const m = PINIMG_SIZED.exec(src);
    if (!m || +m[2] >= 1200 || img.closest('[data-grid-item]')) return; // feed tiles are small enough already
    const w = img.getBoundingClientRect().width;
    if (w < innerWidth * 0.6 || w * (window.devicePixelRatio || 1) <= +m[2] * 1.1) return; // may not be laid out yet: retried
    const [, prefix, , rest] = m;
    img.__coinSharp = src;
    const tryNext = (sizes) => {
      if (!sizes.length) return;
      const url = prefix + sizes[0] + rest;
      const pre = new Image();
      pre.onerror = () => tryNext(sizes.slice(1));
      pre.onload = () => {
        if (pre.naturalWidth <= (img.naturalWidth || 0)) return; // not actually sharper
        Promise.resolve(pre.decode ? pre.decode() : null).catch(() => {}).then(() => {
          if ((img.currentSrc || img.src) !== src) return; // page moved on to another pin
          img.removeAttribute('srcset');
          img.src = url;
          remember(rest, url);
          log('sharper closeup:', sizes[0], pre.naturalWidth + 'px');
        });
      };
      pre.src = url;
    };
    tryNext(['1200x', 'originals']);
  };
  // Files already upgraded once. Pinterest renders the closeup twice and resets
  // src when it does; applying a known upgrade straight away (this runs before
  // the next paint) avoids a frame or two of the blurry version each time.
  const sharpened = new Map(); // "/ab/cd/ef/name.jpg" -> bigger URL
  const remember = (rest, url) => {
    sharpened.set(rest, url);
    if (sharpened.size > 300) sharpened.delete(sharpened.keys().next().value);
  };
  const reapply = (img) => {
    const m = PINIMG_SIZED.exec(img.getAttribute('src') || '');
    const big = m && +m[2] < 1200 && sharpened.get(m[3]);
    if (!big) return false;
    img.removeAttribute('srcset');
    img.src = big;
    return true;
  };
  const scanSharp = (root) => {
    if (!SHARP_CLOSEUPS || !(root instanceof Element)) return;
    const imgs = (root.tagName === 'IMG' ? [root] : Array.from(root.querySelectorAll('img[src*="i.pinimg.com/"]')))
      .filter((i) => !i.closest('[data-grid-item]') && !reapply(i));
    if (!imgs.length) return;
    // Check after layout, then again in case the closeup was still settling.
    nextFrame(() => imgs.forEach(sharpen));
    setTimeout(() => imgs.forEach(sharpen), 400);
    setTimeout(() => imgs.forEach(sharpen), 1200);
  };
  // A smaller file finishing loading is another chance to upgrade it.
  document.addEventListener('load', (e) => { if (SHARP_CLOSEUPS && e.target.tagName === 'IMG') sharpen(e.target); }, true);

  const scan = (root) => {
    scanSharp(root);
    scanUpsell(root);
    scanLabels(root);
    if (!(root instanceof Element)) return;
    if (root.tagName === 'SCRIPT') { holdFirstScreen(root); cleanScript(root); return; }
    if (root.id === PROPS_DONE) holdFirstScreen(root);
    const done = root.querySelector(`#${PROPS_DONE}`);
    if (done) holdFirstScreen(done);
    root.querySelectorAll('script').forEach(cleanScript);
    if (root.matches('[data-grid-item]')) hideTile(root);
    root.querySelectorAll('[data-grid-item]').forEach(hideTile);
  };

  // 7a. Steadier closeups. Opening a pin, Pinterest first draws a quick version
  //     of the closeup with the image box overflowing its column (full 376px
  //     wide at the very top), then ~0.5 s later the real one (352px, 12px in,
  //     4px down), so the picture visibly shrinks. The sharper copy also fades in
  //     over 0.5 s, twice. Measured on the phone, Dec 2026. Give the quick version
  //     the final geometry, and show the sharper copy as soon as it is ready.
  const STEADY_CSS = `
    [data-test-id="closeup-body-portrait"] [data-test-id="pin-closeup-image"]:not([data-test-id="closeup-container"] *) {
      margin: 4px 12px 0 !important; width: calc(100% - 24px) !important; }
    [data-test-id="pin-closeup-image"] div[style*="transition"] { transition: none !important; }`;
  const steadyStyle = document.createElement('style');
  steadyStyle.textContent = STEADY_CSS;
  const ensureStyle = () => {
    if (!STEADY_CLOSEUPS || steadyStyle.isConnected) return;
    const host = document.head || document.documentElement; // nothing exists yet at document start
    if (host) host.appendChild(steadyStyle);
  };

  // 7b. Back to the feed. Pinterest redraws the feed at the top, jumps to the old
  //     position, then draws the tiles there a frame or two later (a white flash).
  //     MainActivity covers that with a snapshot of the feed and asks this when
  //     the real feed is ready to show: back at roughly the position the pin was
  //     opened from, with loaded images on screen.
  let feedY = null;
  addEventListener('touchstart', () => { if (location.pathname === '/') feedY = scrollY; }, { capture: true, passive: true });
  window.__coinFeedReady = () => {
    if (location.pathname !== '/') return false;
    if (feedY != null && Math.abs(scrollY - feedY) > innerHeight / 2) return false;
    let loaded = 0;
    for (const t of document.querySelectorAll('[data-grid-item]')) {
      const r = t.getBoundingClientRect();
      if (!r.height || r.bottom <= 0 || r.top >= innerHeight) continue;
      const i = t.querySelector('img');
      if (i && i.complete && i.naturalWidth > 0) loaded++;
    }
    return loaded >= 2;
  };

  new MutationObserver((muts) => {
    ensureStyle();
    for (const m of muts) {
      if (m.type === 'characterData') { hideByLabel(m.target); continue; }
      if (m.type === 'attributes') { scanSharp(m.target); continue; } // an <img> reused for another pin
      m.addedNodes.forEach(scan);
      // Tiles fill in lazily; re-check the tile that owns a changed subtree.
      const tile = m.target instanceof Element && m.target.closest('[data-grid-item]');
      if (tile && !tile.__coinChecked) hideTile(tile);
    }
  }).observe(document, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['src'] });

  // If injected late (fallback path), sweep whatever is already on the page.
  ensureStyle();
  if (document.documentElement) scan(document.documentElement);

  log('injected', location.href);
})();
