// dbg-cal.mjs — manual calibration probe: what does the island actually do?
import fs from "fs";
import path from "path";
import { launchChrome, killChrome, Cdp } from "./cdp.mjs";

const BC = new URL(".", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");
const PORT = 9777;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.rmSync(path.join(BC, ".chrome-dbg2"), { recursive: true, force: true });
const proc = await launchChrome(PORT, path.join(BC, ".chrome-dbg2"));
const cdp = await Cdp.newTab(PORT, "about:blank");
await cdp.navigate("http://localhost:8480/");
await cdp.waitFor(`!!document.querySelector('[data-bw-island] button')`, 150000);
await sleep(2000);

console.log("localStorage:", await cdp.evaluate(`JSON.stringify(localStorage.getItem('rustgenes-state-v1')||'').slice(0,200)`));
console.log("chips now:", await cdp.evaluate(`document.querySelectorAll('[data-bw-island] button.chip').length`));
console.log("inputs:", await cdp.evaluate(`JSON.stringify([...document.querySelectorAll('[data-bw-island] input')].map(i=>i.placeholder))`));
console.log("buttons:", await cdp.evaluate(`JSON.stringify([...document.querySelectorAll('[data-bw-island] button')].map(b=>b.textContent.trim()).slice(0,25))`));

// try adding GWXWHH exactly like run.mjs
await cdp.evaluate(`(()=>{
  const root=document.querySelector('[data-bw-island]');
  const inp=[...root.querySelectorAll('input')].find(i=>i.placeholder==='GYYXWX');
  if(!inp) throw new Error('newgene input not found');
  inp.value='GWXWHH';
  inp.dispatchEvent(new Event('input',{bubbles:true}));
  return true;
})()`);
await sleep(400);
console.log("after set value, buttons:", await cdp.evaluate(`JSON.stringify([...document.querySelectorAll('[data-bw-island] button')].map(b=>b.textContent.trim()).filter(t=>t.includes('A')))`));
await cdp.evaluate(`(()=>{
  const root=document.querySelector('[data-bw-island]');
  [...root.querySelectorAll('button')].find(b=>b.textContent.trim()==='＋ Añadir').click();
  return true;
})()`);
await sleep(1500);
console.log("chips after click:", await cdp.evaluate(`document.querySelectorAll('[data-bw-island] button.chip').length`));
console.log("chip text:", await cdp.evaluate(`JSON.stringify([...document.querySelectorAll('[data-bw-island] button.chip')].map(c=>c.textContent))`));
console.log("state dump pool:", await cdp.evaluate(`(()=>{const d=document.querySelector('[data-bw-island] .state-dump'); return d? d.textContent.slice(0,300):'no dump';})()`));

await killChrome(proc);
