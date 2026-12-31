// e2e-full.mjs — complete corpus validation: genes, quantity, position.
import { launchDirect } from 'bloodwright-core';
import fs from 'fs';

const BASE = 'http://localhost:8480';

async function newPage(cdp, url) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send('Page.navigate', { url }, sessionId);
  return sessionId;
}

async function evaluate(cdp, sessionId, expression) {
  const res = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
  if (res.exceptionDetails) throw new Error('page exception: ' + JSON.stringify(res.exceptionDetails).slice(0, 300));
  return res.result ? res.result.value : undefined;
}

async function waitFor(cdp, sessionId, expr, timeoutMs) {
  const t0 = Date.now();
  for (;;) {
    const v = await evaluate(cdp, sessionId, expr).catch(() => false);
    if (v) return v;
    if (Date.now() - t0 > timeoutMs) throw new Error('timeout: ' + expr.slice(0, 80));
    await new Promise(r => setTimeout(r, 400));
  }
}

const cdp = await launchDirect({ engine: 'chromium' });
try {
  const sessionId = await newPage(cdp, BASE + '/');
  await waitFor(cdp, sessionId, `window.ocrEngine && window.ocrEngine.state === 'ready'`, 90000);
  console.log('engine ready');

  const dir = 'C:/Users/Josemi/dev/__BLOOD__/rust-genes/training/verified';
  const files = fs.readdirSync(dir).filter(x => x.endsWith('.png'));
  let passG = 0, passQ = 0, passRC = 0, total = 0;
  const fails = [];
  for (const f of files) {
    const m = f.match(/^([GYHWX]{6})-x(\d+)-r(\d+)c(\d+)/);
    if (!m) continue;
    const [_, tg, tq, tr, tc] = m;
    const got = await evaluate(cdp, sessionId, `(async () => {
      const img = new Image();
      img.src = '/api/image/verified/' + encodeURIComponent(${JSON.stringify(f)});
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const cx = c.getContext('2d', { willReadFrequently: true });
      cx.drawImage(img, 0, 0);
      // structure
      const frame = cx.getImageData(0, 0, c.width, c.height);
      const st = window.scanFrameStructure(frame.data, c.width, c.height);
      // ocr genes
      const og = await window.ocrScan.ocrGenes(c);
      // ocr qty if slot present
      let qty = null;
      if (st.cell) {
        const q = await window.ocrScan.ocrQuantity(c, st.cell);
        qty = q ? q.quantity : null;
      }
      return {
        genes: og ? og.genes : null,
        qty,
        row: st.cell ? st.cell.row : null,
        col: st.cell ? st.cell.col : null,
      };
    })()`);
    total++;
    const okG = got.genes === tg;
    const okQ = got.qty === parseInt(tq);
    const okRC = got.row === parseInt(tr) && got.col === parseInt(tc);
    if (okG) passG++;
    if (okQ) passQ++;
    if (okRC) passRC++;
    if (!okG || !okQ || !okRC) {
      fails.push(`${f}: got ${JSON.stringify(got)} truth g${tg} x${tq} r${tr}c${tc}`);
    }
  }
  console.log(`genes: ${passG}/${total}  qty: ${passQ}/${total}  rowcol: ${passRC}/${total}`);
  for (const f of fails.slice(0, 8)) console.log('  ' + f);
  process.exit(passG === total && passQ === total && passRC === total ? 0 : 1);
} finally {
  await cdp.close();
}
