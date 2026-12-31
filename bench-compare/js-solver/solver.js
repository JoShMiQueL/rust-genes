// 1:1 JS port of the Rust Genes solver (genetics.blood + solver.blood +
// main.blood run_simulation + webui.blood parse_pool/build_options/panels).
// RNG: Blood std.rand = SplitMix64, Stafford Mix13 finalizer (u64.js).
// Genome slots and all solver scores are plain Numbers (exact: every value
// stays far below 2^53); RNG state and the u64 seeds stay BigInt.

import { Rng, nodePoolKey, genomeKey } from "./u64.js";

const SLOTS = 6;
const GENE_COUNT = 5;
const MAX_NEIGHBOURS = 8;

// ── genetics ────────────────────────────────────────────────────────────────

const LETTERS = { G: 0, Y: 1, H: 2, W: 3, X: 4 };
const CHAROF = ["G", "Y", "H", "W", "X"];

const isGreen = (idx) => idx <= 2;
const weight10 = (idx) => (isGreen(idx) ? 6 : 10);

const junkGenome = () => [4, 4, 4, 4, 4, 4];

function genomeParse(s) {
  if (s.length !== 6) return null;
  const g = [];
  for (let i = 0; i < 6; i++) {
    const l = LETTERS[s[i]];
    if (l === undefined) return null;
    g.push(l);
  }
  return g;
}

const genomeToStr = (g) => CHAROF[g[0]] + CHAROF[g[1]] + CHAROF[g[2]] + CHAROF[g[3]] + CHAROF[g[4]] + CHAROF[g[5]];
const matches = (g, t) => { let n = 0; for (let i = 0; i < 6; i++) if (g[i] === t[i]) n++; return n; };
const countLetter = (g, l) => { let n = 0; for (let i = 0; i < 6; i++) if (g[i] === l) n++; return n; };
const multisetOverlap = (g, t) => { let n = 0; for (let l = 0; l < GENE_COUNT; l++) { const a = countLetter(g, l), b = countLetter(t, l); n += a < b ? a : b; } return n; };
const genomesEqual = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3] && a[4] === b[4] && a[5] === b[5];

function crossbreedSlot(centre, neighbours, slot) {
  const totals = [0, 0, 0, 0, 0];
  let lead = 0, leadTotal = 0, any = false;
  for (const n of neighbours) {
    const l = n[slot];
    totals[l] += weight10(l);
    if (totals[l] > leadTotal) { lead = l; leadTotal = totals[l]; any = true; }
  }
  if (any && leadTotal > weight10(centre[slot])) return lead;
  return centre[slot];
}

function crossbreed(centre, neighbours) {
  const out = centre.slice();
  for (let slot = 0; slot < SLOTS; slot++) out[slot] = crossbreedSlot(centre, neighbours, slot);
  return out;
}

// ── solver ──────────────────────────────────────────────────────────────────

function fitness(g, target) {
  let score = matches(g, target) * 1000;
  for (let i = 0; i < 6; i++) if (countLetter(target, g[i]) > 0) score += 40;
  for (let i = 0; i < 6; i++) if (g[i] === target[i]) score += 60;
  return score;
}

const slotCovered = (pool, target, slot) => pool.some((g) => g[slot] === target[slot]);

function bestInPool(pool, target) {
  let best = 0;
  for (const g of pool) { const f = fitness(g, target); if (f > best) best = f; }
  return best;
}

function bestGenomeInPool(pool, target) {
  let best = pool[0];
  let bestFit = fitness(best, target);
  for (const g of pool) { const f = fitness(g, target); if (f > bestFit) { best = g; bestFit = f; } }
  return best;
}

function greedyNeighbours(pool, centre, target, maxN) {
  const needed = [];
  for (let s = 0; s < SLOTS; s++) needed.push(centre[s] !== target[s]);
  const picked = [];
  const tally = [0, 0, 0, 0, 0, 0];
  let count = 0;
  for (;;) {
    if (count >= maxN) break;
    let bestPi = 0, bestScore = 0, found = false;
    for (let pi = 0; pi < pool.length; pi++) {
      const g = pool[pi];
      let score = 0;
      for (let slot = 0; slot < SLOTS; slot++) {
        if (needed[slot] && g[slot] === target[slot] && tally[slot] < 2) {
          score += tally[slot] === 1 ? 20 : 10;
        }
      }
      if (score > 0) {
        for (let slot = 0; slot < SLOTS; slot++) {
          if (g[slot] !== target[slot] && isGreen(g[slot])) score += 1;
        }
      }
      if (score > bestScore) { bestScore = score; bestPi = pi; found = true; }
    }
    if (!found) {
      let bestFill = 0, bestFillScore = 0;
      for (let pi = 0; pi < pool.length; pi++) {
        const g = pool[pi];
        let sc = 0;
        for (let slot = 0; slot < SLOTS; slot++) {
          if (g[slot] === target[slot]) sc += 2;
          else if (isGreen(g[slot])) sc += 1;
        }
        if (sc > bestFillScore) { bestFillScore = sc; bestFill = pi; }
      }
      if (bestFillScore === 0) break;
      picked.push(bestFill);
      count += 1;
      continue;
    }
    picked.push(bestPi);
    const g = pool[bestPi];
    for (let slot = 0; slot < SLOTS; slot++) if (g[slot] === target[slot]) tally[slot] += 1;
    count += 1;
  }
  return picked;
}

function greedyCross(pool, target, maxN) {
  const junkG = junkGenome();
  let best = { centre: 0, centreIsJunk: true, neighbours: [] };
  let bestM = 0;
  const minNs = maxN < 2 ? 1 : 2;
  const nsJunk = greedyNeighbours(pool, junkG, target, maxN);
  if (nsJunk.length >= minNs) {
    const genomes = nsJunk.map((idx) => pool[idx]);
    const out = crossbreed(junkG, genomes);
    const m = matches(out, target);
    if (m > bestM) { bestM = m; best = { centre: 0, centreIsJunk: true, neighbours: nsJunk }; }
  }
  for (let ci = 0; ci < pool.length; ci++) {
    const centre = pool[ci];
    const ns = greedyNeighbours(pool, centre, target, maxN);
    if (ns.length < minNs) continue;
    const genomes = ns.map((idx) => pool[idx]);
    const out = crossbreed(centre, genomes);
    const m = matches(out, target);
    if (m > bestM) { bestM = m; best = { centre: ci, centreIsJunk: false, neighbours: ns }; }
  }
  return best;
}

function randomCross(rng, poolLen, maxN) {
  const donorCount = 1 + rng.below(3);
  const neighbours = [];
  for (let d = 0; d < donorCount; d++) {
    const donor = rng.below(poolLen);
    const copies = 2 + rng.below(3);
    for (let c = 0; c < copies; c++) {
      if (neighbours.length < maxN) neighbours.push(donor);
    }
  }
  rng.shuffle(neighbours);
  const junk = rng.below(2) === 0;
  const centre = rng.below(poolLen);
  return { centre, centreIsJunk: junk, neighbours };
}

function mutateCross(rng, c, poolLen, maxN) {
  const neighbours = [];
  for (const idx of c.neighbours) {
    if (rng.below(3) === 0) neighbours.push(rng.below(poolLen));
    else neighbours.push(idx);
  }
  const roll = rng.below(4);
  if (roll === 0 && neighbours.length < maxN) {
    neighbours.push(rng.below(poolLen));
  } else if (roll === 1 && neighbours.length > 1) {
    neighbours.pop();
  }
  const junk = rng.below(4) === 0 ? !c.centreIsJunk : c.centreIsJunk;
  const centre = rng.below(3) === 0 ? rng.below(poolLen) : c.centre;
  return { centre, centreIsJunk: junk, neighbours };
}

function evalCross(c, pool) {
  const centre = c.centreIsJunk ? junkGenome() : pool[c.centre];
  const genomes = c.neighbours.map((idx) => pool[idx]);
  return crossbreed(centre, genomes);
}

function poolFitness(pool, target) {
  let score = bestInPool(pool, target);
  const gc = greedyCross(pool, target, MAX_NEIGHBOURS);
  const result = evalCross(gc, pool);
  score += matches(result, target) * 2000;
  for (let slot = 0; slot < SLOTS; slot++) if (slotCovered(pool, target, slot)) score += 300;
  return score;
}

const containsGenome = (pool, g) => pool.some((p) => genomesEqual(p, g));

const BEAM_WIDTH = 12;
const SAMPLES_PER_NODE = 24;

function makeNode(pool, steps, target) {
  const bg = bestGenomeInPool(pool, target);
  return { pool, steps, poolFit: poolFitness(pool, target), best: bg, bestFit: fitness(bg, target) };
}

function runBeam(initial, target, maxGenerations, seed, maxN) {
  const rng = new Rng(seed); // seed: BigInt
  const initialPool = [];
  for (const g of initial) if (!containsGenome(initialPool, g)) initialPool.push(g);
  let beam = [makeNode(initialPool, [], target)];
  for (let gen = 0; gen < maxGenerations; gen++) {
    const candidates = [];
    for (const node of beam) {
      if (matches(node.best, target) === 6) { candidates.push(node); continue; }
      for (let sample = 0; sample < SAMPLES_PER_NODE; sample++) {
        let c;
        if (sample === 0) {
          c = greedyCross(node.pool, target, maxN);
        } else if (sample < SAMPLES_PER_NODE / 2) {
          const gc = greedyCross(node.pool, target, maxN);
          c = mutateCross(rng, gc, node.pool.length, maxN);
        } else {
          c = randomCross(rng, node.pool.length, maxN);
        }
        const result = evalCross(c, node.pool);
        if (containsGenome(node.pool, result)) continue;
        const newPool = node.pool.concat([result]);
        const newSteps = node.steps.concat([{
          centre: c.centre,
          centreIsJunk: c.centreIsJunk,
          neighbours: c.neighbours.slice(),
          result,
        }]);
        candidates.push(makeNode(newPool, newSteps, target));
      }
    }
    // Stable sort by poolFit descending (Blood sort_by is stable).
    const idxs = candidates.map((_, i) => i);
    idxs.sort((a, b) => (candidates[a].poolFit < candidates[b].poolFit ? 1 : candidates[a].poolFit > candidates[b].poolFit ? -1 : 0));
    const sorted = idxs.map((i) => candidates[i]);
    const nextBeam = [];
    const seen = [];
    for (const cand of sorted) {
      const keys = cand.pool.map(genomeKey).sort((a, b) => a - b);
      const k = nodePoolKey(keys);
      if (seen.includes(k)) continue;
      seen.push(k);
      nextBeam.push(cand);
      if (nextBeam.length >= BEAM_WIDTH) break;
    }
    if (nextBeam.length === 0) break;
    beam = nextBeam;
    if (matches(beam[0].best, target) === 6) break;
  }
  return beam;
}

function trimSolution(initial, target, sol) {
  if (containsGenome(initial, sol.best)) {
    return { steps: [], best: sol.best, matched: matches(sol.best, target), generations: 0 };
  }
  let keep = sol.steps.length;
  for (let i = 0; i < sol.steps.length; i++) {
    if (genomesEqual(sol.steps[i].result, sol.best)) { keep = i + 1; break; }
  }
  return { steps: sol.steps.slice(0, keep), best: sol.best, matched: matches(sol.best, target), generations: keep };
}

function solveTrimmed(initial, target, maxGenerations, seed, maxN) {
  const beam = runBeam(initial, target, maxGenerations, seed, maxN);
  const score = (n) => matches(n.best, target) * 100000 + n.poolFit;
  const idxs = beam.map((_, i) => i);
  idxs.sort((a, b) => (score(beam[a]) < score(beam[b]) ? 1 : score(beam[a]) > score(beam[b]) ? -1 : 0));
  const winner = beam[idxs[0]];
  return trimSolution(initial, target, {
    steps: winner.steps,
    best: winner.best,
    matched: matches(winner.best, target),
    generations: winner.steps.length,
  });
}

function solve(initial, target, maxGenerations, seed, maxN) {
  return solveTrimmed(initial, target, maxGenerations, seed, maxN);
}

// seed: BigInt; maxGenerations/limit/maxN: Number.
function solveOptions(initial, target, maxGenerations, seed, limit, maxN) {
  const candidates = [];
  candidates.push(solveTrimmed(initial, target, maxGenerations, seed, maxN));
  candidates.push(solveTrimmed(initial, target, maxGenerations, seed + 7919n, maxN));
  candidates.push(solveTrimmed(initial, target, maxGenerations, seed + 15838n, maxN));
  const half = maxGenerations > 1 ? Math.floor(maxGenerations / 2) : 1;
  candidates.push(solveTrimmed(initial, target, half, seed, maxN));
  const quarter = maxGenerations > 2 ? Math.floor(maxGenerations / 4) : 1;
  candidates.push(solveTrimmed(initial, target, quarter, seed + 7919n, maxN));
  // Stable sort: matched desc, generations asc, else keep order.
  const idxs = candidates.map((_, i) => i);
  idxs.sort((a, b) => {
    if (candidates[a].matched !== candidates[b].matched) return candidates[a].matched > candidates[b].matched ? -1 : 1;
    if (candidates[a].generations !== candidates[b].generations) return candidates[a].generations < candidates[b].generations ? -1 : 1;
    return 0;
  });
  const sorted = idxs.map((i) => candidates[i]);
  const out = [];
  for (const cand of sorted) {
    if (out.length >= limit) break;
    const dup = out.some((prev) => genomesEqual(prev.best, cand.best) && prev.generations === cand.generations);
    if (dup) continue;
    out.push(cand);
  }
  return out;
}

// ── main.blood: run_simulation ──────────────────────────────────────────────

const parseOpt = (s) => genomeParse(s);

function randomGenome(rng) {
  return [rng.below(5), rng.below(5), rng.below(5), rng.below(5), rng.below(5), rng.below(5)];
}

const slotHasLetter = (pool, slot, letter) => pool.some((g) => g[slot] === letter);
const letterInAnySlot = (pool, letter) => pool.some((g) => countLetter(g, letter) > 0);

function targetReachableExact(pool, target) {
  for (let slot = 0; slot < SLOTS; slot++) if (!slotHasLetter(pool, slot, target[slot])) return false;
  return true;
}

function targetReachableUnordered(pool, target) {
  let masks = new Array(64).fill(false);
  masks[0] = true;
  for (let i = 0; i < SLOTS; i++) {
    const letter = target[i];
    const next = new Array(64).fill(false);
    for (let maskI = 0; maskI < 64; maskI++) {
      if (!masks[maskI]) continue;
      for (let slot = 0; slot < SLOTS; slot++) {
        const bit = 1 << slot;
        if ((maskI & bit) !== 0) continue;
        if (slotHasLetter(pool, slot, letter)) next[maskI | bit] = true;
      }
    }
    masks = next;
  }
  return masks[63];
}

function runSimulation(payload) {
  const cases = payload.cases === 0 ? 200 : payload.cases > 1000 ? 1000 : payload.cases;
  const poolSize = payload.pool_size === 0 ? 30 : payload.pool_size > 200 ? 200 : payload.pool_size;
  const gens = payload.generations === 0 ? 6 : payload.generations > 12 ? 12 : payload.generations;
  const seed = payload.seed === 0 ? 123456789 : payload.seed;
  const fixedTarget = parseOpt(payload.target);
  const anyOrder = payload.match_mode === "any_order";
  const rng = new Rng(seed);
  let exact = 0, impossible = 0, closest = 0, sumGens = 0;
  const dist = new Array(7).fill(0);
  const impSlots = new Array(6).fill(0);
  const samples = [];
  for (let c = 0; c < cases; c++) {
    const target = fixedTarget !== null ? fixedTarget : randomGenome(rng);
    const pool = [];
    for (let i = 0; i < poolSize; i++) pool.push(randomGenome(rng));
    const sol = solve(pool, target, gens, BigInt(seed) + BigInt(c) + 1n, MAX_NEIGHBOURS);
    let bestG = sol.best;
    let bestScore = anyOrder ? multisetOverlap(bestG, target) : sol.matched;
    if (anyOrder) {
      for (const step of sol.steps) {
        const ov = multisetOverlap(step.result, target);
        if (ov > bestScore) { bestScore = ov; bestG = step.result; }
      }
      for (const g of pool) {
        const ov = multisetOverlap(g, target);
        if (ov > bestScore) { bestScore = ov; bestG = g; }
      }
    }
    const unreachable = anyOrder ? !targetReachableUnordered(pool, target) : !targetReachableExact(pool, target);
    for (let slot = 0; slot < SLOTS; slot++) {
      const missing = anyOrder ? !letterInAnySlot(pool, target[slot]) : !slotHasLetter(pool, slot, target[slot]);
      if (missing) impSlots[slot] += 1;
    }
    if (bestScore === 6) exact += 1;
    else if (unreachable) impossible += 1;
    else closest += 1;
    sumGens += sol.generations;
    dist[bestScore] += 1;
    if (samples.length < 8) {
      samples.push({ target: genomeToStr(target), best: genomeToStr(bestG), matched: bestScore, generations: sol.generations, reachable: !unreachable });
    }
  }
  const avgX10 = cases > 0 ? Math.floor((sumGens * 10) / cases) : 0;
  return {
    cases, exact, impossible, closest_only: closest, avg_generations_x10: avgX10,
    distribution: dist, impossible_slots: impSlots, samples,
  };
}

// ── webui.blood: parse_pool, build_options, panels ──────────────────────────

function parsePool(raw) {
  const out = [];
  const norm = raw.replace(/,/g, " ").replace(/\n/g, " ").replace(/\t/g, " ");
  for (const part of norm.split(" ")) {
    const t = part.trim();
    if (t === "") continue;
    const g = parseOpt(t);
    if (g !== null) {
      if (!out.some((p) => genomeToStr(p) === t)) out.push(g);
    }
  }
  return out;
}

function resolveOption(initial, target, sol, extra) {
  const evolving = initial.slice();
  const steps = [];
  for (const step of sol.steps) {
    const centre = step.centreIsJunk ? "" : genomeToStr(evolving[step.centre]);
    const ns = step.neighbours.map((idx) => genomeToStr(evolving[idx]));
    evolving.push(step.result);
    steps.push({ centre, centreIsJunk: step.centreIsJunk, neighbours: ns, result: genomeToStr(step.result), matched: matches(step.result, target) });
  }
  return { best: genomeToStr(sol.best), matched: sol.matched, generations: sol.generations, steps, extra };
}

function buildOptions(pool, target, gens, maxN) {
  const base = solveOptions(pool, target, gens, 88172645463325252n, 3, maxN);
  const out = [];
  if (base.length === 0) return out;
  if (base[0].matched < 6 && gens < 12 && targetReachableExact(pool, target)) {
    const extraGens = gens + 4 > 12 ? 12 : gens + 4;
    const ex = solveOptions(pool, target, extraGens, 88172645463325252n + 99991n, 3, maxN);
    for (const e of ex) if (e.matched > base[0].matched) out.push(resolveOption(pool, target, e, true));
  }
  for (const b of base) out.push(resolveOption(pool, target, b, false));
  return out;
}

// ── HTML panels (fixture state: target GGGYYY, exact, Large3x3, Hemp) ───────

function paintGenes(s) {
  let out = "";
  for (const c of s) out += `<span class="${c === "G" || c === "Y" || c === "H" ? "g" : "r"}">${c}</span>`;
  return out;
}

const countG = (s) => { let n = 0; for (const c of s) if (c === "G") n++; return n; };

function fmtMin(m) {
  if (m === 0) return "0 min";
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

function donorCounts(pool, best) {
  const out = [];
  for (let slot = 0; slot < 6; slot++) {
    const want = best[slot];
    let donors = 0;
    for (const g of pool) if (g[slot] === want) donors++;
    out.push(donors);
  }
  return out;
}

const geneAt = (s, slot) => {
  const bg = parseOpt(s) ?? junkGenome();
  return CHAROF[bg[slot]];
};

function optionsHtml(s) {
  let out = "";
  const target = parseOpt(s.target) ?? junkGenome();
  const anyOrder = !s.matchModeExact;
  for (let i = 0; i < s.options.length; i++) {
    const o = s.options[i];
    const cls = i === s.selectedOption ? "option-card active" : i === 0 ? "option-card best" : "option-card";
    const inPool = s.pool.some((p) => genomeToStr(p) === o.best);
    const matched = anyOrder ? (parseOpt(o.best) !== null ? multisetOverlap(parseOpt(o.best), target) : o.matched) : o.matched;
    const meta = o.generations === 0
      ? "ya en tu lista · 0 generaciones"
      : `${o.generations} generación(es) · resultado esperado${o.extra ? " · ruta extendida" : ""}`;
    const flag = i === 0
      ? (o.extra ? "★ mejor con intermedias" : "★ mejor resultado")
      : o.extra ? "🧬 ruta con intermedias" : inPool ? "✓ ya la tienes" : "ruta alternativa";
    const pct = Math.floor((matched * 100) / 6);
    const scoreLabel = anyOrder ? `${matched}/6 letras` : `${matched}/6`;
    out += `<div class="${cls}"><div class="option-head"><span>Opción ${i + 1}</span><span>${scoreLabel}</span></div>`;
    out += `<div class="option-best">${paintGenes(o.best)}</div>`;
    out += `<div class="option-meta">${meta}</div>`;
    out += `<div class="option-progress"><span style="width:${pct}%"></span></div>`;
    out += `<div class="option-flag">${flag}</div></div>`;
  }
  const hasExtra = s.options.some((o) => o.extra);
  if (!hasExtra) {
    if (s.options.length > 0 && s.options[0].matched === 6 && !anyOrder) {
      out += '<div class="option-card note"><div class="option-head"><span>Ruta con intermedias</span><span>🧬</span></div><div class="option-flag">No hace falta</div><small>El objetivo ya se alcanza con el presupuesto actual de generaciones.</small></div>';
    } else if (s.options.length > 0) {
      const best = s.options[0].best;
      const bg = parseOpt(best) ?? junkGenome();
      const donors = donorCounts(s.pool, bg);
      let missing = "";
      let any = false;
      for (let slot = 0; slot < 6; slot++) {
        if (donors[slot] === 0) {
          if (any) missing += " · ";
          any = true;
          missing += `posición ${slot + 1}: ${geneAt(best, slot)} sin ningún donante`;
        }
      }
      if (any) {
        out += `<div class="option-card note"><div class="option-head"><span>Ruta con intermedias</span><span>🧬</span></div><div class="option-flag">No disponible</div><small>No se puede crear la letra que falta con esta lista: ${missing}.</small></div>`;
      } else {
        out += '<div class="option-card note"><div class="option-head"><span>Ruta con intermedias</span><span>🧬</span></div><div class="option-flag">Probada sin mejora</div><small>Se buscó una ruta extendida con más generaciones y no mejora el resultado actual. Prueba a bajar las generaciones o cambiar el objetivo.</small></div>';
      }
    }
  }
  return out;
}

function coverageHtml(s) {
  if (s.options.length === 0) return "";
  const o = s.options[s.selectedOption];
  const bg = parseOpt(o.best);
  if (bg === null) return "";
  const target = parseOpt(s.target) ?? junkGenome();
  let out = '<div class="panel"><label>Viabilidad del mejor resultado</label>';
  if (!s.matchModeExact) {
    let have = 0;
    for (let l = 0; l < 5; l++) {
      const want = countLetter(target, l);
      if (want === 0) continue;
      const avail = s.pool.filter((g) => countLetter(g, l) > 0).length;
      const cls = avail === 0 ? "bad" : "ok";
      out += `<div class="feas-row ${cls}">Letra <b>${CHAROF[l]}</b>: objetivo ${want} · tu lista tiene ${avail} planta(s) con esa letra en cualquier posición${avail === 0 ? " — ningún gen la tiene; cría un intermedio o consigue un clon con esa letra" : ""}</div>`;
      if (avail > 0) have += 1;
    }
    out += `<div class="feas-row">En modo «da igual el orden» tienes ${have}/5 letras distintas disponibles.</div>`;
  } else {
    const donors = donorCounts(s.pool, bg);
    let won = 0;
    for (let slot = 0; slot < 6; slot++) {
      if (bg[slot] === target[slot]) { won += 1; continue; }
      const d = donors[slot];
      const letter = CHAROF[target[slot]];
      if (d === 0) {
        out += `<div class="feas-row bad">Posición ${slot + 1}: <b>${letter}</b> — ningún gen de tu lista la tiene ahí. Imposible ganar este slot: busca un clon con ${letter} en la posición ${slot + 1}, o cría un intermedio.</div>`;
      } else if (d === 1) {
        out += `<div class="feas-row warn">Posición ${slot + 1}: <b>${letter}</b> — solo 1 donante. Hacen falta 2 votos para ganarla: consigue otro clon con ${letter} en la posición ${slot + 1}, o cría un intermedio.</div>`;
      } else {
        out += `<div class="feas-row ok">Posición ${slot + 1}: <b>${letter}</b> — ${d} donantes disponibles.</div>`;
      }
    }
    out += `<div class="feas-row">Resultado actual: ${won}/6 posiciones exactas.</div>`;
  }
  out += "</div>";
  return out;
}

const planterCellCentre = (step) => {
  const cg = step.centreIsJunk ? '<span class="muted">junk</span>' : paintGenes(step.centre);
  return `<div class="cell centre"><span class="order">★</span><span class="genes">${cg}</span><span class="role">centro</span></div>`;
};

const planterCellDonor = (step, idx) => {
  if (idx < step.neighbours.length) {
    return `<div class="cell"><span class="order">${idx + 1}º</span><span class="genes">${paintGenes(step.neighbours[idx])}</span><span class="role">donante</span></div>`;
  }
  return '<div class="cell empty"><span class="genes">······</span><span class="role">vacío</span></div>';
};

function planterHtml(s) {
  if (s.options.length === 0) return "";
  const o = s.options[s.selectedOption];
  if (o.steps.length === 0) return '<div class="note">Ya tienes el mejor gen en tu lista; no hace falta cruzar.</div>';
  const step = o.steps[s.currentStep];
  let out = `<label>Caja grande 3×3 (9 huecos) — paso ${s.currentStep + 1}/${o.steps.length} (★ = planta central; nº = orden de plantado de donantes)</label><div class="planter">`;
  for (let pos = 0; pos < 9; pos++) {
    if (pos === 4) out += planterCellCentre(step);
    else out += planterCellDonor(step, pos < 4 ? pos : pos - 1);
  }
  out += "</div>";
  return out;
}

function timelineHtml(s) {
  if (s.options.length === 0) return "";
  const o = s.options[s.selectedOption];
  if (o.steps.length === 0) return "";
  let out = '<label>Generaciones</label><div class="gen-timeline">';
  for (let i = 0; i < o.steps.length; i++) {
    const st = o.steps[i];
    const cls = i === s.currentStep ? "gen-card active" : "gen-card";
    out += `<div class="${cls}"><div class="gen-head"><span>Generación ${i + 1}</span><span>${st.matched}/6</span></div>`;
    out += `<div class="gen-result">${paintGenes(st.result)}</div></div>`;
  }
  out += "</div>";
  return out;
}

function processHtml(s) {
  if (s.options.length === 0) return "";
  const o = s.options[s.selectedOption];
  const cb = 1, mat = 60, fru = 30, ripeH = 24;
  let out = '<div class="proc-card">';
  if (o.steps.length === 0) {
    const ff = 100 + 25 * countG(o.best);
    const ripe = Math.floor((21 * 100 + cb * 100 + mat * 100 + fru * 100) / ff);
    out += `<div class="proc-top"><div><span class="proc-kicker">Resumen temporal · Hemp / Cloth</span><div class="proc-best">${paintGenes(o.best)} <span>${o.matched}/6</span></div></div><div class="proc-total"><span>Tiempo hasta tener el gen</span><strong>0 min · ya en tu lista</strong></div></div>`;
    out += `<div class="proc-sub">Ya tienes el mejor gen en tu lista; no hace falta cruzar. Para cosecharlo, planta un clon y espera a Ripe (~${fmtMin(ripe)}).</div>`;
    out += "</div>";
    return out;
  }
  let t = 0;
  let rows = "";
  for (let i = 0; i < o.steps.length; i++) {
    const st = o.steps[i];
    const g = st.centreIsJunk ? 0 : countG(st.centre);
    const factor = 100 + 25 * g;
    const toCross = Math.floor((21 * 100) / factor);
    const donorAt = t + Math.floor((16 * 100) / factor);
    const crossAt = t + toCross;
    const matureAt = crossAt + Math.floor((cb * 100) / factor);
    rows += `<div class="proc-row"><div class="proc-gen">Gen ${i + 1}</div>`;
    const centreHtml = st.centreIsJunk ? "junk" : paintGenes(st.centre);
    rows += `<div class="proc-cell"><span>Centro</span><b>${centreHtml}</b><small>plantar ${fmtMin(t)} · ${g}G</small></div>`;
    rows += `<div class="proc-cell"><span>Donantes</span><b>${st.neighbours.length} plantas</b><small>plantar ${fmtMin(donorAt)} (Sapling medio)</small></div>`;
    rows += `<div class="proc-cell"><span>Cruce</span><b>Crossbreed</b><small>${fmtMin(crossAt)} · mantener hasta ${fmtMin(matureAt)}</small></div>`;
    rows += `<div class="proc-cell"><span>Resultado</span><b>${paintGenes(st.result)}</b><small>Mature/clonar ${fmtMin(matureAt)}</small></div></div>`;
    t = matureAt;
  }
  const fg = countG(o.best);
  const ff = 100 + 25 * fg;
  const matureDur = Math.floor((mat * 100) / ff);
  const fruitingDur = Math.floor((fru * 100) / ff);
  const ripeAt = t + matureDur + fruitingDur;
  out += `<div class="proc-top"><div><span class="proc-kicker">Resumen temporal · Hemp / Cloth</span><div class="proc-best">${paintGenes(o.best)} <span>${o.matched}/6</span></div></div><div class="proc-total"><span>Tiempo hasta tener el gen</span><strong>${fmtMin(t)} · ${o.steps.length} generación(es)</strong></div></div>`;
  out += `<div class="proc-sub">Cosecha madura (Ripe) estimada: <b>${fmtMin(ripeAt)}</b> desde el inicio · condiciones óptimas · ${fg}G en el resultado · Mature ${fmtMin(matureDur)}, Fruiting ${fmtMin(fruitingDur)} · Ripe ${ripeH}h</div>`;
  out += '<div class="proc-table">';
  out += rows;
  out += "</div>";
  out += '<div class="proc-stages"><span><b>Seed</b> 1m</span><span><b>Seedling</b> 10m</span><span><b>Sapling</b> 10m</span><span><b>Crossbreed</b> 1m</span><span><b>Mature</b> 60m</span><span><b>Fruiting</b> 30m</span></div>';
  out += '<div class="proc-notes">Plantar el centro primero; donantes a mitad de Sapling. El centro cruza al entrar en Crossbreed; mantener donantes vivos hasta pasado Crossbreed. Clonar en Sapling para conservar genes previos, o en Mature para conservar el resultado.</div>';
  out += "</div>";
  return out;
}

// ── fixture + workload entry points (mirror bare-rust run_workload) ─────────

export const FIXTURE_POOL = "GWXWHH XGGHHH WHYWXH GYXWHX WHHYYY GYHYYY";
export const FIXTURE_TARGET = "GGGYYY";
export const FIXTURE_GENS = 6;
export const FIXTURE_MAX_N = 8;

function jsonEscape(s) {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t");
}

export function optionsJson(opts) {
  const parts = opts.map((o) => {
    const steps = o.steps.map((st) =>
      `{"centre":"${jsonEscape(st.centre)}","centre_is_junk":${st.centreIsJunk},"neighbours":[${st.neighbours.map((n) => `"${jsonEscape(n)}"`).join(",")}],"result":"${jsonEscape(st.result)}","matched":${st.matched}}`
    ).join(",");
    return `{"best":"${jsonEscape(o.best)}","matched":${o.matched},"generations":${o.generations},"steps":[${steps}],"extra":${o.extra}}`;
  });
  return "[" + parts.join(",") + "]";
}

export function simulateJson(r) {
  const samples = r.samples.map((s) => `{"target":"${s.target}","best":"${s.best}","matched":${s.matched},"generations":${s.generations},"reachable":${s.reachable}}`).join(",");
  return `{"cases":${r.cases},"exact":${r.exact},"impossible":${r.impossible},"closest":${r.closest_only},"avg_x10":${r.avg_generations_x10},"dist":[${r.distribution.join(",")}],"slots":[${r.impossible_slots.join(",")}],"samples":[${samples}]}`;
}

export function runWorkload(id, input) {
  if (id === 1) {
    const lines = input.split("\n");
    const targetS = lines[0] || FIXTURE_TARGET;
    const gens = parseInt(lines[1]) || FIXTURE_GENS;
    const maxN = parseInt(lines[2]) || FIXTURE_MAX_N;
    const pool = parsePool(FIXTURE_POOL);
    const target = parseOpt(targetS);
    const opts = buildOptions(pool, target, gens, maxN);
    return optionsJson(opts);
  }
  if (id === 2) {
    const lines = input.split("\n");
    const r = runSimulation({
      cases: lines[0] ? parseInt(lines[0]) : 1000,
      pool_size: lines[1] ? parseInt(lines[1]) : 50,
      generations: lines[2] ? parseInt(lines[2]) : 8,
      seed: lines[3] ? parseInt(lines[3]) : 42,
      target: (lines[4] || "").trim(),
      match_mode: (lines[5] || "any_order").trim(),
    });
    return simulateJson(r);
  }
  if (id === 3) {
    const pool = parsePool(input);
    return "[" + pool.map((g) => `"${genomeToStr(g)}"`).join(",") + `],"count":${pool.length}`;
  }
  if (id === 4) {
    const lines = input.split("\n");
    const targetS = lines[0] || FIXTURE_TARGET;
    const gens = parseInt(lines[1]) || FIXTURE_GENS;
    const maxN = parseInt(lines[2]) || FIXTURE_MAX_N;
    const pool = parsePool(FIXTURE_POOL);
    const target = parseOpt(targetS);
    const opts = buildOptions(pool, target, gens, maxN);
    const st = { pool, target: targetS, matchModeExact: true, options: opts, selectedOption: 0, currentStep: 0 };
    const hO = optionsHtml(st), hC = coverageHtml(st), hP = processHtml(st), hT = timelineHtml(st), hL = planterHtml(st);
    const total = hO.length + hC.length + hP.length + hT.length + hL.length;
    return `{"options":${hO.length},"coverage":${hC.length},"process":${hP.length},"timeline":${hT.length},"planter":${hL.length},"total":${total}}`;
  }
  return `{"error":"unknown workload ${id}"}`;
}

// workload 4 full output with escaped html
export function runWorkload4Full(input) {
  const lines = input.split("\n");
  const targetS = lines[0] || FIXTURE_TARGET;
  const gens = parseInt(lines[1]) || FIXTURE_GENS;
  const maxN = parseInt(lines[2]) || FIXTURE_MAX_N;
  const pool = parsePool(FIXTURE_POOL);
  const target = parseOpt(targetS);
  const opts = buildOptions(pool, target, gens, maxN);
  const st = { pool, target: targetS, matchModeExact: true, options: opts, selectedOption: 0, currentStep: 0 };
  const hO = optionsHtml(st), hC = coverageHtml(st), hP = processHtml(st), hT = timelineHtml(st), hL = planterHtml(st);
  const all = hO + hC + hP + hT + hL;
  return {
    options: hO.length, coverage: hC.length, process: hP.length, timeline: hT.length, planter: hL.length,
    total: all.length, html: all,
  };
}
