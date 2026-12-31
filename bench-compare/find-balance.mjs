// find-balance.mjs — locate where the native results JSON goes unbalanced.
import fs from "fs";
const raw = fs.readFileSync("./results/results-native.json", "utf8");
let depth = 0, instr = false, esc = false;
for (let i = 0; i < raw.length; i++) {
  const c = raw[i];
  if (instr) {
    if (esc) esc = false;
    else if (c === "\\") esc = true;
    else if (c === '"') instr = false;
    continue;
  }
  if (c === '"') instr = true;
  else if (c === "{" || c === "[") depth++;
  else if (c === "}" || c === "]") {
    depth--;
    if (depth <= 0) {
      console.log("depth 0 at", i, JSON.stringify(raw.slice(i - 40, i + 40)));
      break;
    }
  }
}
console.log("final depth:", depth, "len:", raw.length);
