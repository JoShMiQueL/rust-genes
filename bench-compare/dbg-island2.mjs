import { launchChrome, killChrome, Cdp } from "./cdp.mjs";
import fs from "fs";
const PORT = 9334;
const PROFILE = new URL("./.chrome-dbg", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");
fs.rmSync(PROFILE, { recursive: true, force: true });
const proc = await launchChrome(PORT, PROFILE);
const cdp = await Cdp.newTab(PORT, "http://localhost:8480/");
await new Promise((r) => setTimeout(r, 12000));
const diag = await cdp.evaluate(`JSON.stringify({
  readyState: document.readyState,
  url: location.href,
  hasIsland: !!document.querySelector('[data-bw-island]'),
  islandAttr: document.querySelector('[data-bw-island]')?.getAttribute('data-bw-island'),
  buttons: document.querySelectorAll('button').length,
  bodyLen: document.body.innerHTML.length,
  bodyHead: document.body.innerHTML.slice(0, 300),
  scripts: [...document.querySelectorAll('script')].map(s=>s.src||'inline'),
})`);
console.log(diag);
const errors = await cdp.evaluate(`window.__pageErrors ? JSON.stringify(window.__pageErrors) : 'no hook'`);
console.log("errors:", errors);
await cdp.close();
await killChrome(proc);
