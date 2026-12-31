// bench-entry.js — JS/TS variant page (variant d): same workloads, same
// methodology as the bare-Rust WASM page. Bundled with esbuild --minify.

import {
  FIXTURE_POOL, FIXTURE_TARGET, FIXTURE_GENS, FIXTURE_MAX_N,
  runWorkload, runWorkload4Full,
} from "./solver.js";

const out = document.getElementById("out");
function log(s) { out.textContent = s; }

const fixtureInput = `${FIXTURE_TARGET}\n${FIXTURE_GENS}\n${FIXTURE_MAX_N}`;
const simInput = "1000\n50\n8\n42\n\nany_order";

window.__bench = {
  ready: false,
  firstResultMs: null,
  results: {},
  runWorkload(id, input) { return runWorkload(id, input); },
};

// Auto-run the first solve on load: navigation → first result.
const t0 = performance.now();
window.__bench.results.solve = JSON.parse(runWorkload(1, fixtureInput));
window.__bench.firstResultMs = performance.now() - t0;
window.__bench.ready = true;
log(`first solve: ${JSON.stringify(window.__bench.results.solve).length} bytes of options JSON · ${window.__bench.firstResultMs.toFixed(1)} ms from navigation start`);

window.__bench.runAll = async function (n) {
  const means = {};
  const time = (id, input) => {
    const ts = [];
    let last = "";
    for (let i = 0; i < n; i++) {
      const t = performance.now();
      last = runWorkload(id, input);
      ts.push(performance.now() - t);
    }
    const mean = ts.reduce((a, b) => a + b, 0) / ts.length;
    return { mean, runs: ts, last };
  };
  means.solve = time(1, fixtureInput);
  means.parse = time(3, FIXTURE_POOL);
  means.html = time(4, fixtureInput);
  window.__bench.results.timings = means;
  window.__bench.results.htmlFull = runWorkload4Full(fixtureInput);
  if (performance.memory) {
    window.__bench.results.memory = {
      usedJSHeapSize: performance.memory.usedJSHeapSize,
      totalJSHeapSize: performance.memory.totalJSHeapSize,
    };
  }
  return means;
};

// simulate-1000 on its own (heavy: one run ≈ minutes with BigInt u64).
window.__bench.runSim = async function (n) {
  const ts = [];
  for (let i = 0; i < n; i++) {
    const t = performance.now();
    const r = runWorkload(2, simInput);
    ts.push(performance.now() - t);
    window.__bench.results.simulate = JSON.parse(r);
  }
  const mean = ts.reduce((a, b) => a + b, 0) / ts.length;
  return { simulate: { mean, runs: ts } };
};
