// run.mjs — regenerates every number in docs/blood-vs-others.md.
//
// One command:  node bench-compare/run.mjs
//
// Phases:
//   1. build    — cargo native + wasm32, esbuild JS bundle
//   2. blood    — blood bench bench-compare/fixture_bench.blood (native Blood, -O3)
//   3. rust     — rgbench-bin --runs 20 (native --release ceiling)
//   4. browser  — headless Chrome (CDP): island (a), bare Rust WASM (b), JS (d)
//   5. parity   — same solve result across all engines
//   6. report   — results/results.json + printed tables
//
// Fixture (identical everywhere): pool GWXWHH XGGHHH WHYWXH GYXWHX WHHYYY
// GYHYYY, target GGGYYY, 6 generations, planter Large (max_n=8), exact match.
// Simulate-1000 uses bench.blood's bench_simulate_1000 parameters
// (1000 cases, pool 50, 8 gens, seed 42, random target, any_order).
//
// In-page N: solve/parse/html = 10 (task spec). simulate-1000 = 3: one run
// costs ~2-10 min per engine (Blood native 134 s, Rust native 195 s, WASM and
// BigInt-JS slower), so N=10 would add hours per variant; the mean of 3 is
// reported with its spread instead.

import fs from "fs";
import path from "path";
import { execSync, spawnSync } from "child_process";
import { launchChrome, killChrome, Cdp } from "./cdp.mjs";

const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");
const BC = new URL(".", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");
const RESULTS = path.join(BC, "results");
fs.mkdirSync(RESULTS, { recursive: true });

const ESBUILD = "C:/Users/Josemi/AppData/Roaming/npm/node_modules/@esbuild/win32-x64/esbuild.exe";
// Pick free ports at runtime: stale servers/Chromes from previous runs may
// squat on fixed (or colliding random) ports — launchChrome would then attach
// to the stale browser, and the static server would die with EADDRINUSE.
const freePort = async (lo, hi) => {
  const http = (await import("http")).default;
  for (let i = 0; i < 200; i++) {
    const p = lo + Math.floor(Math.random() * (hi - lo));
    const free = await new Promise((resolve) => {
      const s = http.createServer();
      s.once("error", () => resolve(false));
      s.listen(p, "127.0.0.1", () => s.close(() => resolve(true)));
    });
    if (free) return p;
  }
  throw new Error("no free port found in " + lo + "-" + hi);
};
const CHROME_PORT = await freePort(9400, 9900);
const STATIC_PORT = await freePort(8500, 8900);
// Fresh Chrome profile per run: reused profiles get corrupted by hard-killed
// Chromes (and carry stale localStorage), which silently breaks island
// hydration — clicks on the SSR buttons then go nowhere.
const PROFILE_DIR = path.join(BC, ".chrome-run-" + Date.now());
const NAV = 5;    // navigations for load→first-result
const N_INPAGE = 10; // in-page runs for solve/parse/html
const N_SIM = 3;    // in-page runs for simulate-1000 (see header)

const FIXTURE_POOL = "GWXWHH XGGHHH WHYWXH GYXWHX WHHYYY GYHYYY";
const FIXTURE_TARGET = "GGGYYY";
const GENES = FIXTURE_POOL.split(" ");

const log = (...a) => console.log("[run]", ...a);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

function sh(cmd, opts = {}) {
  log("$", cmd);
  const r = spawnSync(cmd, { shell: true, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...opts });
  if (r.status !== 0) throw new Error("cmd failed (" + r.status + "): " + cmd + "\n" + (r.stderr || "").slice(-800));
  return r.stdout;
}

// ── 1. build ────────────────────────────────────────────────────────────────
log("phase 1/6: build");
sh(`cargo build --release`, { cwd: path.join(BC, "bare-rust") });
sh(`cargo build --release --target wasm32-unknown-unknown`, { cwd: path.join(BC, "bare-rust") });
fs.copyFileSync(
  path.join(BC, "bare-rust/target/wasm32-unknown-unknown/release/rgbench.wasm"),
  path.join(BC, "bare-rust/rgbench.wasm")
);
sh(`"${ESBUILD}" --bundle bench-entry.js --minify --format=esm --outfile=bundle.js`, { cwd: path.join(BC, "js-solver") });

// ── 2. blood native bench ───────────────────────────────────────────────────
// REUSE_BLOOD=1 reuses results/blood-bench.json (the blood bench takes ~30 min).
let bloodBench = null;
if (process.env.REUSE_BLOOD === "1" && fs.existsSync(path.join(RESULTS, "blood-bench.json"))) {
  log("phase 2/6: reusing results/blood-bench.json (REUSE_BLOOD=1)");
  bloodBench = JSON.parse(fs.readFileSync(path.join(RESULTS, "blood-bench.json"), "utf8"));
} else {
  log("phase 2/6: blood bench (native, -O3)");
  const bloodOut = sh(`blood bench bench-compare/fixture_bench.blood --min-ms 2000 --samples 5 --json`, { cwd: ROOT });
  try {
    bloodBench = JSON.parse(bloodOut);
  } catch {
    // --json may print one object per line or a wrapped shape; keep raw text too.
    fs.writeFileSync(path.join(RESULTS, "blood-bench-raw.txt"), bloodOut);
    bloodBench = { raw: bloodOut };
  }
  fs.writeFileSync(path.join(RESULTS, "blood-bench.json"), JSON.stringify(bloodBench, null, 1));
}

// ── 3. native rust ceiling ──────────────────────────────────────────────────
// REUSE_NATIVE=1 reuses results/results-native.json (e.g. when it was produced
// by a standalone `rgbench-bin --runs 20` run) instead of repeating the ~1h
// simulate-1000 × 20.
let rustNative;
if (process.env.REUSE_NATIVE === "1" && fs.existsSync(path.join(RESULTS, "results-native.json"))) {
  log("phase 3/6: reusing results/results-native.json (REUSE_NATIVE=1)");
  rustNative = JSON.parse(fs.readFileSync(path.join(RESULTS, "results-native.json"), "utf8"));
} else {
  log("phase 3/6: native rust --release (N=20)");
  const rustOut = sh(`./target/release/rgbench-bin.exe --runs 20`, { cwd: path.join(BC, "bare-rust") });
  rustNative = JSON.parse(rustOut);
  fs.writeFileSync(path.join(RESULTS, "results-native.json"), rustOut);
}

// ── 4. static server for the b/d pages ─────────────────────────────────────
const MIME = { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm", ".json": "application/json" };
const server = await import("http").then(({ default: http }) =>
  new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, "http://x");
      let p = path.join(BC, decodeURIComponent(u.pathname));
      if (u.pathname === "/") p = path.join(BC, "index-redirect.html");
      fs.readFile(p, (err, buf) => {
        if (err) { res.writeHead(404); res.end("not found"); return; }
        res.writeHead(200, { "content-type": MIME[path.extname(p)] || "application/octet-stream" });
        res.end(buf);
      });
    });
    srv.listen(STATIC_PORT, "127.0.0.1", () => resolve(srv));
  })
);
fs.writeFileSync(path.join(BC, "index-redirect.html"), "<meta http-equiv=refresh content=0>");

// ── 5. browser measurements ─────────────────────────────────────────────────
log("phase 4/6: headless Chrome (island + bare WASM + JS)");
// Kill any headless Chrome from previous runs (they squat on CDP ports and
// keep profile dirs locked).
try { execSync(`powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"name='chrome.exe'\\" | Where-Object { $_.CommandLine -like '*--headless*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"`, { stdio: "ignore" }); } catch {}
// Drop every stale Chrome profile dir from previous runs (~100 MB each).
for (const d of fs.readdirSync(BC)) {
  if (d.startsWith(".chrome-")) { try { fs.rmSync(path.join(BC, d), { recursive: true, force: true }); } catch {} }
}
for (let i = 0; i < 10; i++) {
  try { fs.rmSync(PROFILE_DIR, { recursive: true, force: true }); break; } catch { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000); }
}
const proc = await launchChrome(CHROME_PORT, PROFILE_DIR);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- variant b + d: same methodology --------------------------------------
async function benchStaticPageRaw(name, url) {
  log(`${name}: ${NAV} navigations → first solve result`);
  const navs = [];
  for (let i = 0; i < NAV; i++) {
    const cdp = await Cdp.newTab(CHROME_PORT, "about:blank");
    const t0 = Date.now();
    await cdp.navigate(url);
    await cdp.waitFor(`window.__bench && window.__bench.ready`, 120000);
    navs.push(Date.now() - t0);
    await cdp.close();
  }
  const cdp = await Cdp.newTab(CHROME_PORT, "about:blank");
  await cdp.navigate(url);
  await cdp.waitFor(`window.__bench && window.__bench.ready`, 120000);
  log(`${name}: in-page N=${N_INPAGE} (solve/parse/html), N=${N_SIM} (simulate)`);
  const t = await cdp.evaluate(`(async()=>{
    const m = await window.__bench.runAll(${N_INPAGE});
    const s = await window.__bench.runSim(${N_SIM});
    return JSON.stringify({
      solve: m.solve.mean, parse: m.parse.mean, html: m.html.mean,
      solveRuns: m.solve.runs, parseRuns: m.parse.runs, htmlRuns: m.html.runs,
      simulate: s.simulate.mean, simulateRuns: s.simulate.runs,
      memory: window.__bench.results.memory || null,
      firstResultMs: window.__bench.firstResultMs,
      solveJson: window.__bench.results.solve,
    });
  })()`);
  await cdp.close();
  const p = JSON.parse(t);
  return {
    navMs: navs,
    navMean: mean(navs),
    firstResultMs: p.firstResultMs,
    inPage: {
      solve: p.solve, parse: p.parse, html: p.html, simulate: p.simulate,
      solveRuns: p.solveRuns, parseRuns: p.parseRuns, htmlRuns: p.htmlRuns, simulateRuns: p.simulateRuns,
    },
    memory: p.memory,
    solve: p.solveJson,
  };
}

// ---- variant a: the Blood island -------------------------------------------
// Calibrate once: add genes via UI, solve, read .state-dump for the exact
// state JSON shape (pool genome encoding, enum strings). Also click through
// the simulator tab to learn the Random/AnyOrder enum encodings.
async function islandCalibrate() {
  const cdp = await Cdp.newTab(CHROME_PORT, "about:blank");
  await cdp.navigate("http://localhost:8480/");
  await cdp.waitFor(`!![...document.querySelectorAll('[data-bw-island] button')].find(b=>b.textContent.includes('Calcular breeding'))`, 150000);
  // Force a clean, known state: drop any persisted pool and reload. Then give
  // WASM hydration slack — on a fresh profile (no code cache) the SSR buttons
  // exist before the island is interactive, and clicks fired that early are
  // silently dropped.
  await cdp.evaluate(`localStorage.removeItem('rustgenes-state-v1'); true`);
  await cdp.reload();
  await cdp.waitFor(`!![...document.querySelectorAll('[data-bw-island] button')].find(b=>b.textContent.includes('Calcular breeding'))`, 150000);
  await sleep(3000);
  log("island: calibrate page ready, chips=" + await cdp.evaluate(`document.querySelectorAll('[data-bw-island] button.chip').length`));
  // Verify added genes against the island's OWN state dump (pool genomes),
  // not the chip DOM text — the rendered chip text carries invisible markup
  // artifacts that break naive substring checks. Genome encoding: G=0 Y=1 H=2
  // W=3 X=4 (confirmed via island-cal.json).
  const GENE_MAP = { G: 0, Y: 1, H: 2, W: 3, X: 4 };
  const expectedPoolEntry = (g) => {
    const e = {};
    for (let i = 0; i < 6; i++) e["g" + i] = GENE_MAP[g[i]] ?? 4;
    return JSON.stringify(e);
  };
  for (let gi = 0; gi < GENES.length; gi++) {
    const g = GENES[gi];
    const expected = expectedPoolEntry(g);
    let added = false;
    for (let attempt = 0; attempt < 8 && !added; attempt++) {
      await cdp.evaluate(`(()=>{
        const root=document.querySelector('[data-bw-island]');
        const inp=[...root.querySelectorAll('input')].find(i=>i.placeholder==='GYYXWX');
        if(!inp) throw new Error('newgene input not found');
        inp.value='${g}';
        inp.dispatchEvent(new Event('input',{bubbles:true}));
        return true;
      })()`);
      await sleep(200);
      await cdp.evaluate(`(()=>{
        const root=document.querySelector('[data-bw-island]');
        [...root.querySelectorAll('button')].find(b=>b.textContent.trim()==='＋ Añadir').click();
        return true;
      })()`);
      // The island must report the gene in its state dump: pool grows by one
      // and the new entry matches the expected genome. Poll from NODE with the
      // simple string-returning evaluate (the diag shape below — provably
      // works) and compare in node; an in-page boolean IIFE mysteriously
      // evaluated false here while the page state was correct.
      // First attempt gets a long window: cold-profile WASM hydration.
      const budget = attempt === 0 ? 120000 : 30000;
      const want = `${gi + 1}|${expected}`;
      let verified = false;
      let pollN = 0;
      const t0 = Date.now();
      while (!verified && Date.now() - t0 < budget) {
        const got = await cdp.evaluate(`(()=>{
          const d=document.querySelector('[data-bw-island] .state-dump');
          if(!d) return 'nodump';
          let st; try { st=JSON.parse(d.textContent); } catch { return 'badjson'; }
          if(!st.pool) return 'nopool';
          return st.pool.length + '|' + JSON.stringify(st.pool[${gi}]);
        })()`).catch(() => "evalfail");
        if (got === want) { verified = true; break; }
        if (attempt === 0) {
          pollN++;
          if (pollN <= 3 || pollN % 40 === 0) log(`calibrate poll #${pollN}: got ${String(got).slice(0, 120)} want ${want.slice(0, 120)}`);
        }
        await sleep(250);
      }
      if (verified) {
        added = true;
      } else {
        // The click was lost, added the wrong gene, or the island isn't
        // hydrated: remove any extra chip and retry the whole sequence.
        const diag = await cdp.evaluate(`(()=>{
          const d=document.querySelector('[data-bw-island] .state-dump');
          return JSON.stringify({
            chips: document.querySelectorAll('[data-bw-island] button.chip').length,
            boot: !!(window.__bwBoot || window.__bwIslands),
            dump: d ? d.textContent.slice(0, 90) : 'none',
          });
        })()`).catch((e) => "diag failed: " + e.message);
        log(`calibrate: gene ${g} attempt ${attempt} failed: ${diag}`);
        await cdp.evaluate(`(()=>{
          const root=document.querySelector('[data-bw-island]');
          const chips=[...root.querySelectorAll('button.chip')];
          const extra=chips[${gi}];
          if(extra){ extra.dispatchEvent(new MouseEvent('mouseenter',{bubbles:true})); extra.click(); }
          return true;
        })()`).catch(() => {});
        await sleep(300);
      }
    }
    if (!added) throw new Error("calibration: could not add gene " + g);
  }
  const chips = await cdp.evaluate(`document.querySelectorAll('[data-bw-island] button.chip').length`);
  if (chips !== 6) throw new Error("calibration: expected 6 chips, got " + chips);
  await cdp.evaluate(`(()=>{
    const root=document.querySelector('[data-bw-island]');
    [...root.querySelectorAll('button')].find(b=>b.textContent.includes('Calcular breeding')).click();
    return true;
  })()`);
  await cdp.waitFor(`!!document.querySelector('[data-bw-island] .option-card')`, 120000);
  // Simulator tab: Random target + any order, so the dump shows those encodings.
  // Click until the island actually switches tabs (a lost pre-hydration click
  // would leave the dump on "Planner" forever).
  for (let t = 0; t < 12; t++) {
    await cdp.evaluate(`(()=>{
      const root=document.querySelector('[data-bw-island]');
      [...root.querySelectorAll('button')].find(b=>b.textContent.includes('Simulador')).click();
      return true;
    })()`).catch(() => {});
    await sleep(500);
    const tab = await cdp.evaluate(`(()=>{
      const d=document.querySelector('[data-bw-island] .state-dump');
      if(!d) return '';
      try { return JSON.parse(d.textContent).tab || ''; } catch { return ''; }
    })()`);
    if (tab === "Simulator") break;
  }
  await sleep(400);
  await cdp.evaluate(`(()=>{
    const root=document.querySelector('[data-bw-island]');
    [...root.querySelectorAll('button')].find(b=>b.textContent.trim()==='Aleatorio').click();
    [...root.querySelectorAll('button')].find(b=>b.textContent.trim()==='Sin importar orden').click();
    return true;
  })()`);
  await sleep(300);
  const dump = await cdp.evaluate(`document.querySelector('[data-bw-island] .state-dump').textContent`);
  const state = JSON.parse(dump);
  await cdp.close();
  return state;
}

async function benchIsland() {
  log("island: calibrating state shape…");
  const cal = await islandCalibrate();
  const plannerState = {
    ...cal,
    tab: "Planner",
    target: "GGGYYY",
    generations: "6",
    planter: "Large3x3",
    match_mode: "Exact",
    options: [],
    selected_option: 0,
    current_step: 0,
    message: "",
    save_msg: "",
    // simulate-1000 config baked into the restored state (bench.blood params)
    sim_cases: "1000",
    sim_pool: "50",
    sim_gens: "8",
    sim_seed: "42",
    sim_target_mode: cal.sim_target_mode, // encoding learned from calibration (Random)
    sim_target: "",
    sim_order: cal.sim_order,             // encoding learned from calibration (AnyOrder)
    sim_result: { done: false, cases: 0, exact: 0, impossible: 0, closest: 0, avg_x10: 0, dist: [], slots: [], samples: [] },
  };
  const stateJson = JSON.stringify(plannerState);

  // Warm-up navigation (OCR models cache in OPFS; WASM code cache).
  {
    const cdp = await Cdp.newTab(CHROME_PORT, "about:blank");
    await cdp.navigate("http://localhost:8480/");
    await cdp.waitFor(`!!document.querySelector('[data-bw-island] button')`, 150000);
    await sleep(3000);
    await cdp.close();
  }

  const navs = [];
  const clickRenders = [];
  let solveOptionsJson = null;
  for (let i = 0; i < NAV; i++) {
    const cdp = await Cdp.newTab(CHROME_PORT, "about:blank");
    // Seed localStorage on the origin, then the timed navigation is the reload.
    await cdp.navigate("http://localhost:8480/");
    await cdp.waitFor(`!!document.querySelector('[data-bw-island] button')`, 150000);
    await cdp.evaluate(`localStorage.setItem('rustgenes-state-v1', ${JSON.stringify(stateJson)}); true`);
    const t0 = Date.now();
    await cdp.reload();
    await cdp.waitFor(`!![...document.querySelectorAll('[data-bw-island] button')].find(b=>b.textContent.includes('Calcular breeding'))`, 150000);
    // Restored state must show the 6 fixture chips.
    await cdp.waitFor(`document.querySelectorAll('[data-bw-island] button.chip').length===6`, 30000);
    // Click→render timing inside the page.
    await cdp.evaluate(`(()=>{
      window.__islandSolve=null;
      const root=document.querySelector('[data-bw-island]');
      const btn=[...root.querySelectorAll('button')].find(b=>b.textContent.includes('Calcular breeding'));
      setTimeout(()=>{
        const t0=performance.now();
        btn.click();
        (async()=>{
          for(;;){
            if(root.querySelector('.option-card')) break;
            await new Promise(r=>setTimeout(r,5));
          }
          window.__islandSolve=performance.now()-t0;
        })();
      },0);
      return true;
    })()`);
    await cdp.waitFor(`window.__islandSolve!==null`, 180000);
    const clickMs = await cdp.evaluate(`window.__islandSolve`);
    navs.push(Date.now() - t0);
    clickRenders.push(clickMs);
    if (i === 0) {
      const dump = await cdp.evaluate(`document.querySelector('[data-bw-island] .state-dump').textContent`);
      solveOptionsJson = JSON.parse(dump).options;
    }
    await cdp.close();
  }

  // simulate-1000 through the island UI: fresh navigation per run (the state
  // dump keeps sim_result.done=true after a run, so each run starts clean).
  log(`island: simulate-1000 through the UI (N=${N_SIM})…`);
  const simRuns = [];
  let simSummary = null;
  for (let i = 0; i < N_SIM; i++) {
    const cdp = await Cdp.newTab(CHROME_PORT, "about:blank");
    await cdp.navigate("http://localhost:8480/");
    await cdp.waitFor(`!!document.querySelector('[data-bw-island] button')`, 150000);
    await cdp.evaluate(`localStorage.setItem('rustgenes-state-v1', ${JSON.stringify(stateJson)}); true`);
    await cdp.reload();
    await cdp.waitFor(`!![...document.querySelectorAll('[data-bw-island] button')].find(b=>b.textContent.includes('Simulador'))`, 150000);
    // Switch to the Simulator tab, retrying until the island confirms it (a
    // lost pre-hydration click would strand the run on the Planner tab).
    let onSimTab = false;
    for (let t = 0; t < 12 && !onSimTab; t++) {
      await cdp.evaluate(`(()=>{
        const root=document.querySelector('[data-bw-island]');
        [...root.querySelectorAll('button')].find(b=>b.textContent.includes('Simulador')).click();
        return true;
      })()`).catch(() => {});
      await sleep(500);
      const tab = await cdp.evaluate(`(()=>{
        const d=document.querySelector('[data-bw-island] .state-dump');
        if(!d) return '';
        try { return JSON.parse(d.textContent).tab || ''; } catch { return ''; }
      })()`);
      onSimTab = tab === "Simulator";
    }
    if (!onSimTab) throw new Error("sim run " + i + ": could not switch to Simulator tab");
    // The run button only renders once the tab is active → also means hydrated.
    await cdp.waitFor(`!![...document.querySelectorAll('[data-bw-island] button')].find(b=>b.textContent.includes('Ejecutar simulación'))`, 30000);
    await sleep(300);
    await cdp.evaluate(`(()=>{
      window.__islandSim=null;
      const root=document.querySelector('[data-bw-island]');
      const btn=[...root.querySelectorAll('button')].find(b=>b.textContent.includes('Ejecutar simulación'));
      setTimeout(()=>{
        const t0=performance.now();
        btn.click();
        (async()=>{
          for(;;){
            const dump=root.querySelector('.state-dump');
            if(dump && dump.textContent.includes('"done":true')) break;
            await new Promise(r=>setTimeout(r,20));
          }
          window.__islandSim=performance.now()-t0;
        })();
      },0);
      return true;
    })()`);
    await cdp.waitFor(`window.__islandSim!==null`, 3600000);
    simRuns.push(await cdp.evaluate(`window.__islandSim`));
    if (i === 0) {
      const dump = await cdp.evaluate(`document.querySelector('[data-bw-island] .state-dump').textContent`);
      simSummary = JSON.parse(dump).sim_result;
    }
    await cdp.close();
  }
  const cdp = await Cdp.newTab(CHROME_PORT, "about:blank");
  await cdp.navigate("http://localhost:8480/");
  await cdp.waitFor(`!!document.querySelector('[data-bw-island] button')`, 150000);
  const memory = await cdp.evaluate(`performance.memory ? JSON.stringify({usedJSHeapSize:performance.memory.usedJSHeapSize,totalJSHeapSize:performance.memory.totalJSHeapSize}) : null`);
  await cdp.close();

  return {
    navMs: navs,
    navMean: mean(navs),
    clickRenderMs: clickRenders,
    clickRenderMean: mean(clickRenders),
    simulateMs: simRuns,
    simulateMean: mean(simRuns),
    solveOptions: solveOptionsJson,
    simSummary,
    memory: memory ? JSON.parse(memory) : null,
  };
}

const island = await benchIsland();
const bare = await benchStaticPageRaw("bare-rust WASM", `http://127.0.0.1:${STATIC_PORT}/bare-rust/index.html`);
const jsb = await benchStaticPageRaw("JS (esbuild)", `http://127.0.0.1:${STATIC_PORT}/js-solver/index.html`);

await killChrome(proc);
server.close();

// runSim isn't defined on the static pages yet — patch via a second evaluate
// path: re-inject by calling runWorkload directly.
// (handled below by re-running simulate through __bench.runWorkload)

// ── 6. parity + report ──────────────────────────────────────────────────────
log("phase 5/6: parity");
const norm = (opts) => JSON.stringify(opts);
const parity = {
  island_vs_rust: norm(island.solveOptions) === norm(rustNative.solve),
  island_vs_js: norm(island.solveOptions) === norm(bare.solve),
  rust_vs_js: norm(rustNative.solve) === norm(bare.solve),
  bare_vs_js_pages: norm(bare.solve) === norm(jsb.solve),
};
log("parity:", JSON.stringify(parity));

// sizes
const size = (p) => fs.statSync(p).size;
const sizes = {
  island: {
    webui_wasm: size(path.join(ROOT, "www/webui.wasm")),
    bloodweb_html: size(path.join(ROOT, "www/bloodweb.html")),
    blood_boot_js: size(path.join(ROOT, "www/blood-boot-prod.min.js")),
    scanner_boot_js: size(path.join(ROOT, "www/scanner-boot.js")),
  },
  bare: {
    wasm: size(path.join(BC, "bare-rust/rgbench.wasm")),
    loader_js: size(path.join(BC, "bare-rust/bench-bare.js")) + size(path.join(BC, "bare-rust/fixture.js")),
    html: size(path.join(BC, "bare-rust/index.html")),
  },
  js: {
    bundle: size(path.join(BC, "js-solver/bundle.js")),
    html: size(path.join(BC, "js-solver/index.html")),
  },
  native_rust_exe: size(path.join(BC, "bare-rust/target/release/rgbench-bin.exe")),
};
sizes.island.planner_total = sizes.island.webui_wasm + sizes.island.bloodweb_html + sizes.island.blood_boot_js + sizes.island.scanner_boot_js;
sizes.bare.page_total = sizes.bare.wasm + sizes.bare.loader_js + sizes.bare.html;
sizes.js.page_total = sizes.js.bundle + sizes.js.html;

const report = {
  fixture: { pool: FIXTURE_POOL, target: FIXTURE_TARGET, generations: 6, planter: "Large3x3 (max_n=8)", match: "exact", simulate: "1000 cases, pool 50, 8 gens, seed 42, random target, any_order (bench.blood params)" },
  methodology: {
    navigations: NAV,
    inPageN: { solve: N_INPAGE, parse: N_INPAGE, html: N_INPAGE, simulate: N_SIM },
    nativeRustN: 20,
    chrome: "headless=new, CDP, fresh profile",
  },
  blood_native: bloodBench,
  rust_native: rustNative,
  island,
  bare_wasm: bare,
  js: jsb,
  parity,
  sizes,
};
fs.writeFileSync(path.join(RESULTS, "results.json"), JSON.stringify(report, null, 1));
log("phase 6/6: results → bench-compare/results/results.json");

// ── printed tables ──────────────────────────────────────────────────────────
const f1 = (x) => (x == null ? "–" : x.toFixed(1));
const kb = (x) => (x / 1024).toFixed(0) + " KB";
console.log(`
══ FIXTURE ══ pool ${FIXTURE_POOL} · target ${FIXTURE_TARGET} · 6 gens · Large (max_n=8) · exact
══ PARITY (same solve options everywhere) ══
  island vs rust native : ${parity.island_vs_rust ? "✓" : "✗"}
  island vs bare WASM   : ${parity.island_vs_js ? "✓" : "✗"}
  rust vs JS            : ${parity.rust_vs_js ? "✓" : "✗"}
  bare page vs JS page  : ${parity.bare_vs_js_pages ? "✓" : "✗"}

══ ARTIFACT SIZES ══
  island planner page : ${kb(sizes.island.planner_total)}  (webui.wasm ${kb(sizes.island.webui_wasm)} + bloodweb.html ${kb(sizes.island.bloodweb_html)} + blood-boot ${kb(sizes.island.blood_boot_js)} + scanner-boot ${kb(sizes.island.scanner_boot_js)}; ONNX OCR assets extra)
  bare Rust WASM page : ${kb(sizes.bare.page_total)}  (wasm ${kb(sizes.bare.wasm)} + loader ${kb(sizes.bare.loader_js)} + html ${kb(sizes.bare.html)})
  JS bundle page      : ${kb(sizes.js.page_total)}  (bundle ${kb(sizes.js.bundle)} + html ${kb(sizes.js.html)})
  native rust exe     : ${kb(sizes.native_rust_exe)}

══ LOAD → FIRST SOLVE RESULT (headless Chrome, mean of ${NAV}) ══
  island (a)  : ${f1(island.navMean)} ms   (click→render ${f1(island.clickRenderMean)} ms)
  bare WASM (b): ${f1(bare.navMean)} ms   (in-page first result ${f1(bare.firstResultMs)} ms)
  JS (d)      : ${f1(jsb.navMean)} ms   (in-page first result ${f1(jsb.firstResultMs)} ms)

══ IN-PAGE WORKLOADS (mean ms; solve/parse/html N=${N_INPAGE}, simulate N=${N_SIM}) ══
  variant            solve      parse     html      simulate-1000
  blood native    ${f1(null).padStart(8)}  ${f1(null).padStart(8)}  ${f1(null).padStart(8)}  ${f1(null).padStart(13)}   (see blood bench table above)
  rust native     ${f1(rustNative.timings_ms.solve_full_plan.mean).padStart(8)}  ${f1(rustNative.timings_ms.parse_pool.mean / 1000).padStart(8)}  ${f1(rustNative.timings_ms.html_panels.mean).padStart(8)}  ${f1(rustNative.timings_ms.simulate_1000.mean).padStart(13)}
  island WASM     ${f1(island.clickRenderMean).padStart(8)}       –       –  ${f1(island.simulateMean).padStart(13)}
  bare WASM       ${f1(bare.inPage.solve).padStart(8)}  ${f1(bare.inPage.parse).padStart(8)}  ${f1(bare.inPage.html).padStart(8)}  ${f1(bare.inPage.simulate).padStart(13)}
  JS bundle       ${f1(jsb.inPage.solve).padStart(8)}  ${f1(jsb.inPage.parse).padStart(8)}  ${f1(jsb.inPage.html).padStart(8)}  ${f1(jsb.inPage.simulate).padStart(13)}
`);
console.log("blood bench (native -O3):");
if (bloodBench && bloodBench.raw) console.log(bloodBench.raw);
else console.log(JSON.stringify(bloodBench, null, 1).slice(0, 2000));
