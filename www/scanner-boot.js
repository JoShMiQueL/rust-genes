// scanner-boot.js — host-side OCR bridge for the Blood-web island.
//
// The island (webui.wasm) owns all state and rendering. This bridge owns the
// browser-only parts: screen capture (getDisplayMedia), PP-OCRv6 inference
// (ONNX Runtime Web, WebGPU/WASM) and gene injection back into the island by
// writing into the hidden .scan-raw field and firing an input event, which the
// island receives as its .ScanGenes message.
//
// 100% client-side: nothing is sent to any server.

import { ocrEngine } from "./ocr.js";
import { ocrScan } from "./ocr-scan.js";
import "./grid.js";
import "./scanner.js";

const KNOWN = new Set();
let scanner = null;
let engineStarted = false;

function islandRoot() {
  return document.querySelector('[data-bw-island="rust-genes"]');
}

function pushGeneToIsland(gene) {
  const root = islandRoot();
  if (!root) return;
  const raw = root.querySelector(".scan-raw");
  if (!raw) return;
  raw.value = gene;
  raw.dispatchEvent(new Event("input", { bubbles: true }));
}

// Capture lifecycle events ("stopped") go to the island through .cap-raw,
// mirroring pushGeneToIsland but for the .CapEvent message.
function pushCapEvent(kind) {
  const root = islandRoot();
  if (!root) return;
  const raw = root.querySelector(".cap-raw");
  if (!raw) return;
  raw.value = kind;
  raw.dispatchEvent(new Event("input", { bubbles: true }));
}

function onScan(result) {
  if (!result || !result.genes) return;
  if (KNOWN.has(result.genes)) return;
  KNOWN.add(result.genes);
  pushGeneToIsland(result.genes);
}

function onStatus() { /* island tracks its own status */ }

function findButton(text) {
  const root = islandRoot();
  if (!root) return null;
  for (const b of root.querySelectorAll("button")) {
    if ((b.textContent || "").trim() === text) return b;
  }
  return null;
}

async function startCapture() {
  if (scanner) return;
  if (!engineStarted) {
    engineStarted = true;
    ocrEngine.onProgress = () => {};
    ocrEngine.start();
  }
  // Wait for the OCR engine (models may be cached in OPFS from a previous visit).
  const waitReady = async () => {
    for (let i = 0; i < 600; i++) {
      if (ocrEngine.state === "ready") return true;
      if (ocrEngine.state === "error") return false;
      await new Promise((r) => setTimeout(r, 250));
    }
    return false;
  };
  const ready = await waitReady();
  if (!ready) {
    KNOWN.add("__engine_error__");
    pushGeneToIsland("");
    return;
  }
  try {
    scanner = new window.RustScanner(onScan, onStatus, null);
    await scanner.start();
    // If the game window closes / access is revoked, the track ends: tell the
    // island so "■ Detener" locks again. User-initiated stops nulled `scanner`
    // first, so the guard keeps the plain "Captura detenida" status.
    scanner.video.srcObject.getTracks().forEach(t => t.addEventListener("ended", () => {
      if (scanner) pushCapEvent("stopped");
    }));
  } catch (e) {
    scanner = null;
    console.error("capture failed:", e);
    pushCapEvent("stopped");
  }
}

function stopCapture() {
  if (scanner) {
    scanner.stop();
    scanner = null;
  }
}

// Delegated click interception: the island buttons also send their own messages
// (ScanStart/ScanStop) to the WASM app; this bridge additionally runs the
// browser-only capture engine.
document.addEventListener("click", (ev) => {
  const btn = ev.target?.closest?.("button");
  if (!btn) return;
  const text = (btn.textContent || "").trim();
  if (text === "▶ Iniciar captura") {
    startCapture();
  } else if (text === "■ Detener") {
    stopCapture();
  } else if (text === "🎮 Simular captura (dev)") {
    openSimWindow();
  }
}, true);

// ── Capture simulator (dev) ───────────────────────────────────────────────
// Replays the example game screenshots (training/grids/verified) through the
// REAL pipeline — structure scan + PP-OCRv6 + dedup + island injection — one
// "capture" at a time, exactly like hovering plants in the game. The window
// shows the screenshot being "captured" and the genes it yields.
const sim = {
  win: null,
  images: [],
  idx: 0,
  auto: null,
  busy: false,
  canvas: document.createElement("canvas"),
  bitmaps: [],
};
sim.canvas.width = 1920;
sim.canvas.height = 1080;

const SIM_CSS = `
.rg-sim-win { position: fixed; right: 16px; bottom: 16px; width: 560px; max-width: calc(100vw - 32px);
  background: #10231a; color: #d8efe2; border: 1px solid #2e5d43; border-radius: 12px;
  box-shadow: 0 8px 32px rgba(0,0,0,.55); z-index: 9999; font: 14px/1.45 system-ui, sans-serif; }
.rg-sim-win .hd { display: flex; align-items: center; justify-content: space-between;
  padding: 10px 14px; border-bottom: 1px solid #2e5d43; font-weight: 600; }
.rg-sim-win .hd button { background: none; border: none; color: #9fcbb2; font-size: 16px; cursor: pointer; }
.rg-sim-win .preview { background: #000; display: block; width: 100%; height: 300px; object-fit: contain; }
.rg-sim-win .ctl { display: flex; gap: 8px; align-items: center; padding: 10px 14px; }
.rg-sim-win .ctl button { background: #1d3b2c; color: #d8efe2; border: 1px solid #2e5d43;
  border-radius: 8px; padding: 6px 12px; cursor: pointer; font: inherit; }
.rg-sim-win .ctl button:hover { background: #27503b; }
.rg-sim-win .pos { margin-left: auto; color: #9fcbb2; }
.rg-sim-win .status { padding: 0 14px 12px; color: #9fcbb2; min-height: 20px; }
.rg-sim-win .status b { color: #ffe28a; letter-spacing: 2px; }
`;

function simSetStatus(html) {
  const el = sim.win?.querySelector(".status");
  if (el) el.innerHTML = html;
}

async function simEnsureImages() {
  if (sim.images.length > 0) return true;
  try {
    const res = await fetch("/api/verified");
    const data = await res.json();
    // training/verified: full 1920×1080 captures with the item tooltip open
    // (the "Genetics" gene row + quantity), the same frames a real scan sees.
    sim.images = (data.images || []).map((n) => "/api/image/verified/" + encodeURIComponent(n));
  } catch (e) {
    simSetStatus("No se pudo cargar la lista de imágenes de ejemplo");
    return false;
  }
  if (sim.images.length === 0) {
    simSetStatus("No hay imágenes en training/grids/verified");
    return false;
  }
  // Preload bitmaps.
  sim.bitmaps = [];
  for (const url of sim.images) {
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      sim.bitmaps.push(img);
    } catch (e) { /* skip broken */ }
  }
  return sim.bitmaps.length > 0;
}

// Run one simulated capture on bitmap `i`: draw it as the game frame, run the
// real structure scan + OCR, push the genes into the island.
async function simCapture(i) {
  if (sim.busy) return;
  const bmp = sim.bitmaps[i];
  if (!bmp) return;
  sim.busy = true;
  const img = sim.win.querySelector("img.preview");
  if (img) img.src = bmp.src;
  const pos = sim.win.querySelector(".pos");
  if (pos) pos.textContent = `${i + 1}/${sim.bitmaps.length}`;
  simSetStatus("OCR leyendo el inventario…");
  const ctx = sim.canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, 1920, 1080);
  try {
    if (!window.ocrEngine || window.ocrEngine.state !== "ready") {
      simSetStatus("Motor OCR aún cargando… vuelve a intentarlo en un momento");
      sim.busy = false;
      return;
    }
    const out = await window.ocrScan.ocrGenes(sim.canvas);
    if (!out || !out.present || !out.genes) {
      simSetStatus("Sin bloque de genes en esta captura (inventario cerrado)");
      sim.busy = false;
      return;
    }
    let qty = null;
    try {
      const data = ctx.getImageData(0, 0, 1920, 1080);
      const scan = window.scanFrameStructure(data.data, 1920, 1080);
      if (scan.cell) {
        const q = await window.ocrScan.ocrQuantity(sim.canvas, scan.cell);
        if (q && q.quantity != null) qty = q.quantity;
      }
    } catch (e) { /* quantity is optional */ }
    simSetStatus(`Gen detectado: <b>${out.genes}</b>${qty != null ? " · ×" + qty : ""} — añadido a tu lista de escaneo`);
    pushGeneToIsland(out.genes);
  } catch (e) {
    simSetStatus("Error OCR: " + (e && e.message ? e.message : e));
  }
  sim.busy = false;
}

function simGo(i) {
  if (sim.bitmaps.length === 0) return;
  sim.idx = ((i % sim.bitmaps.length) + sim.bitmaps.length) % sim.bitmaps.length;
  simCapture(sim.idx);
}

async function openSimWindow() {
  if (!document.getElementById("rg-sim-css")) {
    const st = document.createElement("style");
    st.id = "rg-sim-css";
    st.textContent = SIM_CSS;
    document.head.appendChild(st);
  }
  if (sim.win) {
    sim.win.style.display = "";
    return;
  }
  const win = document.createElement("div");
  win.className = "rg-sim-win";
  win.innerHTML = `
    <div class="hd"><span>🎮 Simulador de captura (dev) — capturas de ejemplo</span><button title="Cerrar">✕</button></div>
    <img class="preview" alt="captura del juego">
    <div class="ctl">
      <button data-act="prev">◀ Anterior</button>
      <button data-act="next">Siguiente ▶</button>
      <button data-act="auto">▶ Auto</button>
      <span class="pos">–</span>
    </div>
    <div class="status">Cargando imágenes de ejemplo…</div>`;
  document.body.appendChild(win);
  sim.win = win;
  win.querySelector(".hd button").addEventListener("click", () => {
    win.style.display = "none";
    if (sim.auto) { clearInterval(sim.auto); sim.auto = null; }
  });
  win.querySelector('[data-act="prev"]').addEventListener("click", () => simGo(sim.idx - 1));
  win.querySelector('[data-act="next"]').addEventListener("click", () => simGo(sim.idx + 1));
  const autoBtn = win.querySelector('[data-act="auto"]');
  autoBtn.addEventListener("click", () => {
    if (sim.auto) {
      clearInterval(sim.auto);
      sim.auto = null;
      autoBtn.textContent = "▶ Auto";
    } else {
      sim.auto = setInterval(() => simGo(sim.idx + 1), 1800);
      autoBtn.textContent = "■ Auto";
      simGo(sim.idx + 1);
    }
  });
  const ok = await simEnsureImages();
  if (!ok) return;
  simGo(0);
}

// Warm the OCR engine on page load: models are cached in OPFS after the first
// visit, so subsequent loads are instant and the engine is ready before the
// user ever starts a capture.
engineStarted = true;
ocrEngine.onProgress = () => {};
ocrEngine.start();

// ── State persistence (localStorage) ─────────────────────────────────────
// The island renders a hidden .state-dump element containing the full app
// state as JSON on every render. We mirror it into localStorage, and on page
// load we inject the saved state back through the hidden .restore-raw field
// (island receives it as its .RestoreState message).
const STATE_KEY = "rustgenes-state-v1";
let restoreDone = false;
let lastDump = "";

function persistState(json) {
  try { localStorage.setItem(STATE_KEY, json); } catch (e) { /* quota/private mode */ }
}

function injectSavedState() {
  if (restoreDone) return;
  const root = islandRoot();
  if (!root) return;
  const raw = root.querySelector(".restore-raw");
  if (!raw) return;
  restoreDone = true;
  let saved = null;
  try { saved = localStorage.getItem(STATE_KEY); } catch (e) {}
  // Dev mode (?dev=1 / ?dev=0): toggles the dev-only capture simulator. The
  // flag is patched into the state JSON so the island can persist it; older
  // saved states without a "dev" key get one too (schema migration).
  let obj = null;
  if (saved) { try { obj = JSON.parse(saved); } catch (e) { obj = null; } }
  if (obj == null || typeof obj !== "object") obj = {};
  if (!("dev" in obj)) obj.dev = false;
  const devParam = new URLSearchParams(location.search).get("dev");
  if (devParam === "1") obj.dev = true;
  if (devParam === "0") obj.dev = false;
  saved = JSON.stringify(obj);
  if (saved) {
    raw.value = saved;
    raw.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

function syncDump() {
  const root = islandRoot();
  if (!root) return;
  // Inject the saved state first (once), and don't persist anything until the
  // saved state has been handled — otherwise the empty first render would
  // overwrite the saved state in localStorage.
  injectSavedState();
  if (!restoreDone) return;
  const dump = root.querySelector(".state-dump");
  if (dump) {
    const txt = dump.textContent || "";
    if (txt && txt !== lastDump) {
      lastDump = txt;
      persistState(txt);
    }
  }
}

const stateObserver = new MutationObserver(syncDump);
stateObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
// Fallback: the very first island render can slip past the observer (WASM boot
// timing), so also poll for the first ~10s until the observer takes over.
let syncTries = 0;
const syncInterval = setInterval(() => {
  syncDump();
  syncTries++;
  if (syncTries > 40) clearInterval(syncInterval);
}, 250);
syncDump();

window.__rustGenesScanner = { startCapture, stopCapture, openSimWindow, KNOWN };
window.__rustGenesState = { KEY: STATE_KEY, clear: () => { try { localStorage.removeItem(STATE_KEY); } catch (e) {} } };
