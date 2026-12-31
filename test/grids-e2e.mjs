// grids-e2e.mjs — validate chest grid detector against training/grids/verified.
// Checks chest kind, rows/cols, selected cell, OCR quantity, and resolution
// invariance at 720p/1440p/4K.
import { launchDirect } from 'bloodwright-core';
import fs from 'fs';
import path from 'path';

const BASE = 'http://localhost:8480';
const ROOT = 'C:/Users/Josemi/dev/__BLOOD__/rust-genes';
const VERIFIED = path.join(ROOT, 'training/grids/verified');
const ANNOTATIONS = path.join(ROOT, 'training/grids/annotations');

async function newPage(cdp, url) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send('Page.navigate', { url }, sessionId);
  return sessionId;
}

async function evaluate(cdp, sessionId, expression) {
  const res = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  }, sessionId);
  if (res.exceptionDetails) {
    throw new Error('page exception: ' + JSON.stringify(res.exceptionDetails).slice(0, 300));
  }
  return res.result ? res.result.value : undefined;
}

async function waitFor(cdp, sessionId, expr, timeoutMs) {
  const t0 = Date.now();
  for (;;) {
    const v = await evaluate(cdp, sessionId, expr).catch(() => false);
    if (v) return v;
    if (Date.now() - t0 > timeoutMs) throw new Error('timeout waiting for: ' + expr.slice(0, 80));
    await new Promise(r => setTimeout(r, 400));
  }
}

const cdp = await launchDirect({ engine: 'chromium' });
try {
  const sessionId = await newPage(cdp, BASE + '/');
  await waitFor(cdp, sessionId, `window.ocrEngine && (window.ocrEngine.state === 'ready' || window.ocrEngine.state === 'error')`, 90000);
  const status = await evaluate(cdp, sessionId, `({ state: window.ocrEngine.state, error: window.ocrEngine.error, backend: window.ocrEngine.backend })`);
  console.log('engine status:', JSON.stringify(status));
  if (status.state !== 'ready') process.exit(1);

  const files = fs.readdirSync(VERIFIED).filter(x => x.endsWith('.png')).sort();
  let pass = 0, total = 0, resizePass = 0, resizeTotal = 0;
  for (const f of files) {
    const annFile = path.join(ANNOTATIONS, f.replace(/\.png$/i, '.json'));
    if (!fs.existsSync(annFile)) continue;
    const ann = JSON.parse(fs.readFileSync(annFile, 'utf8'));
    const grid = (ann.grids || []).find(g => g.role === 'chest') || ann.grids[0];
    const truth = {
      kind: grid.kind,
      format: `${grid.rows}x${grid.cols}`,
      row: grid.selectedCell ? grid.selectedCell.row : null,
      col: grid.selectedCell ? grid.selectedCell.col : null,
      qty: grid.selectedQuantity ?? null,
    };

    const got = await evaluate(cdp, sessionId, `(async () => {
      const img = new Image();
      img.src = '/api/grid-image/verified/' + encodeURIComponent(${JSON.stringify(f)});
      await img.decode();
      const W = img.naturalWidth, H = img.naturalHeight;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const cx = c.getContext('2d', { willReadFrequently: true });
      cx.drawImage(img, 0, 0);
      const data = cx.getImageData(0, 0, W, H);
      const st = window.scanFrameStructure(data.data, W, H);
      let qty = null;
      if (st.cell) {
        const q = await window.ocrScan.ocrQuantity(c, st.cell);
        qty = q ? q.quantity : null;
      }
      const native = {
        kind: st.dims ? st.dims.type : null,
        format: st.dims ? st.dims.format : null,
        row: st.cell ? st.cell.row : null,
        col: st.cell ? st.cell.col : null,
        qty,
      };
      const resizes = [];
      for (const [RW, RH] of [[1280,720],[2560,1440],[3840,2160]]) {
        const rc = document.createElement('canvas');
        rc.width = RW; rc.height = RH;
        const rctx = rc.getContext('2d', { willReadFrequently: true });
        rctx.imageSmoothingEnabled = true;
        rctx.imageSmoothingQuality = 'high';
        rctx.drawImage(img, 0, 0, RW, RH);
        const rd = rctx.getImageData(0, 0, RW, RH);
        const rs = window.scanFrameStructure(rd.data, RW, RH);
        resizes.push({
          size: RW + 'x' + RH,
          kind: rs.dims ? rs.dims.type : null,
          format: rs.dims ? rs.dims.format : null,
          row: rs.cell ? rs.cell.row : null,
          col: rs.cell ? rs.cell.col : null,
        });
      }
      return { native, resizes };
    })()`);

    total++;
    const ok = got.native.kind === truth.kind &&
      got.native.format === truth.format &&
      got.native.row === truth.row &&
      got.native.col === truth.col &&
      got.native.qty === truth.qty;
    if (ok) pass++;
    else console.log(`FAIL ${f}: got ${JSON.stringify(got.native)} truth ${JSON.stringify(truth)}`);

    for (const r of got.resizes) {
      resizeTotal++;
      const okR = r.kind === truth.kind && r.format === truth.format &&
        r.row === truth.row && r.col === truth.col;
      if (okR) resizePass++;
      else console.log(`FAIL resize ${f} @ ${r.size}: got ${JSON.stringify(r)} truth ${JSON.stringify({ kind: truth.kind, format: truth.format, row: truth.row, col: truth.col })}`);
    }
  }

  console.log(`grids native: ${pass}/${total}`);
  console.log(`grids resized: ${resizePass}/${resizeTotal}`);
  process.exit(pass === total && resizePass === resizeTotal ? 0 : 1);
} finally {
  await cdp.close();
}
