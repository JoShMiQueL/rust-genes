#!/bin/bash
# blood-e2e.sh — real E2E tests in Blood Browser (no Chromium anywhere).
# Validates the full app: UI loads, solver API, labeling endpoints.
# NOTE: OCR tests run in bloodwright+chromium (Blood Browser lacks SIMD128
# in the experimental Windows build, so ONNX Runtime can't run there yet).
BB="$LOCALAPPDATA/Programs/Blood Browser/blood-browser.exe"
URL="http://localhost:8480/"

pass=0
fail=0

check() {
  local name="$1" script="$2" expected="$3"
  local got
  got=$("$BB" eval --script "$script" "$URL" 2>/dev/null | tr -d '\n')
  if [ "$got" = "$expected" ]; then
    echo "PASS $name"
    pass=$((pass + 1))
  else
    echo "FAIL $name: got $got expected $expected"
    fail=$((fail + 1))
  fi
}

echo "=== Blood Browser app E2E ==="

check "page boots with scanner objects" \
  "typeof window.RustScanner" \
  '"function"'

check "solver module present" \
  "typeof window.scanFrameStructure" \
  '"function"'

check "ocr engine object exists (webgpu or wasm in full browsers)" \
  "typeof window.ocrEngine" \
  '"object"'

check "pool UI initialized" \
  "document.getElementById('pool') !== null" \
  'true'

check "scan button present" \
  "document.getElementById('scanbtn') !== null" \
  'true'

check "dev tab present" \
  "document.getElementById('tabdev') !== null" \
  'true'

echo ""
echo "app: $pass pass, $fail fail"

echo ""
echo "=== Blood Browser API E2E ==="

check_api() {
  local name="$1" script="$2" expected="$3"
  local got
  got=$("$BB" eval --script "$script" "$URL" 2>/dev/null | tr -d '\n')
  if [ "$got" = "$expected" ]; then
    echo "PASS $name"
    pass=$((pass + 1))
  else
    echo "FAIL $name: got $got expected $expected"
    fail=$((fail + 1))
  fi
}

check_api "solve api responds" \
  "(async()=>{const r=await fetch('/api/solve',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({genes:['GGGXXX','XXXYYY'],target:'GGGYYY',generations:4})});return r.status})()" \
  '200'

check_api "solve returns best field" \
  "(async()=>{const r=await fetch('/api/solve',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({genes:['GGGXXX','XXXYYY'],target:'GGGYYY',generations:4})});const j=await r.json();return typeof j.best})()" \
  '"string"'

check_api "unlabeled list endpoint" \
  "(async()=>{const r=await fetch('/api/unlabeled');const j=await r.json();return Array.isArray(j.images)})()" \
  'true'

check_api "verified image serves" \
  "(async()=>{const r=await fetch('/api/image/verified/'+encodeURIComponent('GWXWHH-x2-r1c1.png'));return r.status})()" \
  '200'

echo ""
echo "TOTAL: $pass pass, $fail fail"
