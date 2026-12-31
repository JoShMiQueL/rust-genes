// parity-js.mjs — verify the JS port (Number rewrite) matches the Rust port.
import fs from "fs";
const m = await import("./js-solver/solver.js");
const t0 = Date.now();
const r = m.runWorkload(1, "GGGYYY\n6\n8");
console.log("solve ms:", Date.now() - t0);
fs.writeFileSync("./solve-js.json", r);
const raw = fs.readFileSync("./results-solve-check.json", "utf8");
const cut = raw.indexOf(',"timings_ms":');
const body = cut >= 0 ? raw.slice(0, cut) : raw;
// The old binary's body may carry trailing junk; trim until it parses.
let rust = null;
for (let s = body; s.length > 2; s = s.slice(0, -1)) {
  try { rust = JSON.parse(s); break; } catch { /* keep trimming */ }
}
if (rust === null) throw new Error("cannot parse results-solve-check.json");
console.log("identical to rust:", JSON.stringify(rust.solve) === JSON.stringify(JSON.parse(r)));
const t1 = Date.now();
const sim = m.runWorkload(2, "3\n50\n8\n42\n\nany_order");
console.log("simulate 3 cases ms:", Date.now() - t1);
console.log("sim(3):", sim.slice(0, 120));
