// find-balance2.mjs — print depth after each top-level-ish key.
import fs from "fs";
const raw = fs.readFileSync("./results/results-native.json", "utf8");
let depth = 0, instr = false, esc = false;
const marks = [];
for (let i = 0; i < raw.length; i++) {
  const c = raw[i];
  if (instr) {
    if (esc) esc = false;
    else if (c === "\\") esc = true;
    else if (c === '"') instr = false;
    continue;
  }
  if (c === '"') {
    instr = true;
    // record top-level string keys (depth==1 right after quote open)
    if (depth === 1) marks.push([i, raw.slice(i, i + 20)]);
  } else if (c === "{" || c === "[") depth++;
  else if (c === "}" || c === "]") {
    depth--;
    if (depth === 0) marks.push([i, "CLOSE-TOP " + JSON.stringify(raw.slice(i - 20, i + 5))]);
  }
}
for (const [i, s] of marks) console.log(i, s);
