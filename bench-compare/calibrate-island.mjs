// calibrate-island.mjs — one-time calibration of the Blood island harness:
// 1. loads http://localhost:8480/ in headless Chrome
// 2. adds the 6 fixture genes through the island UI
// 3. clicks "Calcular breeding", waits for results
// 4. dumps the island state JSON (.state-dump) → results/island-cal.json
//    (pool JSON shape + enum encodings + post-solve options for parity)

import fs from "fs";
import { execSync } from "child_process";
import { launchChrome, killChrome, Cdp } from "./cdp.mjs";

const PORT = 9333;
const PROFILE = new URL("./.chrome-cal", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");
const GENES = ["GWXWHH", "XGGHHH", "WHYWXH", "GYXWHX", "WHHYYY", "GYHYYY"];

try { execSync(`powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"name='chrome.exe'\\" | Where-Object { $_.CommandLine -like '*chrome-cal*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"`, { stdio: "ignore" }); } catch {}
for (let i = 0; i < 10; i++) {
  try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000); }
}
const proc = await launchChrome(PORT, PROFILE);
const cdp = await Cdp.newTab(PORT, "about:blank");
await cdp.navigate("http://localhost:8480/");

await cdp.waitFor(`!![...document.querySelectorAll('[data-bw-island] button')].find(b=>b.textContent.includes('Calcular breeding'))`, 60000);
console.log("island hydrated");

// Add genes through the UI (newgene field has placeholder GYYXWX).
for (const g of GENES) {
  await cdp.evaluate(`(()=>{
    const root=document.querySelector('[data-bw-island]');
    const inp=[...root.querySelectorAll('input.small-input')].find(i=>i.placeholder==='GYYXWX');
    if(!inp) throw new Error('newgene input not found');
    inp.value='${g}';
    inp.dispatchEvent(new Event('input',{bubbles:true}));
    return true;
  })()`);
  await sleep(120);
  await cdp.evaluate(`(()=>{
    const root=document.querySelector('[data-bw-island]');
    const btn=[...root.querySelectorAll('button')].find(b=>b.textContent.trim()==='＋ Añadir');
    btn.click();
    return true;
  })()`);
  await sleep(150);
}
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

const chips = await cdp.evaluate(`document.querySelectorAll('[data-bw-island] button.chip').length`);
console.log("pool chips:", chips);
if (chips !== 6) throw new Error("expected 6 chips, got " + chips);

// Solve + time click→render.
const solveMs = await cdp.evaluate(`(async()=>{
  const root=document.querySelector('[data-bw-island]');
  const btn=[...root.querySelectorAll('button')].find(b=>b.textContent.includes('Calcular breeding'));
  const t0=performance.now();
  btn.click();
  for(;;){
    if(root.querySelector('.option-card')) break;
    await new Promise(r=>setTimeout(r,5));
  }
  return performance.now()-t0;
})()`);
console.log("island solve click→render:", solveMs.toFixed(1), "ms");

// Dump state.
const dump = await cdp.evaluate(`(()=>{
  const root=document.querySelector('[data-bw-island]');
  const d=root.querySelector('.state-dump');
  return d ? d.textContent : null;
})()`);
if (!dump) throw new Error("no state-dump");
const state = JSON.parse(dump);
console.log("state keys:", Object.keys(state).join(","));
console.log("pool[0]:", JSON.stringify(state.pool[0]));
console.log("planter:", JSON.stringify(state.planter), "match_mode:", JSON.stringify(state.match_mode), "tab:", JSON.stringify(state.tab));
console.log("options:", state.options.length, "best:", state.options.map(o=>o.best+":"+o.matched+"/"+o.generations).join(" "));

// Explore the simulator tab controls for the simulate-1000 workload.
await cdp.evaluate(`(()=>{
  const root=document.querySelector('[data-bw-island]');
  [...root.querySelectorAll('button')].find(b=>b.textContent.includes('Simulador')).click();
  return true;
})()`);
await sleep(300);
const simDom = await cdp.evaluate(`(()=>{
  const root=document.querySelector('[data-bw-island]');
  const inputs=[...root.querySelectorAll('input')].map(i=>({type:i.type, value:i.value, placeholder:i.placeholder||'', cls:i.className||''}));
  const buttons=[...root.querySelectorAll('button')].map(b=>b.textContent.trim()).filter(t=>t);
  return JSON.stringify({inputs, buttons});
})()`);
console.log("sim tab DOM:", simDom);

fs.writeFileSync(new URL("./results/island-cal.json", import.meta.url), JSON.stringify({ state, solveMs, simDom: JSON.parse(simDom) }, null, 1));
await cdp.close();
await killChrome(proc);
console.log("calibration saved → results/island-cal.json");
