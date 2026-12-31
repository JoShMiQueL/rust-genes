// cdp.mjs — minimal Chrome DevTools Protocol client over the global WebSocket
// (Node ≥ 22). Launches headless Chrome, opens tabs, navigates, evaluates.

import { spawn, spawnSync } from "child_process";

export const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launchChrome(port, profileDir) {
  const args = [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profileDir}`,
    "--headless=new",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-gpu",
    "--window-size=1280,900",
    "--allow-file-access-from-files",
    "about:blank",
  ];
  const proc = spawn(CHROME, args, { detached: true, stdio: "ignore" });
  proc.unref();
  for (let i = 0; i < 150; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (r.ok) return proc;
    } catch {}
    await sleep(200);
  }
  throw new Error("chrome did not start");
}

export async function killChrome(proc) {
  // Kill the whole tree (detached headless Chrome spawns children that
  // survive killing the main process and keep the profile dir locked).
  try {
    spawnSync("taskkill", ["/F", "/PID", String(proc.pid), "/T"], { stdio: "ignore" });
  } catch {}
  await sleep(300);
}

export class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }

  static async newTab(port, url = "about:blank") {
    const res = await fetch(`http://127.0.0.1:${port}/json/new?url=${encodeURIComponent(url)}`, { method: "PUT" });
    const info = await res.json();
    const ws = new WebSocket(info.webSocketDebuggerUrl);
    await new Promise((res2, rej) => {
      ws.addEventListener("open", res2, { once: true });
      ws.addEventListener("error", rej, { once: true });
    });
    const cdp = new Cdp(ws);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    return cdp;
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error("cdp timeout: " + method));
        }
      }, 3600000);
    });
  }

  async evaluate(expression) {
    const res = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) throw new Error("page exception: " + JSON.stringify(res.exceptionDetails).slice(0, 400));
    return res.result ? res.result.value : undefined;
  }

  async navigate(url) {
    await this.send("Page.navigate", { url });
  }

  async reload() {
    await this.send("Page.reload", { ignoreCache: false });
  }

  async close() {
    try { this.ws.close(); } catch {}
  }

  // Poll a page expression until truthy (or timeout).
  async waitFor(expr, timeoutMs = 60000, intervalMs = 50) {
    const t0 = Date.now();
    for (;;) {
      const v = await this.evaluate(expr).catch(() => false);
      if (v) return v;
      if (Date.now() - t0 > timeoutMs) throw new Error("waitFor timeout: " + expr.slice(0, 100));
      await sleep(intervalMs);
    }
  }
}
