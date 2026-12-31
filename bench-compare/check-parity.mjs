// check-parity.mjs — compare solve/simulate/parse/html outputs across engines.
import fs from "fs";

const raw = fs.readFileSync(new URL(process.argv[2] || "./results-solve-check.json", import.meta.url), "utf8");
let j;
const cut = raw.indexOf(',"timings_ms":');
if (cut >= 0) {
  // Old binary appended `,"timings_ms":{...}` after the top-level close; the
  // body up to the comma is the complete object (possibly with trailing junk).
  const body = raw.slice(0, cut);
  try {
    j = JSON.parse(body);
  } catch {
    // trim trailing characters until it parses
    let s = body;
    while (s.length > 2) {
      try { j = JSON.parse(s); break; } catch { s = s.slice(0, -1); }
    }
  }
} else {
  j = JSON.parse(raw);
}
fs.writeFileSync(new URL("./solve-rust.json", import.meta.url), JSON.stringify(j.solve));
const js = JSON.parse(fs.readFileSync(new URL("./solve-js.json", import.meta.url), "utf8"));
const same = JSON.stringify(j.solve) === JSON.stringify(js);
console.log("solve options identical (rust vs js):", same);
if (!same) {
  for (let i = 0; i < Math.max(j.solve.length, js.length); i++) {
    const a = JSON.stringify(j.solve[i]);
    const b = JSON.stringify(js[i]);
    if (a !== b) console.log("DIFF opt", i, (a || "").slice(0, 150), "||", (b || "").slice(0, 150));
  }
}
console.log("simulate:", JSON.stringify(j.simulate).slice(0, 220));
console.log("html panel lens:", JSON.stringify({ options: j.html.options, coverage: j.html.coverage, process: j.html.process, timeline: j.html.timeline, planter: j.html.planter, total: j.html.total }));
console.log("parse:", JSON.stringify(j.parse));
