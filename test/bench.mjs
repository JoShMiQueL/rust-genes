// bench.mjs — comparative benchmarks: legacy (server WASI + JS UI) vs
// Blood-web WASM island (everything client-side).
//
// Usage: BLOODWRIGHT_BROWSER_PATH='C:/Program Files/Google/Chrome/Application/chrome.exe' node test/bench.mjs
//
// Measures:
//   1. Server-side solve  (POST /api/solve, WASI)      vs island solve (WASM, browser)
//   2. Server-side sim 300 cases (POST /api/simulate) vs island sim (WASM, browser)
//   3. Page load: legacy index.html vs bloodweb island
//   4. Full solve+render cycle on each UI
//   5. Result parity: same seed => same simulation summary in both engines

import { launchDirect } from 'bloodwright-core';

const BASE = 'http://localhost:8480';
const POOL = 'GWXWHH GYWWHX HGGXHW HHGWGH HHGXHX WGHWYH WGHXGH WGWYHW WGYXWW WHHWXH WHYWYG WHYXGH WXGXGW WYHXHX WYYWGX WYYWHG WYYXYX XGGHHH XGYHGX XGYXGH XGYXYH XGYYYW XHGHWG XHGWGX XHGYYH XXGWHX XYGWYH XYHXGX YGYHYH';
const TARGET = 'GGGYYH';
const GENS = 6;
const SIM = { cases: 300, pool_size: 30, generations: 6, seed: 123456789, target: 'GGGYYY', match_mode: 'exact' };

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const p95 = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * 0.95))]; };
const fmt = (ms) => `${ms.toFixed(1)} ms`;

async function newPage(cdp, url) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  const t0 = Date.now();
  await cdp.send('Page.navigate', { url }, sessionId);
  return { sessionId, loadStart: t0 };
}

async function evaluate(cdp, sessionId, expression) {
  const res = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
  if (res.exceptionDetails) throw new Error('page exception: ' + JSON.stringify(res.exceptionDetails).slice(0, 300));
  return res.result ? res.result.value : undefined;
}

async function waitFor(cdp, sessionId, expr, timeoutMs = 60000) {
  const t0 = Date.now();
  for (;;) {
    const v = await evaluate(cdp, sessionId, expr).catch(() => false);
    if (v) return v;
    if (Date.now() - t0 > timeoutMs) throw new Error('timeout: ' + expr.slice(0, 80));
    await new Promise((r) => setTimeout(r, 25));
  }
}

// ---------------------------------------------------------------------------
// 1+2. Server side (WASI endpoints)
// ---------------------------------------------------------------------------
async function benchServer() {
  const solveTimes = [];
  let simServer = null;
  for (let i = 0; i < 20; i++) {
    const t0 = performance.now();
    const res = await fetch(BASE + '/api/solve', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ genes: POOL.split(' '), target: TARGET, generations: GENS }),
    });
    const body = await res.json();
    solveTimes.push(performance.now() - t0);
    if (i === 0) simServerCheck = body;
  }
  const simTimes = [];
  for (let i = 0; i < 5; i++) {
    const t0 = performance.now();
    const res = await fetch(BASE + '/api/simulate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(SIM),
    });
    simServer = await res.json();
    simTimes.push(performance.now() - t0);
  }
  return { solveTimes, simTimes, simServer };
}
let simServerCheck = null;

// ---------------------------------------------------------------------------
// 3+4. Island (WASM) side
// ---------------------------------------------------------------------------
async function benchIsland(cdp) {
  console.log('  island: cargando página…');
  const { sessionId, loadStart } = await newPage(cdp, BASE + '/');
  // wait for hydration: solve button present
  await waitFor(cdp, sessionId, `!![...document.querySelectorAll('[data-bw-island] button')].find(b=>b.textContent.includes('Calcular breeding'))`, 30000);
  const islandLoad = Date.now() - loadStart;

  // set target GGGYYH through the island field (input event -> .Target msg)
  await evaluate(cdp, sessionId, `(()=>{
    const root=document.querySelector('[data-bw-island]');
    const inp=[...root.querySelectorAll('.small-input')].find(i=>i.type!=='number'&&i.placeholder!=='GYYXWX');
    inp.value='${TARGET}';
    inp.dispatchEvent(new Event('input',{bubbles:true}));
    return true;
  })()`);
  await new Promise((r) => setTimeout(r, 300));

  const solveTimes = [];
  for (let i = 0; i < 10; i++) {
    console.log('  island: solve iter', i);
    // Alternate the target so the rendered options text always changes
    // (the blood-web reconciler reuses DOM nodes, so node identity can't
    // signal a re-render; text content can).
    const tgt = i % 2 === 0 ? 'GGGYYH' : 'GGGYYW';
    await evaluate(cdp, sessionId, `(()=>{
      const root=document.querySelector('[data-bw-island]');
      const inps=[...root.querySelectorAll('.small-input')].filter(i=>i.type!=='number'&&i.placeholder!=='GYYXWX');
      inps[0].value='${tgt}';
      inps[0].dispatchEvent(new Event('input',{bubbles:true}));
      return true;
    })()`);
    await new Promise((r) => setTimeout(r, 250));
    await evaluate(cdp, sessionId, `(()=>{
      window.__benchSolve=null;
      const root=document.querySelector('[data-bw-island]');
      const btn=[...root.querySelectorAll('button')].find(b=>b.textContent.includes('Calcular breeding'));
      const panel=root.querySelector('.option-card')?root.querySelector('.option-card').parentElement:root;
      setTimeout(()=>{
        const before=panel.innerText;
        const t0=performance.now();
        btn.click();
        (async()=>{
          try {
            for(;;){
              if(panel.innerText!==before) break;
              await new Promise(r=>setTimeout(r,5));
            }
            window.__benchSolve=performance.now()-t0;
          } catch(e) { window.__benchErr=String(e); window.__benchSolve=-1; }
        })();
      }, 0);
      return true;
    })()`);
    let t;
    try {
      t = await waitFor(cdp, sessionId, `window.__benchSolve`, 120000);
    } catch (e) {
      const diag = await evaluate(cdp, sessionId, `JSON.stringify({
        err: window.__benchErr||null,
        hasBtn: !![...document.querySelectorAll('[data-bw-island] button')].find(b=>b.textContent.includes('Calcular breeding')),
        cards: document.querySelectorAll('[data-bw-island] .option-card').length,
        txt: document.querySelector('[data-bw-island]')?document.querySelector('[data-bw-island]').innerText.slice(0,150):'no-root'
      })`).catch(() => 'diag failed');
      throw new Error('island solve timeout: ' + diag);
    }
    if (t === -1) {
      const err = await evaluate(cdp, sessionId, `window.__benchErr||'?'`);
      throw new Error('island solve failed: ' + err);
    }
    solveTimes.push(t);
    await new Promise((r) => setTimeout(r, 100));
  }

  // simulation: switch tab, run, measure
  await evaluate(cdp, sessionId, `(()=>{
    const root=document.querySelector('[data-bw-island]');
    [...root.querySelectorAll('button')].find(b=>b.textContent.includes('Simulador')).click();
    return true;
  })()`);
  await new Promise((r) => setTimeout(r, 300));
  const simTimes = [];
  let simIsland = null;
  for (let i = 0; i < 5; i++) {
    console.log('  island: sim iter', i);
    // alternate match mode so the results text always changes between runs
    const mode = i % 2 === 0 ? 'Exacto' : 'Sin importar orden';
    await evaluate(cdp, sessionId, `(()=>{
      const root=document.querySelector('[data-bw-island]');
      const btn=[...root.querySelectorAll('button')].find(b=>b.textContent.trim()==='${mode}');
      if(btn) btn.click();
      return true;
    })()`);
    await new Promise((r) => setTimeout(r, 250));
    await evaluate(cdp, sessionId, `(()=>{
      window.__benchSim=null;
      const root=document.querySelector('[data-bw-island]');
      const btn=[...root.querySelectorAll('button')].find(b=>b.textContent.includes('Ejecutar simulación'));
      const card=root.querySelector('.sim-card');
      const panel=card?card.parentElement:root;
      // click inside a timeout so this evaluate returns before the WASM sim
      // blocks the main thread (300 cases can take tens of seconds in opt-z WASM)
      setTimeout(()=>{
        const before=panel.innerText;
        const t0=performance.now();
        btn.click();
        (async()=>{
          try {
            for(;;){
              if(panel.innerText!==before) break;
              await new Promise(r=>setTimeout(r,10));
            }
            const txt=root.innerText;
            const m=txt.match(/EXACTO\\n(\\d+)/);
            window.__benchSim={ ms: performance.now()-t0, exact: m?parseInt(m[1],10):-1 };
          } catch(e) { window.__benchErr=String(e); window.__benchSim={ ms:-1, exact:-1 }; }
        })();
      }, 0);
      return true;
    })()`);
    const r = await waitFor(cdp, sessionId, `window.__benchSim`, 120000);
    simTimes.push(r.ms);
    simIsland = r;
    await new Promise((r2) => setTimeout(r2, 100));
  }
  return { islandLoad, solveTimes, simTimes, simIsland };
}

// ---------------------------------------------------------------------------
// Legacy UI (JS frontend + WASI solve) full cycle
// ---------------------------------------------------------------------------
async function benchLegacy(cdp) {
  const { sessionId, loadStart } = await newPage(cdp, BASE + '/legacy');
  await waitFor(cdp, sessionId, `!!document.getElementById('solvebtn')||[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Calcular breeding'))`, 30000);
  const legacyLoad = Date.now() - loadStart;

  // force the same pool/target/gens as the island bench (legacy solve reads
  // the global `pool` array of gene strings)
  await evaluate(cdp, sessionId, `(()=>{
    pool = '${POOL}'.split(' ');
    inventory = pool.map(g=>({genes:g,row:null,col:null,quantity:1,manual:false,origin:'import'}));
    if (typeof renderPool==='function') renderPool();
    document.getElementById('target').value='${TARGET}';
    document.getElementById('gens').value=${GENS};
    return pool.length;
  })()`);
  await new Promise((r) => setTimeout(r, 200));

  const solveTimes = [];
  for (let i = 0; i < 10; i++) {
    await evaluate(cdp, sessionId, `(()=>{
      window.__benchSolve=null;
      const btn=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Calcular breeding'));
      const el=document.getElementById('options');
      const old=el?el.firstElementChild:null;
      const t0=performance.now();
      btn.click();
      (async()=>{
        for(;;){
          const cur=el?el.firstElementChild:null;
          if(cur && cur!==old) break;
          await new Promise(r=>setTimeout(r,5));
        }
        window.__benchSolve=performance.now()-t0;
      })();
      return true;
    })()`);
    const t = await waitFor(cdp, sessionId, `window.__benchSolve`, 60000);
    solveTimes.push(t);
    await new Promise((r) => setTimeout(r, 100));
  }
  return { legacyLoad, solveTimes };
}

// ---------------------------------------------------------------------------
// Blood Browser (headless, agent-oriented) when its CDP works; the Windows
// build is experimental without CDP, so fall back to Chrome headless.
const BLOOD_BROWSER = 'C:/Users/Josemi/AppData/Local/Programs/Blood Browser/blood-browser.exe';
let cdp;
try {
  cdp = await launchDirect({ engine: 'blood', executablePath: BLOOD_BROWSER });
  console.log('engine: blood-browser (headless)');
} catch {
  cdp = await launchDirect({ engine: 'chromium' });
  console.log('engine: chromium headless (blood-browser Windows build lacks CDP)');
}
try {
  console.log('== Rust Genes bench: legacy (WASI server + JS UI) vs Blood-web WASM island ==\n');

  console.log('[fase 1/3] servidor WASI (solve x20 + simulate x5)…');
  const srv = await benchServer();
  console.log('[fase 2/3] isla WASM en navegador…');
  const isl = await benchIsland(cdp);
  console.log('[fase 3/3] UI legacy en navegador…');
  const leg = await benchLegacy(cdp);

  console.log(`1. SOLVE (pool 29 genes, objetivo ${TARGET}, ${GENS} gens)`);
  console.log(`   server WASI  /api/solve : median ${fmt(median(srv.solveTimes))}  p95 ${fmt(p95(srv.solveTimes))}  (n=20)`);
  console.log(`   WASM island  in-browser: median ${fmt(median(isl.solveTimes))}  p95 ${fmt(p95(isl.solveTimes))}  (n=10, click→render)`);
  console.log(`   legacy JS UI (server+render): median ${fmt(median(leg.solveTimes))}  p95 ${fmt(p95(leg.solveTimes))}  (n=10, click→render)`);

  console.log('\n2. SIMULACIÓN (300 casos, pool 30, 6 gen, seed 123456789, GGGYYY exact)');
  console.log(`   server WASI  /api/simulate: median ${fmt(median(srv.simTimes))}  (n=5)`);
  console.log(`   WASM island  in-browser   : median ${fmt(median(isl.simTimes))}  (n=5, click→render)`);
  if (srv.simServer && isl.simIsland) {
    const parity = srv.simServer.exact === isl.simIsland.exact;
    console.log(`   paridad resultados: server exacto=${srv.simServer.exact} · island exacto=${isl.simIsland.exact} → ${parity ? "IGUALES ✓" : "DIFERENTES ✗"}`);
  }

  console.log('\n3. CARGA DE PÁGINA (navigate → UI lista)');
  console.log(`   legacy index.html (92 KB JS+HTML): ${fmt(leg.legacyLoad)}`);
  console.log(`   bloodweb island (HTML+187 KB WASM): ${fmt(isl.islandLoad)}`);

  console.log('\n4. MEMORIA/ARCHIVOS');
  const { statSync } = await import('fs');
  const kb = (p) => `${(statSync(p).size / 1024).toFixed(0)} KB`;
  console.log(`   webui.wasm: ${kb('www/webui.wasm')} · blood-boot-prod.min.js: ${kb('www/blood-boot-prod.min.js')} · index.html legacy: ${kb('www/index.html')}`);
} finally {
  await cdp.close?.();
}
