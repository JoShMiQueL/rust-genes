// bench-bare.js — bare-Rust WASM benchmark page (variant b).
// Hand-rolled loader: no wasm-bindgen. Input UTF-8 is written at rg_in_addr()
// (1024), rg_run(id, in_ptr, in_len) returns (out_ptr << 32) | out_len as i64.

import { FIXTURE_POOL, FIXTURE_TARGET, FIXTURE_GENS, FIXTURE_MAX_N } from "./fixture.js";

const out = document.getElementById("out");
function log(s) { out.textContent = s; }

log("loading wasm…");
const resp = await fetch("./rgbench.wasm");
const bytes = await resp.arrayBuffer();
const { instance } = await WebAssembly.instantiate(bytes, {});
const ex = instance.exports;
const enc = new TextEncoder();
const dec = new TextDecoder();
const IN = ex.rg_in_addr();

function call(id, input) {
  const b = enc.encode(input);
  new Uint8Array(ex.memory.buffer, IN, b.length).set(b);
  const packed = ex.rg_run(id, IN, b.length);
  const ptr = Number(packed >> 32n);
  const len = Number(packed & 0xffffffffn);
  const text = dec.decode(new Uint8Array(ex.memory.buffer, ptr, len));
  return text;
}

const fixtureInput = `${FIXTURE_TARGET}\n${FIXTURE_GENS}\n${FIXTURE_MAX_N}`;
const simInput = "1000\n50\n8\n42\n\nany_order";

window.__bench = {
  ready: false,
  firstResultMs: null,
  results: {},
  memPages: () => Number(ex.rg_mem_pages()),
  memBytes: () => Number(ex.rg_mem_pages()) * 65536,
  runWorkload(id, input) { return call(id, input); },
};

// Auto-run the first solve on load: navigation → first result.
const t0 = performance.now();
window.__bench.results.solve = JSON.parse(call(1, fixtureInput));
window.__bench.firstResultMs = performance.now() - t0;
window.__bench.ready = true;
log(`first solve: ${window.__bench.results.solve.length} bytes of options JSON · ${window.__bench.firstResultMs.toFixed(1)} ms from navigation start`);

// In-page timing harness: run each workload N times, return means.
window.__bench.runAll = async function (n) {
  const means = {};
  const time = (id, input) => {
    const ts = [];
    let last = null;
    for (let i = 0; i < n; i++) {
      const t = performance.now();
      last = call(id, input);
      ts.push(performance.now() - t);
    }
    const mean = ts.reduce((a, b) => a + b, 0) / ts.length;
    return { mean, runs: ts, last };
  };
  means.solve = time(1, fixtureInput);
  means.parse = time(3, FIXTURE_POOL);
  means.html = time(4, fixtureInput);
  window.__bench.results.timings = means;
  if (performance.memory) {
    window.__bench.results.memory = {
      usedJSHeapSize: performance.memory.usedJSHeapSize,
      totalJSHeapSize: performance.memory.totalJSHeapSize,
      wasmMemoryBytes: window.__bench.memBytes(),
    };
  }
  return means;
};

// simulate-1000 on its own (heavy: one run ≈ minutes in WASM).
window.__bench.runSim = async function (n) {
  const ts = [];
  for (let i = 0; i < n; i++) {
    const t = performance.now();
    const r = call(2, simInput);
    ts.push(performance.now() - t);
    window.__bench.results.simulate = JSON.parse(r);
  }
  const mean = ts.reduce((a, b) => a + b, 0) / ts.length;
  return { simulate: { mean, runs: ts } };
};
