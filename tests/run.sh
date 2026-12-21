#!/usr/bin/env bash
# Runs the inject.js tests. Needs node and jsdom: (cd tests && npm install)
set -u
cd "$(dirname "$0")"
JS=../app/src/main/assets/inject.js
fail=0
check() { # name, command, expected substring...
  local name=$1 cmd=$2; shift 2
  local out; out=$(eval "$cmd" 2>&1)
  for want in "$@"; do
    if ! grep -qF -- "$want" <<<"$out"; then echo "FAIL $name: missing '$want'"; echo "$out" | sed 's/^/    /'; fail=1; return; fi
  done
  echo "ok   $name"
}
node --check "$JS" || exit 1
check "data: fetch + xhr pruning"   "node run.js $JS"     'fetch ids: ["1","3","4"] ["6"]' 'xhr text ids: 1,3,4' 'xhr json ids: 1,3,4' 'non-json untouched: not json'
check "data: real-shaped pins"      "node real.js $JS"    'PASS: organic kept' 'nested board/user objects intact: true'
check "dom: Sponsored by label"     "node feed.js $JS"    'omhu     HIDDEN' 'cavari   HIDDEN' 'late     HIDDEN' 'curtain  shown' 'closeup shown'
check "dom: closeup page guard"     "node closeup.js $JS" 'closeup  shown' 'r1       shown' 'r2       HIDDEN' 'r5       HIDDEN'
check "dom: app upsell"             "node dom.js $JS"     'Not now clicked: true' 'sheet hidden: true' 'header still visible: true' 'header button hidden: true' 'feed untouched: true'
check "dom: shopping tiles"         "node shop.js $JS"    'plain      shown' 'coffee     shown' 'price      HIDDEN' 'etsy       HIDDEN'
check "data: frozen JSON.parse"      "node frozen.js $JS"  'fetch: 108909,459120,102456,421790,665195,596656,382524' 'xhr text: 108909,459120,102456,421790,665195,596656,382524' 'xhr json: 108909,459120,102456,421790,665195,596656,382524 | same object twice: true'
check "dom: invisible-char labels"  "node invisible.js $JS" 'plain1   shown' 'Cletya   HIDDEN' 'plain2   shown' 'Soft     HIDDEN' 'plain3   shown' 'bare1    shown' 'BareAd   HIDDEN' 'bare2    shown'
check "dom: sharper closeups"       "node sharp.js $JS"   'big       1200x/aa/big.jpg' 'small     originals/aa/small.jpg' 'tile      736x/aa/tile.jpg' 'avatar    736x/aa/avatar.jpg' 'from236   1200x/aa/from236.jpg' 'late      1200x/aa/late.jpg' 'rs        75x75_RS/aa/rs.jpg' 'moved     1200x/aa/otherpin.jpg'
check "dom: steady closeups + back" "node steady.js $JS"  'style in head:         true' 'quick-render rule:     true' 'no-fade rule:          true' 'first upgraded:        true' 're-render instant:     1200x/aa/pin.jpg' 'no tiles yet:          false' 'tiles but at top:      false' 'restored, loaded:      true' 'only 1 loaded:         false'
check "data: scrambled ad fields"   "node scrambled.js $JS" 'b8rh6hhx xhr: only organic pins: true | still packed: true' 'b8rh6hhx fetch: only organic pins: true' 'q2w9zk4d xhr: only organic pins: true | still packed: true' 'q2w9zk4d fetch: only organic pins: true'
check "first screen: ads by label"  "node scrambled.js $JS" 'page held back: true' 'page released: true' 'data only organic: true' 'tiles match data: true | none hidden: true' 'bait tile left alone: true'
check "dom: app sheet on pin tap"   "node sheet.js $JS"     'closed once: true | page unlocked: true' 'closed again: true | never pressed Open app: true' 'hidden: true | page unlocked: true'
exit $fail
