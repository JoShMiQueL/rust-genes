// smoke-static.mjs — quick check that the bare-WASM and JS pages load, run
// one solve, and expose the __bench API run.mjs expects.
import http from "http";
import fs from "fs";
import path from "path";
import { spawnSync } from "child_process";
import { launchChrome, killChrome, Cdp } from "./cdp.mjs";

const PROFILE = path.join(new URL(".", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1"), ".chrome-smoke");
// Kill any Chrome still holding the profile from a previous crashed run.
spawnSync("powershell", ["-NoProfile", "-Command",
  `Get-CimInstance Win32_Process -Filter "name='chrome.exe'" | Where-Object { $_.CommandLine -like '*chrome-smoke*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`],
  { stdio: "ignore" });
for (let i = 0; i < 10; i++) {
  try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000); }
}

const BC = new URL(".", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm" };
const srv = http.createServer((req, res) => {
  const p = path.join(BC, decodeURIComponent(new URL(req.url, "http://x").pathname));
  fs.readFile(p, (err, buf) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": MIME[path.extname(p)] || "application/octet-stream" });
    res.end(buf);
  });
});
await new Promise((r) => srv.listen(8491, "127.0.0.1", r));

fs.rmSync(path.join(BC, ".chrome-smoke"), { recursive: true, force: true });
const proc = await launchChrome(9333, path.join(BC, ".chrome-smoke"));
for (const [name, url] of [["bare", "http://127.0.0.1:8491/bare-rust/index.html"], ["js", "http://127.0.0.1:8491/js-solver/index.html"]]) {
  const cdp = await Cdp.newTab(9333, "about:blank");
  const t0 = Date.now();
  await cdp.navigate(url);
  await cdp.waitFor(`window.__bench && window.__bench.ready`, 120000);
  const navMs = Date.now() - t0;
  const r = await cdp.evaluate(`(async()=>{
    const m = await window.__bench.runAll(1);
    const s = await window.__bench.runSim(1);
    return JSON.stringify({
      nav: ${navMs}, firstResultMs: window.__bench.firstResultMs,
      solve: m.solve.mean, parse: m.parse.mean, html: m.html.mean,
      solveBest: window.__bench.results.solve.map(o=>o.best+":"+o.matched+"/"+o.generations).join(" "),
      simOnce: s.simulate.mean,
    });
  })()`);
  console.log(name, r);
  await cdp.close();
}
await killChrome(proc);
srv.close();
