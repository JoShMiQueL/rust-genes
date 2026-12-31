// dbg-cal3.mjs — probe the exact waitFor expression from run.mjs against a live page.
import fs from "fs";
import path from "path";
import { launchChrome, killChrome, Cdp } from "./cdp.mjs";

const BC = new URL(".", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");
const PORT = 9779;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const GENE_MAP = { G: 0, Y: 1, H: 2, W: 3, X: 4 };
const g = "GWXWHH";
const e = {}; for (let i = 0; i < 6; i++) e["g" + i] = GENE_MAP[g[i]] ?? 4;
const expected = JSON.stringify(e);
console.log("expected:", expected);

fs.rmSync(path.join(BC, ".chrome-dbg4"), { recursive: true, force: true });
const proc = await launchChrome(PORT, path.join(BC, ".chrome-dbg4"));
const cdp = await Cdp.newTab(PORT, "about:blank");
await cdp.navigate("http://localhost:8480/");
await cdp.waitFor(`!![...document.querySelectorAll('[data-bw-island] button')].find(b=>b.textContent.includes('Calcular breeding'))`, 150000);
await cdp.evaluate(`localStorage.removeItem('rustgenes-state-v1'); true`);
await cdp.reload();
await cdp.waitFor(`!![...document.querySelectorAll('[data-bw-island] button')].find(b=>b.textContent.includes('Calcular breeding'))`, 150000);
await sleep(3000);

await cdp.evaluate(`(()=>{
  const root=document.querySelector('[data-bw-island]');
  const inp=[...root.querySelectorAll('input')].find(i=>i.placeholder==='GYYXWX');
  if(!inp) throw new Error('newgene input not found');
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
await sleep(1000);

// the exact waitFor expression from run.mjs
const expr = `(()=>{
  const d=document.querySelector('[data-bw-island] .state-dump');
  if(!d) return 'no-dump';
  let st; try { st=JSON.parse(d.textContent); } catch { return 'parse-fail'; }
  if(!st.pool || st.pool.length!==1) return 'pool-len:'+(st.pool?st.pool.length:'none');
  const js=JSON.stringify(st.pool[0]);
  return js===${JSON.stringify(expected)} ? 'MATCH' : 'MISMATCH js='+js+' exp='+${JSON.stringify(expected)};
})()`;
console.log("probe result:", await cdp.evaluate(expr));

// now via the real waitFor
try {
  const r = await cdp.waitFor(`(()=>{
    const d=document.querySelector('[data-bw-island] .state-dump');
    if(!d) return false;
    let st; try { st=JSON.parse(d.textContent); } catch { return false; }
    if(!st.pool || st.pool.length!==1) return false;
    return JSON.stringify(st.pool[0])==='${expected}';
  })()`, 10000);
  console.log("waitFor result:", r);
} catch (err) {
  console.log("waitFor FAILED:", err.message);
}

await killChrome(proc);
