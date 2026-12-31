// e2e.mjs — real end-to-end tests over bloodwright direct CDP.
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
  console.log('page loaded, waiting for OCR engine...');
  await waitFor(cdp, sessionId, `window.ocrEngine && (window.ocrEngine.state === 'ready' || window.ocrEngine.state === 'error')`, 90000);
  const status = await evaluate(cdp, sessionId, `({ state: window.ocrEngine.state, error: window.ocrEngine.error, backend: window.ocrEngine.backend })`);
  console.log('engine status:', JSON.stringify(status));
  if (status.state !== 'ready') {
    console.log('FAIL: engine not ready');
    process.exit(1);
  }

  const dir = 'C:/Users/Josemi/dev/__BLOOD__/rust-genes/training/verified';
  const files = fs.readdirSync(dir).filter(x => x.endsWith('.png'));
  let pass = 0, total = 0;
  for (const f of files) {
    const truth = f.match(/^([GYHWX]{6})/)[1];
    const got = await evaluate(cdp, sessionId, `(async () => {
      const img = new Image();
      img.src = '/api/image/verified/' + encodeURIComponent(${JSON.stringify(f)});
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext('2d').drawImage(img, 0, 0);
      const out = await window.ocrScan.ocrGenes(c);
      return out ? out.genes : null;
    })()`);
    total++;
    if (got === truth) pass++;
    else console.log(`FAIL ${f}: truth ${truth} ocr ${got}`);
  }
  console.log(`OCR genes corpus: ${pass}/${total}`);
  process.exit(pass === total ? 0 : 1);
} finally {
  await cdp.close();
}
