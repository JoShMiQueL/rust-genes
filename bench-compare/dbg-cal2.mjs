// dbg-cal2.mjs — replicate islandCalibrate exactly, with hydration probes.
import fs from "fs";
import path from "path";
import { launchChrome, killChrome, Cdp } from "./cdp.mjs";

const BC = new URL(".", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");
const PORT = 9778;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.rmSync(path.join(BC, ".chrome-dbg3"), { recursive: true, force: true });
const proc = await launchChrome(PORT, path.join(BC, ".chrome-dbg3"));
const cdp = await Cdp.newTab(PORT, "about:blank");

// hydration probe: blood-web island sets something global when booted? Check
// what markers exist. First, plain navigate:
await cdp.navigate("http://localhost:8480/");
await cdp.waitFor(`!![...document.querySelectorAll('[data-bw-island] button')].find(b=>b.textContent.includes('Calcular breeding'))`, 150000);
console.log("T0 buttons present. window keys:", await cdp.evaluate(`JSON.stringify(Object.keys(window).filter(k=>/bw|blood|island/i.test(k)))`));
await sleep(3000);

// exact islandCalibrate sequence now:
await cdp.evaluate(`localStorage.removeItem('rustgenes-state-v1'); true`);
await cdp.reload();
await cdp.waitFor(`!![...document.querySelectorAll('[data-bw-island] button')].find(b=>b.textContent.includes('Calcular breeding'))`, 150000);
await sleep(3000);
console.log("after reload+3s: chips=", await cdp.evaluate(`document.querySelectorAll('[data-bw-island] button.chip').length`));
console.log("state-dump exists:", await cdp.evaluate(`!!document.querySelector('[data-bw-island] .state-dump')`));
console.log("dump head:", await cdp.evaluate(`(()=>{const d=document.querySelector('[data-bw-island] .state-dump');return d?d.textContent.slice(0,120):'none'})()`));

// add gene
await cdp.evaluate(`(()=>{
  const root=document.querySelector('[data-bw-island]');
  const inp=[...root.querySelectorAll('input')].find(i=>i.placeholder==='GYYXWX');
  if(!inp) throw new Error('newgene input not found');
  inp.value='GWXWHH';
  inp.dispatchEvent(new Event('input',{bubbles:true}));
  return true;
})()`);
await sleep(200);
await cdp.evaluate(`(()=>{
  const root=document.querySelector('[data-bw-island]');
  [...root.querySelectorAll('button')].find(b=>b.textContent.trim()==='＋ Añadir').click();
  return true;
})()`);
await sleep(2000);
console.log("chips after add:", await cdp.evaluate(`document.querySelectorAll('[data-bw-island] button.chip').length`));
console.log("dump after add:", await cdp.evaluate(`(()=>{const d=document.querySelector('[data-bw-island] .state-dump');return d?d.textContent.slice(0,150):'none'})()`));
// wait longer
await sleep(5000);
console.log("chips +5s:", await cdp.evaluate(`document.querySelectorAll('[data-bw-island] button.chip').length`));
console.log("dump +5s:", await cdp.evaluate(`(()=>{const d=document.querySelector('[data-bw-island] .state-dump');return d?d.textContent.slice(0,150):'none'})()`));

await killChrome(proc);
