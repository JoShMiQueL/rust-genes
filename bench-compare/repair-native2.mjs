// repair-native2.mjs — the first repair pass collapsed html to the full string;
// rebuild the per-panel byte lengths (Rust .len() = UTF-8 bytes) from the panel
// boundaries inside the string, then rewrite html as { lengths..., html }.
import fs from "fs";

const FILE = "./results/results-native.json";
const j = JSON.parse(fs.readFileSync(FILE, "utf8"));
if (typeof j.html !== "string") { console.log("already shaped:", typeof j.html); process.exit(0); }
const html = j.html;

const find = (s, from = 0) => { const i = html.indexOf(s, from); if (i < 0) throw new Error("boundary not found: " + s); return i; };
const iOpt = find('<div class="option-card');
const iCov = find('<div class="panel">', iOpt);
const iProc = find('<div class="proc-card">', iCov);
const iTime = find('<label>Generaciones</label>', iProc);
const iPlan = find('<label>Caja grande', iTime);

const bytes = (s) => Buffer.byteLength(s, "utf8");
const panels = {
  options: bytes(html.slice(iOpt, iCov)),
  coverage: bytes(html.slice(iCov, iProc)),
  process: bytes(html.slice(iProc, iTime)),
  timeline: bytes(html.slice(iTime, iPlan)),
  planter: bytes(html.slice(iPlan)),
};
panels.total = panels.options + panels.coverage + panels.process + panels.timeline + panels.planter;
j.html = { ...panels, html };
fs.writeFileSync(FILE, JSON.stringify(j, null, 1));
console.log("repaired:", JSON.stringify({ panels, htmlChars: html.length }));
