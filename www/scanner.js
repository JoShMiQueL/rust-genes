// scanner.js — OCR-only Rust inventory scanner.
//
// Architecture: real-time capture -> normalize to the reference frame ->
// region detection (blue slot, grid lines — structural pixel work only) ->
// PP-OCRv6 reads the actual text. Gene recognition is 100% OCR: robust across
// resolutions, UI scales and rendering differences.

"use strict";

const REF_W = 1920, REF_H = 1080;

// ---------------------------------------------------------------------------
// Frame structure scan (no text recognition — that is OCR's job).
// ---------------------------------------------------------------------------

function scanFrameStructure(data, width, height) {
  const sx = width / REF_W, sy = height / REF_H;
  const grid = window.detectChestGrid ? window.detectChestGrid(data, width, height) : null;

  let cell = null;
  if (grid && grid.selected) {
    const { row, col } = grid.selected;
    const x0 = grid.xlines[col - 1], x1 = grid.xlines[col];
    const y0 = grid.ylines[row - 1], y1 = grid.ylines[row];
    cell = {
      row, col,
      x: x0, y: y0, w: x1 - x0, h: y1 - y0,
      occupied: grid.selected.blue.fill < 0.95,
    };
  }

  const dims = grid
    ? {
        rows: grid.rows, cols: grid.cols,
        vlines: grid.xlines, hlines: grid.ylines,
        bbox: grid.bbox, type: grid.type, format: grid.format,
      }
    : { rows: 0, cols: 0, vlines: [], hlines: [] };

  const debug = {
    width, height,
    geneBand: {
      x0: Math.round(690 * sx), x1: Math.round(1000 * sx),
      y0: Math.round(286 * sy), y1: Math.round(328 * sy),
    },
    genePresent: false,
    slot: cell ? { row: cell.row, col: cell.col, x: cell.x, y: cell.y, w: cell.w, h: cell.h } : null,
    grid: grid ? {
      vlines: grid.xlines, hlines: grid.ylines,
      rows: grid.rows, cols: grid.cols,
      type: grid.type, format: grid.format, bbox: grid.bbox,
    } : null,
    gridDims: grid ? { rows: grid.rows, cols: grid.cols, type: grid.type, format: grid.format } : null,
    gridType: grid ? grid.type : null,
  };
  return { cell, dims, grid, debug };
}

// ---------------------------------------------------------------------------
// Scanner controller: capture, OCR pump, dedup, sounds.
// ---------------------------------------------------------------------------

class RustScanner {
  constructor(onScan, onStatus, onDebug) {
    this.onScan = onScan;
    this.onStatus = onStatus;
    this.onDebug = onDebug;
    this.video = null;
    this.canvas = document.createElement("canvas");
    this.ctx = this.canvas.getContext("2d", { willReadFrequently: true });
    this.running = false;
    this.pendingKey = null;
    this.pendingCount = 0;
    this.lastSightedKey = null;
    this.volume = 0.5;
    this.audioCtx = null;
    this.ocrBusy = false;
    this.lastOcrResult = null;
  }

  async start() {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 10 },
      audio: false,
    });
    this.video = document.createElement("video");
    this.video.srcObject = stream;
    this.video.muted = true;
    await this.video.play();
    this.rawCanvas = document.createElement("canvas");
    this.rawCanvas.width = this.video.videoWidth;
    this.rawCanvas.height = this.video.videoHeight;
    this.rawCtx = this.rawCanvas.getContext("2d", { willReadFrequently: true });
    this.canvas.width = REF_W;
    this.canvas.height = REF_H;
    this.running = true;
    stream.getVideoTracks()[0].addEventListener("ended", () => this.stop());
    this.loop();
  }

  // Simulation mode: instead of a screen capture, replay corpus images as
  // the frame source. mode = { images: [urls], intervalMs }. Cycles through
  // images so the full pipeline (OCR, structure, dedup, sounds) can be
  // tested end-to-end without the game running.
  async startSimulated(imageUrls, intervalMs = 1200) {
    this.rawCanvas = document.createElement("canvas");
    this.rawCanvas.width = REF_W;
    this.rawCanvas.height = REF_H;
    this.rawCtx = this.rawCanvas.getContext("2d", { willReadFrequently: true });
    this.canvas.width = REF_W;
    this.canvas.height = REF_H;
    this.running = true;
    this.simulated = true;

    // preload images
    const bitmaps = [];
    for (const url of imageUrls) {
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        bitmaps.push(img);
      } catch (e) { /* skip broken */ }
    }
    if (bitmaps.length === 0) throw new Error("no simulation images loaded");
    this.simBitmaps = bitmaps;
    this.simIndex = 0;

    // drive frames: each interval, draw the next image into rawCanvas.
    // We simulate hovering by showing each plant image for most of the
    // interval, then a blank frame (mouse-away) so the dedup state machine
    // resets — exactly like moving the cursor between plants in the game.
    // The plant phase must be long enough for the OCR (200-500ms/crop) plus
    // the 3-tick stability window (~300ms) to settle.
    const plantMs = intervalMs * 0.8;
    const blankMs = intervalMs * 0.2;
    let imgIdx = 0;
    const showPlant = () => {
      if (!this.running) return;
      this.rawCtx.drawImage(bitmaps[imgIdx % bitmaps.length], 0, 0, REF_W, REF_H);
      setTimeout(showBlank, plantMs);
    };
    const showBlank = () => {
      if (!this.running) return;
      this.rawCtx.fillStyle = "#222";
      this.rawCtx.fillRect(0, 0, REF_W, REF_H);
      imgIdx++;
      setTimeout(showPlant, blankMs);
    };
    showPlant();
    this.loop();
  }

  stop() {
    this.running = false;
    if (this.video && this.video.srcObject) {
      this.video.srcObject.getTracks().forEach(t => t.stop());
      this.video.srcObject = null;
    }
  }

  beep(freq, dur, type = "sine") {
    if (!this.audioCtx) this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const ctx = this.audioCtx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.value = this.volume * 0.3;
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  }

  soundOk() { this.beep(880, 0.12); setTimeout(() => this.beep(1320, 0.15), 90); }
  soundDup() { this.beep(330, 0.2, "square"); }

  loop() {
    if (!this.running) return;
    setTimeout(() => {
      this.tick();
      this.loop();
    }, 100);
  }

  tick() {
    if (!this.simulated) {
      const v = this.video;
      if (!v || v.readyState < 2) return;
      this.rawCtx.drawImage(v, 0, 0);
    }
    this.ctx.drawImage(this.rawCanvas, 0, 0, REF_W, REF_H);
    let rawFrame;
    try {
      rawFrame = this.rawCtx.getImageData(0, 0, this.rawCanvas.width, this.rawCanvas.height);
    } catch (e) { return; }

    // Structural scan runs in native capture pixels so resolution, aspect
    // ratio and UI scale are all measured from the image itself.
    const scan = scanFrameStructure(rawFrame.data, this.rawCanvas.width, this.rawCanvas.height);

    // OCR pump: one recognition in flight at a time, feeding the reading.
    if (!this.ocrBusy && window.ocrScan && window.ocrEngine && window.ocrEngine.state === "ready") {
      this.ocrBusy = true;
      this.runOcr(scan).finally(() => { this.ocrBusy = false; });
    }

    // Merge the freshest OCR reading into the debug output.
    if (this.lastOcrResult) {
      scan.debug.ocrGenes = this.lastOcrResult.genes;
      scan.debug.ocrRaw = this.lastOcrResult.raw;
      scan.debug.ocrQty = this.lastOcrResult.quantity;
      scan.debug.genePresent = !!this.lastOcrResult.present;
    } else {
      scan.debug.genePresent = false;
    }
    if (this.onDebug) this.onDebug(this.rawCanvas, scan.debug);

    // A scannable result exists when OCR produced genes; position/qty attach
    // from structure and OCR respectively.
    const genes = this.lastOcrResult ? this.lastOcrResult.genes : null;
    const result = genes ? {
      genes,
      row: scan.cell ? scan.cell.row : null,
      col: scan.cell ? scan.cell.col : null,
      quantity: this.lastOcrResult ? this.lastOcrResult.quantity : null,
      boxRows: scan.dims ? scan.dims.rows : null,
      boxCols: scan.dims ? scan.dims.cols : null,
      boxType: scan.dims ? scan.dims.type : null,
      boxFormat: scan.dims ? scan.dims.format : null,
    } : null;

    if (this.onStatus) this.onStatus(result);

    // Stable-reading state machine.
    const key = result ? `${result.genes}@${result.row},${result.col}` : null;
    if (key === null) {
      this.pendingKey = null;
      this.pendingCount = 0;
      this.lastSightedKey = null;
      return;
    }
    if (key === this.pendingKey) {
      this.pendingCount++;
    } else {
      this.pendingKey = key;
      this.pendingCount = 1;
    }
    if (this.pendingCount < 3) return;
    if (key === this.lastSightedKey) return;
    this.lastSightedKey = key;

    const isNew = this.onScan(result);
    if (isNew === true) this.soundOk();
    else if (isNew === false) this.soundDup();
  }

  async runOcr(scan) {
    try {
      const out = await window.ocrScan.ocrGenes(this.canvas);
      if (!out || !out.present) {
        // No "Genetics" block in the gene band: clear stale readings so
        // blanks reset the state machine instead of dragging the previous
        // plant along.
        this.lastOcrResult = null;
        return;
      }
      const result = {
        genes: out.genes, raw: out.raw, present: out.present,
        labelPresent: out.labelPresent, quantity: null, at: performance.now(),
      };
      if (scan.cell && out.genes) {
        const q = await window.ocrScan.ocrQuantity(this.rawCanvas, scan.cell);
        if (q) result.quantity = q.quantity;
      }
      this.lastOcrResult = result;
    } catch (e) {
      // OCR failure is non-fatal
    }
  }
}

window.RustScanner = RustScanner;
window.scanFrameStructure = scanFrameStructure;
