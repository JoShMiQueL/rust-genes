import { launchDirect } from 'bloodwright-core';
const cdp = await launchDirect({ engine: 'chromium' });
const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
await cdp.send('Page.enable', {}, sessionId);
await cdp.send('Runtime.enable', {}, sessionId);
await cdp.send('Page.navigate', { url: 'http://localhost:8480/' }, sessionId);
const ev = async (expression) => {
  const res = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
  if (res.exceptionDetails) return 'EXC: ' + JSON.stringify(res.exceptionDetails).slice(0, 200);
  return res.result ? res.result.value : undefined;
};
// wait hydration
for (let i = 0; i < 60; i++) {
  const ok = await ev(`!![...document.querySelectorAll('[data-bw-island] button')].find(b=>b.textContent.includes('Calcular breeding'))`);
  if (ok) break;
  await new Promise(r => setTimeout(r, 500));
}
console.log('hydrated:', await ev(`document.querySelector('[data-bw-island]').innerText.slice(0,80)`));
// set target
console.log('set target:', await ev(`(()=>{
  const root=document.querySelector('[data-bw-island]');
  const inps=[...root.querySelectorAll('.small-input')];
  inps[0].value='GGGYYH';
  inps[0].dispatchEvent(new Event('input',{bubbles:true}));
  return inps.length;
})()`));
await new Promise(r => setTimeout(r, 500));
// click solve, fire and forget
console.log('click:', await ev(`(()=>{
  const root=document.querySelector('[data-bw-island]');
  const btn=[...root.querySelectorAll('button')].find(b=>b.textContent.includes('Calcular breeding'));
  window.__done=null; window.__err=null;
  const t0=performance.now();
  btn.click();
  (async()=>{
    try{
      for(;;){
        if(root.querySelector('.option-card')) break;
        await new Promise(r=>setTimeout(r,10));
      }
      window.__done=performance.now()-t0;
    }catch(e){window.__err=String(e);}
  })();
  return 'clicked';
})()`));
for (let i = 0; i < 40; i++) {
  const d = await ev(`window.__done`);
  if (d !== null && d !== undefined) { console.log('solve ms:', d); break; }
  const e = await ev(`window.__err`);
  if (e) { console.log('err:', e); break; }
  await new Promise(r => setTimeout(r, 1000));
  if (i % 5 === 4) console.log('waiting...', i + 1, 's');
}
console.log('final:', await ev(`document.querySelector('[data-bw-island]').innerText.slice(0,200)`));
await cdp.close();
