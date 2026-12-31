// ocr.js — PP-OCRv6 tiny OCR over onnxruntime-web (WebGPU, WASM fallback).
//
// Models download in the background with a progress bar, persist in OPFS,
// and the engine compiles off the critical path. A green tick shows in the
// UI when ready. Subsequent visits load instantly from the OPFS cache.

import * as ort from "./ort/ort.webgpu.bundle.min.mjs";

const MODEL_FILES = [
  { key: "det", url: "/models/ppocrv6_tiny_det.onnx", size: 1780590 },
  { key: "rec", url: "/models/ppocrv6_tiny_rec.onnx", size: 4462639 },
  { key: "dict", url: "/models/ppocrv6_tiny_dict.txt", size: 27156 },
];
const TOTAL_BYTES = MODEL_FILES.reduce((a, f) => a + f.size, 0);

// Point ORT at our self-hosted wasm binaries.
if (ort.env && ort.env.wasm) {
  ort.env.wasm.wasmPaths = "/ort/";
  ort.env.wasm.numThreads = 1;
}

// ---------------------------------------------------------------------------
// Persistent byte store (OPFS).
// ---------------------------------------------------------------------------

async function storeGet(key) {
  try {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle("rust-genes", { create: true });
    let fh;
    try {
      fh = await dir.getFileHandle(key);
    } catch (e) {
      return null;
    }
    const file = await fh.getFile();
    return new Uint8Array(await file.arrayBuffer());
  } catch (e) {
    return null;
  }
}

async function storeSet(key, bytes) {
  try {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle("rust-genes", { create: true });
    const fh = await dir.getFileHandle(key, { create: true });
    const w = await fh.createWritable();
    await w.write(bytes);
    await w.close();
    return true;
  } catch (e) {
    return false;
  }
}

async function fetchWithProgress(url, expectedSize, onBytes) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const reader = res.body.getReader();
  const chunks = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onBytes(received);
  }
  const out = new Uint8Array(received);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

// ---------------------------------------------------------------------------
// PP-OCRv6 pipeline primitives.
// ---------------------------------------------------------------------------

// Detection preprocess: resize so max side <= detMaxSide (mult of 32),
// normalize with imagenet mean/std, NCHW float32.
function preprocessDet(bitmap, width, height, maxSide) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  let w = Math.max(32, Math.round((width * scale) / 32) * 32);
  let h = Math.max(32, Math.round((height * scale) / 32) * 32);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const cx = c.getContext("2d", { willReadFrequently: true });
  cx.drawImage(bitmap, 0, 0, w, h);
  const img = cx.getImageData(0, 0, w, h).data;
  const out = new Float32Array(3 * h * w);
  const mean = [0.485, 0.456, 0.406];
  const std = [0.229, 0.224, 0.225];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        // BGR order per PaddleOCR preprocessing
        const v = img[i + (2 - ch)] / 255;
        out[ch * h * w + y * w + x] = (v - mean[ch]) / std[ch];
      }
    }
  }
  return { data: out, w, h };
}

// Recognition preprocess: height 48, keep aspect, NCHW normalized to [-1,1].
function preprocessRec(bitmap, width, height) {
  const h = 48;
  const w = Math.max(8, Math.round((width * h) / height));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const cx = c.getContext("2d", { willReadFrequently: true });
  cx.drawImage(bitmap, 0, 0, w, h);
  const img = cx.getImageData(0, 0, w, h).data;
  const out = new Float32Array(3 * h * w);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const v = img[i + (2 - ch)] / 255;
        out[ch * h * w + y * w + x] = (v - 0.5) / 0.5;
      }
    }
  }
  return { data: out, w, h };
}

// CTC greedy decode: argmax per timestep, collapse repeats, drop blanks.
function ctcDecode(output, seqLen, numChars, dict) {
  const chars = [];
  let prev = -1;
  for (let t = 0; t < seqLen; t++) {
    let best = 0, bestV = -Infinity;
    const base = t * numChars;
    for (let c = 0; c < numChars; c++) {
      const v = output[base + c];
      if (v > bestV) {
        bestV = v;
        best = c;
      }
    }
    if (best !== 0 && best !== prev) {
      chars.push(dict[best - 1] || "");
    }
    prev = best;
  }
  return chars.join("");
}

// ---------------------------------------------------------------------------
// OcrEngine singleton.
// ---------------------------------------------------------------------------

export class OcrEngine {
  constructor() {
    this.state = "idle";
    this.error = null;
    this.onProgress = null;
    this.detSession = null;
    this.recSession = null;
    this.dict = [];
  }

  _emit(patch) {
    if (this.onProgress) {
      this.onProgress({
        state: this.state,
        bytesLoaded: this.bytesLoaded || 0,
        totalBytes: TOTAL_BYTES,
        fileName: this.fileName || "",
        error: this.error,
        backend: this.backend || null,
        ...patch,
      });
    }
  }

  start() {
    if (this.state !== "idle" && this.state !== "error") return;
    this.state = "loading";
    this.bytesLoaded = 0;
    this._load().catch((e) => {
      this.state = "error";
      this.error = (e && e.message) || String(e);
      this._emit();
    });
  }

  async _load() {
    const parts = {};
    let cachedCount = 0;
    for (const f of MODEL_FILES) {
      const hit = await storeGet(f.key);
      if (hit && hit.length >= f.size * 0.99) {
        parts[f.key] = hit;
        cachedCount++;
      }
    }
    if (cachedCount === MODEL_FILES.length) {
      this.bytesLoaded = TOTAL_BYTES;
      this.fileName = "cache local";
      this._emit();
    } else {
      for (const f of MODEL_FILES) {
        if (parts[f.key]) {
          this.bytesLoaded += f.size;
          continue;
        }
        this.fileName = f.url.split("/").pop();
        this._emit();
        const baseLoaded = this.bytesLoaded;
        const bytes = await fetchWithProgress(f.url, f.size, (n) => {
          this.bytesLoaded = baseLoaded + n;
          this._emit();
        });
        parts[f.key] = bytes;
        this.bytesLoaded = baseLoaded + f.size;
        await storeSet(f.key, bytes);
        this._emit();
      }
    }

    // Dictionary
    const dictText = new TextDecoder().decode(parts.dict);
    this.dict = dictText.split(/\r?\n/).filter((l) => l.length > 0);

    // Compile sessions. Try WebGPU first, fall back to wasm.
    this.state = "compiling";
    this.fileName = "compilando motor OCR";
    this._emit();
    const providers = ["webgpu"];
    let backend = "webgpu";
    try {
      this.detSession = await ort.InferenceSession.create(parts.det.buffer, {
        executionProviders: providers,
      });
    } catch (e) {
      backend = "wasm";
      this.detSession = await ort.InferenceSession.create(parts.det.buffer, {
        executionProviders: ["wasm"],
      });
    }
    try {
      this.recSession = await ort.InferenceSession.create(parts.rec.buffer, {
        executionProviders: [backend],
      });
    } catch (e) {
      backend = "wasm";
      this.recSession = await ort.InferenceSession.create(parts.rec.buffer, {
        executionProviders: ["wasm"],
      });
    }
    this.backend = backend;
    this.state = "ready";
    this._emit();
  }

  // Full recognize: detect text boxes then recognize each one.
  // Input: ImageBitmap/canvas + dimensions. Returns { text, regions, timings }.
  async recognize(image, width, height) {
    if (this.state !== "ready") throw new Error("OCR engine not ready");
    const t0 = performance.now();

    // --- detection
    const detIn = preprocessDet(image, width, height, 960);
    const detTensor = new ort.Tensor("float32", detIn.data, [1, 3, detIn.h, detIn.w]);
    const detOut = await this.detSession.run({ x: detTensor });
    const probMap = detOut[Object.keys(detOut)[0]];
    const boxes = extractBoxes(probMap, detIn.w, detIn.h, width, height);

    // --- recognition per box
    const regions = [];
    const texts = [];
    for (const box of boxes) {
      const crop = cropRegion(image, box, width, height);
      if (!crop) continue;
      const recIn = preprocessRec(crop, crop.width, crop.height);
      const recTensor = new ort.Tensor("float32", recIn.data, [1, 3, recIn.h, recIn.w]);
      const recOut = await this.recSession.run({ x: recTensor });
      const logits = recOut[Object.keys(recOut)[0]];
      const seqLen = logits.dims[1];
      const numChars = logits.dims[2];
      const text = ctcDecode(logits.data, seqLen, numChars, this.dict);
      if (text.length > 0) {
        texts.push(text);
        regions.push({ box, text });
      }
    }
    return {
      text: texts.join(" "),
      regions,
      timings: { total: performance.now() - t0 },
    };
  }
}

// Extract text boxes from the detection probability map.
// Simple connected-component thresholding (DB-lite): good enough for crops
// dominated by one or two lines.
function extractBoxes(probMap, mw, mh, origW, origH) {
  const data = probMap.data;
  const thr = 0.3;
  const mask = new Uint8Array(mw * mh);
  let count = 0;
  for (let i = 0; i < mw * mh; i++) {
    if (data[i] > thr) {
      mask[i] = 1;
      count++;
    }
  }
  if (count === 0) return [];
  // bounding box of all text pixels as a single region: our crops are small.
  let minx = mw, miny = mh, maxx = 0, maxy = 0;
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      if (mask[y * mw + x]) {
        minx = Math.min(minx, x);
        miny = Math.min(miny, y);
        maxx = Math.max(maxx, x);
        maxy = Math.max(maxy, y);
      }
    }
  }
  // scale back to original frame coordinates with a small margin
  const sx = origW / mw, sy = origH / mh;
  const pad = 4;
  return [{
    x: Math.max(0, minx * sx - pad),
    y: Math.max(0, miny * sy - pad),
    w: Math.min(origW, (maxx - minx + 1) * sx + pad * 2),
    h: Math.min(origH, (maxy - miny + 1) * sy + pad * 2),
  }];
}

function cropRegion(image, box, width, height) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(box.w));
  c.height = Math.max(1, Math.round(box.h));
  const cx = c.getContext("2d");
  cx.drawImage(image, box.x, box.y, box.w, box.h, 0, 0, c.width, c.height);
  return c;
}

export const ocrEngine = new OcrEngine();
window.ocrEngine = ocrEngine;
