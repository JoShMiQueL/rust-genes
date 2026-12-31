// repair-native.mjs — results-native.json was produced by the pre-fix binary:
// the html payload emitted `"html":{"options":...,"total":N},"html":"<full>"}`
// (the lengths object closed early, then a sibling string key, then a stray
// close that ended the top-level object). Reassemble the intended document:
//   { solve, simulate, parse, count, html: { lengths..., html: <full string> }, timings_ms }
// The timings were measured cleanly (N=20, idle machine) and are kept.
import fs from "fs";

const FILE = "./results/results-native.json";
const raw = fs.readFileSync(FILE, "utf8");

// Locate the pieces by their known layout.
const lenStart = raw.indexOf('"html":{');
const strStart = raw.indexOf(',"html":"', lenStart);
if (lenStart < 0 || strStart < 0) throw new Error("layout not found (already repaired?)");

// Lengths object: from `"html":{` to just before the string key, plus a close.
const lengths = JSON.parse(raw.slice(lenStart, strStart) + "}");

// Full html string: between the quotes of the second key; scan the unescaped
// closing quote.
let i = strStart + ',"html":"'.length, esc = false;
while (i < raw.length) {
  const c = raw[i];
  if (esc) esc = false;
  else if (c === "\\") esc = true;
  else if (c === '"') break;
  i++;
}
const fullHtml = JSON.parse('"' + raw.slice(strStart + ',"html":"'.length, i) + '"');

// Everything after the html string's closing quote: `},"timings_ms":{...}}`.
let after = raw.slice(i + 1);
if (after.startsWith("}")) after = after.slice(1);
if (!after.startsWith(",")) throw new Error("unexpected tail: " + after.slice(0, 40));
const ti = after.indexOf('"timings_ms":');
if (ti < 0) throw new Error("no timings_ms in tail");
const tBody = after.slice(ti + '"timings_ms":'.length);
let timings = null;
for (let s = tBody; s.length > 2; s = s.slice(0, -1)) {
  try { timings = JSON.parse(s); break; } catch { /* trim stray close */ }
}
if (!timings) throw new Error("timings unparseable");

// Head: everything before the lengths key, minus its trailing comma.
const head = raw.slice(0, lenStart - 1); // drop the comma before "html":{
const out = JSON.parse(head + ',"html":' + JSON.stringify({ ...lengths, html: fullHtml }) + ',"timings_ms":' + JSON.stringify(timings) + "}");

fs.writeFileSync(FILE, JSON.stringify(out, null, 1));
console.log("repaired:", JSON.stringify({
  solveOpts: out.solve.length,
  simulateExact: out.simulate.exact,
  htmlLens: { options: out.html.options, total: out.html.total, htmlLen: out.html.html.length },
  timings: out.timings_ms,
}, null, 1));
