// dbg-check.mjs — run islandCalibrate's exact verification expression and log
// each sub-condition.
import fs from "fs";
import { launchChrome, killChrome, Cdp } from "./cdp.mjs";

const PORT = 9666;
const PROFILE = new URL("./.chrome-dbg3", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch {}
const proc = await launchChrome(PORT, PROFILE);
const cdp = await Cdp.newTab(PORT, "about:blank");
await cdp.navigate("http://localhost:8480/");
await cdp.waitFor(`!![...document.querySelectorAll('[data-bw-island] button')].find(b=>b.textContent.includes('Calcular breeding'))`, 150000);
await cdp.evaluate(`localStorage.removeItem('rustgenes-state-v1'); true`);
await cdp.reload();
await cdp.waitFor(`!![...document.querySelectorAll('[data-bw-island] button')].find(b=>b.textContent.includes('Calcular breeding'))`, 150000);
await sleep(3000);

const GENE_MAP = { G: 0, Y: 1, H: 2, W: 3, X: 4 };
const g = "GWXWHH";
const e = {};
for (let i = 0; i < 6; i++) e["g" + i] = GENE_MAP[g[i]] ?? 4;
const expected = JSON.stringify(e);
console.log("expected:", expected);

await cdp.evaluate(`(()=>{
  const root=document.querySelector('[data-bw-island]');
  const inp=[...root.querySelectorAll('input')].find(i=>i.placeholder==='GYYXWX');
  inp.value='${g}';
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

const diag = await cdp.evaluate(`(()=>{
  const d=document.querySelector('[data-bw-island] .state-dump');
  if(!d) return 'no dump';
  let st; try { st=JSON.parse(d.textContent); } catch(err) { return 'parse fail: '+err.message+' | head: '+d.textContent.slice(0,60); }
  const entry = st.pool ? st.pool[0] : null;
  return JSON.stringify({
    poolLen: st.pool ? st.pool.length : null,
    entry: entry,
    entryStr: entry ? JSON.stringify(entry) : null,
    match: entry ? JSON.stringify(entry)===${JSON.stringify(expected)} : null,
  });
})()`);
console.log("diag:", diag);
await cdp.close();
await killChrome(proc);
