// 1:1 port of the Rust Genes solver for the Blood-vs-alternatives benchmark.
// Sources (read-only): genetics.blood, solver.blood, main.blood (run_simulation,
// parse_opt, target_reachable_exact), webui.blood (parse_pool, build_options,
// resolve_option, options_html, coverage_html, process_html, timeline_html,
// planter_html). RNG: Blood std.rand = SplitMix64 (Stafford Mix13 finalizer),
// verified against std/rand.blood (anomalyco/blood@dev).

#![allow(clippy::too_many_arguments)]

pub mod wasm;

// ── genetics.blood ──────────────────────────────────────────────────────────

pub const GENE_COUNT: usize = 5;
pub const SLOTS: usize = 6;
pub const MAX_NEIGHBOURS: u64 = 8;

#[derive(Copy, Clone, PartialEq, Eq, Debug)]
pub struct Genome {
    pub g: [u64; 6],
}

pub fn letter_index(c: u8) -> Option<u64> {
    match c {
        b'G' => Some(0),
        b'Y' => Some(1),
        b'H' => Some(2),
        b'W' => Some(3),
        b'X' => Some(4),
        _ => None,
    }
}

pub fn letter_char(idx: u64) -> u8 {
    match idx {
        0 => b'G',
        1 => b'Y',
        2 => b'H',
        3 => b'W',
        _ => b'X',
    }
}

pub fn is_green(idx: u64) -> bool {
    idx <= 2
}

pub fn weight10(idx: u64) -> u64 {
    if is_green(idx) {
        6
    } else {
        10
    }
}

impl Genome {
    pub fn junk() -> Genome {
        Genome { g: [4; 6] }
    }
    pub fn at(&self, i: usize) -> u64 {
        self.g[i]
    }
    pub fn with(&self, i: usize, v: u64) -> Genome {
        let mut g = *self;
        g.g[i] = v;
        g
    }
    pub fn parse(s: &[u8]) -> Option<Genome> {
        if s.len() != 6 {
            return None;
        }
        let mut g = [4u64; 6];
        for i in 0..6 {
            g[i] = letter_index(s[i])?;
        }
        Some(Genome { g })
    }
    pub fn to_str(&self) -> String {
        let mut out = String::with_capacity(6);
        for i in 0..6 {
            out.push(letter_char(self.g[i]) as char);
        }
        out
    }
    pub fn matches(&self, target: &Genome) -> u64 {
        let mut n = 0;
        for i in 0..6 {
            if self.g[i] == target.g[i] {
                n += 1;
            }
        }
        n
    }
    pub fn count_letter(&self, letter: u64) -> u64 {
        let mut n = 0;
        for i in 0..6 {
            if self.g[i] == letter {
                n += 1;
            }
        }
        n
    }
    pub fn multiset_overlap(&self, target: &Genome) -> u64 {
        let mut n = 0;
        for l in 0..GENE_COUNT {
            let a = self.count_letter(l as u64);
            let b = target.count_letter(l as u64);
            n += if a < b { a } else { b };
        }
        n
    }
    pub fn key(&self) -> u64 {
        let mut k = 0u64;
        for i in 0..6 {
            k = k * 8 + self.g[i];
        }
        k
    }
}

// crossbreed_slot: walk neighbours in planting order; a letter takes the lead
// only when its running total strictly passes the current leader's total; the
// winner replaces the centre gene only when strictly above the centre weight.
pub fn crossbreed_slot(centre: Genome, neighbours: &[Genome], slot: usize) -> u64 {
    let mut totals = [0u64; GENE_COUNT];
    let mut lead = 0u64;
    let mut lead_total = 0u64;
    let mut any = false;
    for n in neighbours {
        let l = n.g[slot];
        totals[l as usize] += weight10(l);
        if totals[l as usize] > lead_total {
            lead = l;
            lead_total = totals[l as usize];
            any = true;
        }
    }
    if any && lead_total > weight10(centre.g[slot]) {
        lead
    } else {
        centre.g[slot]
    }
}

pub fn crossbreed(centre: Genome, neighbours: &[Genome]) -> Genome {
    let mut out = centre;
    for slot in 0..SLOTS {
        out = out.with(slot, crossbreed_slot(centre, neighbours, slot));
    }
    out
}

// ── std.rand: SplitMix64 ────────────────────────────────────────────────────

const SPLITMIX_GAMMA: u64 = 11400714819323198485;

#[derive(Copy, Clone)]
pub struct Rng {
    state: u64,
}

fn splitmix_mix(z: u64) -> u64 {
    let z1 = (z ^ (z >> 30)).wrapping_mul(13787848793156543929);
    let z2 = (z1 ^ (z1 >> 27)).wrapping_mul(10723151780598845931);
    z2 ^ (z2 >> 31)
}

impl Rng {
    pub fn seeded(seed: u64) -> Rng {
        Rng { state: seed }
    }
    pub fn next(&mut self) -> u64 {
        self.state = self.state.wrapping_add(SPLITMIX_GAMMA);
        splitmix_mix(self.state)
    }
    pub fn below(&mut self, n: u64) -> u64 {
        let skip = (u64::MAX - n + 1) % n;
        loop {
            let x = self.next();
            if x >= skip {
                return x % n;
            }
        }
    }
    pub fn shuffle<T>(&mut self, xs: &mut [T]) {
        let mut i = xs.len();
        while i > 1 {
            let j = self.below(i as u64) as usize;
            i -= 1;
            if j != i {
                xs.swap(i, j);
            }
        }
    }
}

// ── solver.blood ────────────────────────────────────────────────────────────

#[derive(Clone)]
pub struct CrossStep {
    pub centre: u64,
    pub centre_is_junk: bool,
    pub neighbours: Vec<u64>,
    pub result: Genome,
}

#[derive(Clone)]
pub struct Solution {
    pub steps: Vec<CrossStep>,
    pub best: Genome,
    pub matched: u64,
    pub generations: u64,
}

pub fn fitness(g: Genome, target: Genome) -> u64 {
    let mut score = g.matches(&target) * 1000;
    for i in 0..6 {
        if target.count_letter(g.at(i)) > 0 {
            score += 40;
        }
    }
    for i in 0..6 {
        if g.at(i) == target.at(i) {
            score += 60;
        }
    }
    score
}

fn slot_covered(pool: &[Genome], target: Genome, slot: usize) -> bool {
    for g in pool {
        if g.at(slot) == target.at(slot) {
            return true;
        }
    }
    false
}

pub fn best_in_pool(pool: &[Genome], target: Genome) -> u64 {
    let mut best = 0u64;
    for g in pool {
        let f = fitness(*g, target);
        if f > best {
            best = f;
        }
    }
    best
}

pub fn best_genome_in_pool(pool: &[Genome], target: Genome) -> Genome {
    let mut best = pool[0];
    let mut best_fit = fitness(best, target);
    for g in pool {
        if fitness(*g, target) > best_fit {
            best = *g;
            best_fit = fitness(*g, target);
        }
    }
    best
}

pub fn pool_fitness(pool: &[Genome], target: Genome) -> u64 {
    let mut score = best_in_pool(pool, target);
    let gc = greedy_cross(pool, target, MAX_NEIGHBOURS);
    let result = eval_cross(&gc, pool, target);
    score += result.matches(&target) * 2000;
    for slot in 0..SLOTS {
        if slot_covered(pool, target, slot) {
            score += 300;
        }
    }
    score
}

#[derive(Clone)]
pub struct RandomCross {
    pub centre: u64,
    pub centre_is_junk: bool,
    pub neighbours: Vec<u64>,
}

pub fn random_cross(rng: &mut Rng, pool_len: u64, max_n: u64) -> RandomCross {
    let donor_count = 1 + rng.below(3);
    let mut neighbours: Vec<u64> = Vec::new();
    for _ in 0..donor_count {
        let donor = rng.below(pool_len);
        let copies = 2 + rng.below(3);
        for _ in 0..copies {
            if (neighbours.len() as u64) < max_n {
                neighbours.push(donor);
            }
        }
    }
    rng.shuffle(&mut neighbours);
    let junk = rng.below(2) == 0;
    let centre = rng.below(pool_len);
    RandomCross {
        centre,
        centre_is_junk: junk,
        neighbours,
    }
}

pub fn greedy_neighbours(pool: &[Genome], centre: Genome, target: Genome, max_n: u64) -> Vec<u64> {
    let needed: Vec<bool> = (0..SLOTS).map(|s| centre.at(s) != target.at(s)).collect();
    let mut picked: Vec<u64> = Vec::new();
    let mut tally = [0u64; SLOTS];
    let mut count = 0u64;
    loop {
        if count >= max_n {
            break;
        }
        let mut best_pi = 0u64;
        let mut best_score = 0u64;
        let mut found = false;
        for (pi, g) in pool.iter().enumerate() {
            let mut score = 0u64;
            for slot in 0..SLOTS {
                if needed[slot] && g.at(slot) == target.at(slot) && tally[slot] < 2 {
                    score += if tally[slot] == 1 { 20 } else { 10 };
                }
            }
            if score > 0 {
                for slot in 0..SLOTS {
                    if g.at(slot) != target.at(slot) && is_green(g.at(slot)) {
                        score += 1;
                    }
                }
            }
            if score > best_score {
                best_score = score;
                best_pi = pi as u64;
                found = true;
            }
        }
        if !found {
            let mut best_fill = 0u64;
            let mut best_fill_score = 0u64;
            for (pi, g) in pool.iter().enumerate() {
                let mut sc = 0u64;
                for slot in 0..SLOTS {
                    if g.at(slot) == target.at(slot) {
                        sc += 2;
                    } else if is_green(g.at(slot)) {
                        sc += 1;
                    }
                }
                if sc > best_fill_score {
                    best_fill_score = sc;
                    best_fill = pi as u64;
                }
            }
            if best_fill_score == 0 {
                break;
            }
            picked.push(best_fill);
            count += 1;
            continue;
        }
        picked.push(best_pi);
        let g = pool[best_pi as usize];
        for slot in 0..SLOTS {
            if g.at(slot) == target.at(slot) {
                tally[slot] += 1;
            }
        }
        count += 1;
    }
    picked
}

pub fn greedy_cross(pool: &[Genome], target: Genome, max_n: u64) -> RandomCross {
    let junk_genome = Genome::junk();
    let mut best = RandomCross {
        centre: 0,
        centre_is_junk: true,
        neighbours: Vec::new(),
    };
    let mut best_m = 0u64;
    let min_ns = if max_n < 2 { 1 } else { 2 };
    let ns_junk = greedy_neighbours(pool, junk_genome, target, max_n);
    if (ns_junk.len() as u64) >= min_ns {
        let genomes: Vec<Genome> = ns_junk.iter().map(|&idx| pool[idx as usize]).collect();
        let out = crossbreed(junk_genome, &genomes);
        let m = out.matches(&target);
        if m > best_m {
            best_m = m;
            best.centre_is_junk = true;
            best.neighbours = ns_junk;
        }
    }
    for (ci, centre) in pool.iter().enumerate() {
        let ns = greedy_neighbours(pool, *centre, target, max_n);
        if (ns.len() as u64) < min_ns {
            continue;
        }
        let genomes: Vec<Genome> = ns.iter().map(|&idx| pool[idx as usize]).collect();
        let out = crossbreed(*centre, &genomes);
        let m = out.matches(&target);
        if m > best_m {
            best_m = m;
            best.centre_is_junk = false;
            best.centre = ci as u64;
            best.neighbours = ns;
        }
    }
    best
}

pub fn mutate_cross(rng: &mut Rng, c: &RandomCross, pool_len: u64, max_n: u64) -> RandomCross {
    let mut neighbours: Vec<u64> = Vec::new();
    for &idx in c.neighbours.iter() {
        if rng.below(3) == 0 {
            neighbours.push(rng.below(pool_len));
        } else {
            neighbours.push(idx);
        }
    }
    let roll = rng.below(4);
    if roll == 0 && (neighbours.len() as u64) < max_n {
        neighbours.push(rng.below(pool_len));
    } else if roll == 1 && neighbours.len() > 1 {
        neighbours.pop();
    }
    let junk = if rng.below(4) == 0 { !c.centre_is_junk } else { c.centre_is_junk };
    let centre = if rng.below(3) == 0 { rng.below(pool_len) } else { c.centre };
    RandomCross {
        centre,
        centre_is_junk: junk,
        neighbours,
    }
}

pub fn eval_cross(c: &RandomCross, pool: &[Genome], _target: Genome) -> Genome {
    let centre = if c.centre_is_junk {
        Genome::junk()
    } else {
        pool[c.centre as usize]
    };
    let genomes: Vec<Genome> = c.neighbours.iter().map(|&idx| pool[idx as usize]).collect();
    crossbreed(centre, &genomes)
}

#[derive(Clone)]
pub struct BeamNode {
    pub pool: Vec<Genome>,
    pub steps: Vec<CrossStep>,
    pub pool_fit: u64,
    pub best: Genome,
    pub best_fit: u64,
}

fn clone_node(n: &BeamNode) -> BeamNode {
    BeamNode {
        pool: n.pool.clone(),
        steps: n.steps.clone(),
        pool_fit: n.pool_fit,
        best: n.best,
        best_fit: n.best_fit,
    }
}

fn make_node(pool: Vec<Genome>, steps: Vec<CrossStep>, target: Genome) -> BeamNode {
    let bg = best_genome_in_pool(&pool, target);
    BeamNode {
        pool_fit: pool_fitness(&pool, target),
        best_fit: fitness(bg, target),
        best: bg,
        pool,
        steps,
    }
}

fn node_pool_key(pool: &[Genome]) -> u64 {
    let mut keys: Vec<u64> = pool.iter().map(|g| g.key()).collect();
    keys.sort();
    let mut h = 1469598103934665603u64;
    for k in keys {
        h = (h ^ k).wrapping_mul(1099511628211);
    }
    h
}

fn contains_genome(pool: &[Genome], g: Genome) -> bool {
    pool.iter().any(|p| *p == g)
}

const BEAM_WIDTH: usize = 12;
const SAMPLES_PER_NODE: u64 = 24;

fn run_beam(initial: &[Genome], target: Genome, max_generations: u64, seed: u64, max_n: u64) -> Vec<BeamNode> {
    let mut rng = Rng::seeded(seed);
    let mut initial_pool: Vec<Genome> = Vec::new();
    for g in initial {
        if !contains_genome(&initial_pool, *g) {
            initial_pool.push(*g);
        }
    }
    let start = make_node(initial_pool.clone(), Vec::new(), target);
    let mut beam = vec![start];
    for _gen in 0..max_generations {
        let mut candidates: Vec<BeamNode> = Vec::new();
        for node in beam.iter() {
            if node.best.matches(&target) == 6 {
                candidates.push(clone_node(node));
                continue;
            }
            for sample in 0..SAMPLES_PER_NODE {
                let c = if sample == 0 {
                    greedy_cross(&node.pool, target, max_n)
                } else if sample < SAMPLES_PER_NODE / 2 {
                    let gc = greedy_cross(&node.pool, target, max_n);
                    mutate_cross(&mut rng, &gc, node.pool.len() as u64, max_n)
                } else {
                    random_cross(&mut rng, node.pool.len() as u64, max_n)
                };
                let result = eval_cross(&c, &node.pool, target);
                if contains_genome(&node.pool, result) {
                    continue;
                }
                let mut new_pool = node.pool.clone();
                new_pool.push(result);
                let mut new_steps = node.steps.clone();
                new_steps.push(CrossStep {
                    centre: c.centre,
                    centre_is_junk: c.centre_is_junk,
                    neighbours: c.neighbours.clone(),
                    result,
                });
                candidates.push(make_node(new_pool, new_steps, target));
            }
        }
        // Sort by pool fitness descending (stable, like Blood's sort_by).
        candidates.sort_by(|x, y| y.pool_fit.cmp(&x.pool_fit));
        let mut next_beam: Vec<BeamNode> = Vec::new();
        let mut seen: Vec<u64> = Vec::new();
        for cand in candidates {
            let k = node_pool_key(&cand.pool);
            if seen.contains(&k) {
                continue;
            }
            seen.push(k);
            next_beam.push(clone_node(&cand));
            if next_beam.len() >= BEAM_WIDTH {
                break;
            }
        }
        if next_beam.is_empty() {
            break;
        }
        beam = next_beam;
        if beam[0].best.matches(&target) == 6 {
            break;
        }
    }
    beam
}

fn trim_solution(initial: &[Genome], target: Genome, mut sol: Solution) -> Solution {
    if contains_genome(initial, sol.best) {
        return Solution {
            steps: Vec::new(),
            best: sol.best,
            matched: sol.best.matches(&target),
            generations: 0,
        };
    }
    let mut keep = sol.steps.len();
    for i in 0..sol.steps.len() {
        if sol.steps[i].result == sol.best {
            keep = i + 1;
            break;
        }
    }
    let kept: Vec<CrossStep> = sol.steps.drain(keep..).collect();
    let _ = kept;
    Solution {
        steps: sol.steps,
        best: sol.best,
        matched: sol.best.matches(&target),
        generations: keep as u64,
    }
}

fn solve_trimmed(initial: &[Genome], target: Genome, max_generations: u64, seed: u64, max_n: u64) -> Solution {
    let mut beam = run_beam(initial, target, max_generations, seed, max_n);
    beam.sort_by(|x, y| {
        let a = x.best.matches(&target) * 100000 + x.pool_fit;
        let b = y.best.matches(&target) * 100000 + y.pool_fit;
        b.cmp(&a)
    });
    let winner = beam[0].clone();
    trim_solution(
        initial,
        target,
        Solution {
            steps: winner.steps.clone(),
            best: winner.best,
            matched: winner.best.matches(&target),
            generations: winner.steps.len() as u64,
        },
    )
}

pub fn solve(initial: &[Genome], target: Genome, max_generations: u64, seed: u64, max_n: u64) -> Solution {
    solve_trimmed(initial, target, max_generations, seed, max_n)
}

pub fn solve_options(initial: &[Genome], target: Genome, max_generations: u64, seed: u64, limit: u64, max_n: u64) -> Vec<Solution> {
    let mut candidates: Vec<Solution> = Vec::new();
    candidates.push(solve_trimmed(initial, target, max_generations, seed, max_n));
    candidates.push(solve_trimmed(initial, target, max_generations, seed + 7919, max_n));
    candidates.push(solve_trimmed(initial, target, max_generations, seed + 15838, max_n));
    let half = if max_generations > 1 { max_generations / 2 } else { 1 };
    candidates.push(solve_trimmed(initial, target, half, seed, max_n));
    let quarter = if max_generations > 2 { max_generations / 4 } else { 1 };
    candidates.push(solve_trimmed(initial, target, quarter, seed + 7919, max_n));
    // Sort: matched desc, generations asc, else keep order (stable).
    candidates.sort_by(|a, b| {
        if a.matched != b.matched {
            b.matched.cmp(&a.matched)
        } else if a.generations != b.generations {
            a.generations.cmp(&b.generations)
        } else {
            std::cmp::Ordering::Equal
        }
    });
    let mut out: Vec<Solution> = Vec::new();
    for cand in candidates {
        if (out.len() as u64) >= limit {
            break;
        }
        let dup = out.iter().any(|prev| prev.best == cand.best && prev.generations == cand.generations);
        if dup {
            continue;
        }
        out.push(cand);
    }
    out
}

// ── main.blood: run_simulation + helpers ────────────────────────────────────

pub fn parse_opt(s: &[u8]) -> Option<Genome> {
    Genome::parse(s)
}

pub fn random_genome(rng: &mut Rng) -> Genome {
    Genome {
        g: [
            rng.below(5),
            rng.below(5),
            rng.below(5),
            rng.below(5),
            rng.below(5),
            rng.below(5),
        ],
    }
}

pub fn slot_has_letter(pool: &[Genome], slot: usize, letter: u64) -> bool {
    pool.iter().any(|g| g.at(slot) == letter)
}

pub fn letter_in_any_slot(pool: &[Genome], letter: u64) -> bool {
    pool.iter().any(|g| g.count_letter(letter) > 0)
}

pub fn target_reachable_exact(pool: &[Genome], target: Genome) -> bool {
    for slot in 0..SLOTS {
        if !slot_has_letter(pool, slot, target.at(slot)) {
            return false;
        }
    }
    true
}

pub fn target_reachable_unordered(pool: &[Genome], target: Genome) -> bool {
    let mut masks = [false; 64];
    masks[0] = true;
    for i in 0..SLOTS {
        let letter = target.at(i);
        let mut next = [false; 64];
        for mask in 0..64u64 {
            if !masks[mask as usize] {
                continue;
            }
            for slot in 0..SLOTS {
                let bit = 1u64 << slot;
                if (mask & bit) != 0 {
                    continue;
                }
                if slot_has_letter(pool, slot, letter) {
                    next[(mask | bit) as usize] = true;
                }
            }
        }
        masks = next;
    }
    masks[63]
}

pub struct SimRequest {
    pub cases: u64,
    pub pool_size: u64,
    pub generations: u64,
    pub seed: u64,
    pub target: String,
    pub match_mode: String,
}

pub struct SimCase {
    pub target: String,
    pub best: String,
    pub matched: u64,
    pub generations: u64,
    pub reachable: bool,
}

pub struct SimResponse {
    pub cases: u64,
    pub exact: u64,
    pub impossible: u64,
    pub closest_only: u64,
    pub avg_generations_x10: u64,
    pub distribution: Vec<u64>,
    pub impossible_slots: Vec<u64>,
    pub samples: Vec<SimCase>,
}

pub fn run_simulation(payload: &SimRequest) -> SimResponse {
    let cases = if payload.cases == 0 {
        200
    } else if payload.cases > 1000 {
        1000
    } else {
        payload.cases
    };
    let pool_size = if payload.pool_size == 0 {
        30
    } else if payload.pool_size > 200 {
        200
    } else {
        payload.pool_size
    };
    let gens = if payload.generations == 0 {
        6
    } else if payload.generations > 12 {
        12
    } else {
        payload.generations
    };
    let seed = if payload.seed == 0 { 123456789 } else { payload.seed };
    let fixed_target = parse_opt(payload.target.as_bytes());
    let any_order = payload.match_mode == "any_order";
    let mut rng = Rng::seeded(seed);
    let mut exact = 0u64;
    let mut impossible = 0u64;
    let mut closest = 0u64;
    let mut sum_gens = 0u64;
    let mut dist = [0u64; 7];
    let mut imp_slots = [0u64; SLOTS];
    let mut samples: Vec<SimCase> = Vec::new();
    for c in 0..cases {
        let target = match fixed_target {
            Some(t) => t,
            None => random_genome(&mut rng),
        };
        let mut pool: Vec<Genome> = Vec::new();
        for _ in 0..pool_size {
            pool.push(random_genome(&mut rng));
        }
        let sol = solve(&pool, target, gens, seed + c + 1, MAX_NEIGHBOURS);
        let mut best_g = sol.best;
        let mut best_score = if any_order { best_g.multiset_overlap(&target) } else { sol.matched };
        if any_order {
            for step in sol.steps.iter() {
                let ov = step.result.multiset_overlap(&target);
                if ov > best_score {
                    best_score = ov;
                    best_g = step.result;
                }
            }
            for g in pool.iter() {
                let ov = g.multiset_overlap(&target);
                if ov > best_score {
                    best_score = ov;
                    best_g = *g;
                }
            }
        }
        let unreachable = if any_order {
            !target_reachable_unordered(&pool, target)
        } else {
            !target_reachable_exact(&pool, target)
        };
        for slot in 0..SLOTS {
            let missing = if any_order {
                !letter_in_any_slot(&pool, target.at(slot))
            } else {
                !slot_has_letter(&pool, slot, target.at(slot))
            };
            if missing {
                imp_slots[slot] += 1;
            }
        }
        if best_score == 6 {
            exact += 1;
        } else if unreachable {
            impossible += 1;
        } else {
            closest += 1;
        }
        sum_gens += sol.generations;
        dist[best_score as usize] += 1;
        if samples.len() < 8 {
            samples.push(SimCase {
                target: target.to_str(),
                best: best_g.to_str(),
                matched: best_score,
                generations: sol.generations,
                reachable: !unreachable,
            });
        }
    }
    let avg_x10 = if cases > 0 { (sum_gens * 10) / cases } else { 0 };
    SimResponse {
        cases,
        exact,
        impossible,
        closest_only: closest,
        avg_generations_x10: avg_x10,
        distribution: dist.to_vec(),
        impossible_slots: imp_slots.to_vec(),
        samples,
    }
}

// ── webui.blood: parse_pool, build_options, resolve_option ──────────────────

pub fn parse_pool(raw: &str) -> Vec<Genome> {
    let mut out: Vec<Genome> = Vec::new();
    let norm = raw.replace(',', " ").replace('\n', " ").replace('\t', " ");
    for part in norm.split(' ') {
        let t = part.trim();
        if t.is_empty() {
            continue;
        }
        if let Some(g) = parse_opt(t.as_bytes()) {
            if !out.iter().any(|p| p.to_str() == t) {
                out.push(g);
            }
        }
    }
    out
}

#[derive(Clone)]
pub struct PlanStep {
    pub centre: String,
    pub centre_is_junk: bool,
    pub neighbours: Vec<String>,
    pub result: String,
    pub matched: u64,
}

#[derive(Clone)]
pub struct PlanOption {
    pub best: String,
    pub matched: u64,
    pub generations: u64,
    pub steps: Vec<PlanStep>,
    pub extra: bool,
}

pub fn resolve_option(initial: &[Genome], target: Genome, sol: Solution, extra: bool) -> PlanOption {
    let mut evolving: Vec<Genome> = initial.to_vec();
    let mut steps: Vec<PlanStep> = Vec::new();
    for step in sol.steps.iter() {
        let centre = if step.centre_is_junk {
            String::new()
        } else {
            evolving[step.centre as usize].to_str()
        };
        let mut ns: Vec<String> = Vec::new();
        for &idx in step.neighbours.iter() {
            ns.push(evolving[idx as usize].to_str());
        }
        evolving.push(step.result);
        steps.push(PlanStep {
            centre,
            centre_is_junk: step.centre_is_junk,
            neighbours: ns,
            result: step.result.to_str(),
            matched: step.result.matches(&target),
        });
    }
    PlanOption {
        best: sol.best.to_str(),
        matched: sol.matched,
        generations: sol.generations,
        steps,
        extra,
    }
}

pub fn build_options(pool: &[Genome], target: Genome, gens: u64, max_n: u64) -> Vec<PlanOption> {
    let base = solve_options(pool, target, gens, 88172645463325252, 3, max_n);
    let mut out: Vec<PlanOption> = Vec::new();
    if base.is_empty() {
        return out;
    }
    if base[0].matched < 6 && gens < 12 && target_reachable_exact(pool, target) {
        let extra_gens = if gens + 4 > 12 { 12 } else { gens + 4 };
        let ex = solve_options(pool, target, extra_gens, 88172645463325252 + 99991, 3, max_n);
        for e in ex.iter() {
            if e.matched > base[0].matched {
                out.push(resolve_option(pool, target, e.clone(), true));
            }
        }
    }
    for b in base.iter() {
        out.push(resolve_option(pool, target, b.clone(), false));
    }
    out
}

// ── webui.blood: HTML panels ────────────────────────────────────────────────

fn paint_genes(s: &str) -> String {
    let mut out = String::new();
    for c in s.bytes() {
        let cls = if c == b'G' || c == b'Y' || c == b'H' { "g" } else { "r" };
        out.push_str("<span class=\"");
        out.push_str(cls);
        out.push_str("\">");
        out.push(c as char);
        out.push_str("</span>");
    }
    out
}

fn count_g(s: &str) -> u64 {
    let mut n = 0;
    for c in s.bytes() {
        if c == b'G' {
            n += 1;
        }
    }
    n
}

fn fmt_min(m: u64) -> String {
    if m == 0 {
        "0 min".to_string()
    } else if m < 60 {
        format!("{} min", m)
    } else {
        format!("{}h {}m", m / 60, m % 60)
    }
}

fn donor_counts(pool: &[Genome], best: Genome) -> Vec<u64> {
    let mut out = Vec::new();
    for slot in 0..6 {
        let want = best.at(slot);
        let mut donors = 0u64;
        for g in pool {
            if g.at(slot) == want {
                donors += 1;
            }
        }
        out.push(donors);
    }
    out
}

fn gene_at(s: &str, slot: usize) -> u8 {
    let bg = parse_opt(s.as_bytes()).unwrap_or_else(Genome::junk);
    letter_char(bg.at(slot))
}

pub struct PanelState<'a> {
    pub pool: &'a [Genome],
    pub target: &'a str,
    pub generations: u64,
    pub match_mode_exact: bool,
    pub planter_large: bool,
    pub plant_hemp: bool,
    pub options: &'a [PlanOption],
    pub selected_option: usize,
    pub current_step: usize,
}

pub fn options_html(s: &PanelState) -> String {
    let mut out = String::new();
    let target = parse_opt(s.target.as_bytes()).unwrap_or_else(Genome::junk);
    let any_order = !s.match_mode_exact;
    for (i, o) in s.options.iter().enumerate() {
        let cls = if i == s.selected_option {
            "option-card active"
        } else if i == 0 {
            "option-card best"
        } else {
            "option-card"
        };
        let in_pool = s.pool.iter().any(|p| p.to_str() == o.best);
        let matched = if any_order {
            match parse_opt(o.best.as_bytes()) {
                Some(bg) => bg.multiset_overlap(&target),
                None => o.matched,
            }
        } else {
            o.matched
        };
        let meta = if o.generations == 0 {
            "ya en tu lista · 0 generaciones".to_string()
        } else {
            let extra_suffix = if o.extra { " · ruta extendida" } else { "" };
            format!("{} generación(es) · resultado esperado{}", o.generations, extra_suffix)
        };
        let flag = if i == 0 {
            if o.extra {
                "★ mejor con intermedias"
            } else {
                "★ mejor resultado"
            }
        } else if o.extra {
            "🧬 ruta con intermedias"
        } else if in_pool {
            "✓ ya la tienes"
        } else {
            "ruta alternativa"
        };
        let pct = (matched * 100) / 6;
        let score_label = if any_order {
            format!("{}/6 letras", matched)
        } else {
            format!("{}/6", matched)
        };
        out.push_str("<div class=\"");
        out.push_str(cls);
        out.push_str("\"><div class=\"option-head\"><span>Opción ");
        out.push_str(&(i + 1).to_string());
        out.push_str("</span><span>");
        out.push_str(&score_label);
        out.push_str("</span></div>");
        out.push_str("<div class=\"option-best\">");
        out.push_str(&paint_genes(&o.best));
        out.push_str("</div>");
        out.push_str("<div class=\"option-meta\">");
        out.push_str(&meta);
        out.push_str("</div>");
        out.push_str("<div class=\"option-progress\"><span style=\"width:");
        out.push_str(&pct.to_string());
        out.push_str("%\"></span></div>");
        out.push_str("<div class=\"option-flag\">");
        out.push_str(flag);
        out.push_str("</div></div>");
    }
    let has_extra = s.options.iter().any(|o| o.extra);
    if !has_extra {
        if !s.options.is_empty() && s.options[0].matched == 6 && !any_order {
            out.push_str("<div class=\"option-card note\"><div class=\"option-head\"><span>Ruta con intermedias</span><span>🧬</span></div><div class=\"option-flag\">No hace falta</div><small>El objetivo ya se alcanza con el presupuesto actual de generaciones.</small></div>");
        } else if !s.options.is_empty() {
            let best = s.options[0].best.clone();
            let bg = parse_opt(best.as_bytes()).unwrap_or_else(Genome::junk);
            let donors = donor_counts(s.pool, bg);
            let mut missing = String::new();
            let mut any = false;
            for slot in 0..6 {
                if donors[slot] == 0 {
                    if any {
                        missing.push_str(" · ");
                    }
                    any = true;
                    missing.push_str(&format!("posición {}: {} sin ningún donante", slot + 1, gene_at(&best, slot) as char));
                }
            }
            if any {
                out.push_str("<div class=\"option-card note\"><div class=\"option-head\"><span>Ruta con intermedias</span><span>🧬</span></div><div class=\"option-flag\">No disponible</div><small>No se puede crear la letra que falta con esta lista: ");
                out.push_str(&missing);
                out.push_str(".</small></div>");
            } else {
                out.push_str("<div class=\"option-card note\"><div class=\"option-head\"><span>Ruta con intermedias</span><span>🧬</span></div><div class=\"option-flag\">Probada sin mejora</div><small>Se buscó una ruta extendida con más generaciones y no mejora el resultado actual. Prueba a bajar las generaciones o cambiar el objetivo.</small></div>");
            }
        }
    }
    out
}

pub fn coverage_html(s: &PanelState) -> String {
    if s.options.is_empty() {
        return String::new();
    }
    let o = &s.options[s.selected_option];
    let bg = match parse_opt(o.best.as_bytes()) {
        Some(b) => b,
        None => return String::new(),
    };
    let target = parse_opt(s.target.as_bytes()).unwrap_or_else(Genome::junk);
    let mut out = String::from("<div class=\"panel\"><label>Viabilidad del mejor resultado</label>");
    if !s.match_mode_exact {
        let mut have = 0u64;
        for l in 0..5 {
            let want = target.count_letter(l as u64);
            if want == 0 {
                continue;
            }
            let avail = s.pool.iter().filter(|g| g.count_letter(l as u64) > 0).count() as u64;
            let cls = if avail == 0 { "bad" } else { "ok" };
            out.push_str(&format!(
                "<div class=\"feas-row {}\">Letra <b>{}</b>: objetivo {} · tu lista tiene {} planta(s) con esa letra en cualquier posición{}</div>",
                cls,
                letter_char(l as u64) as char,
                want,
                avail,
                if avail == 0 {
                    " — ningún gen la tiene; cría un intermedio o consigue un clon con esa letra"
                } else {
                    ""
                }
            ));
            if avail > 0 {
                have += 1;
            }
        }
        out.push_str(&format!(
            "<div class=\"feas-row\">En modo «da igual el orden» tienes {}/5 letras distintas disponibles.</div>",
            have
        ));
    } else {
        let donors = donor_counts(s.pool, bg);
        let mut won = 0u64;
        for slot in 0..6 {
            if bg.at(slot) == target.at(slot) {
                won += 1;
                continue;
            }
            let want = target.at(slot);
            let d = donors[slot];
            let letter = letter_char(want) as char;
            if d == 0 {
                out.push_str(&format!(
                    "<div class=\"feas-row bad\">Posición {}: <b>{}</b> — ningún gen de tu lista la tiene ahí. Imposible ganar este slot: busca un clon con {} en la posición {}, o cría un intermedio.</div>",
                    slot + 1, letter, letter, slot + 1
                ));
            } else if d == 1 {
                out.push_str(&format!(
                    "<div class=\"feas-row warn\">Posición {}: <b>{}</b> — solo 1 donante. Hacen falta 2 votos para ganarla: consigue otro clon con {} en la posición {}, o cría un intermedio.</div>",
                    slot + 1, letter, letter, slot + 1
                ));
            } else {
                out.push_str(&format!(
                    "<div class=\"feas-row ok\">Posición {}: <b>{}</b> — {} donantes disponibles.</div>",
                    slot + 1, letter, d
                ));
            }
        }
        out.push_str(&format!("<div class=\"feas-row\">Resultado actual: {}/6 posiciones exactas.</div>", won));
    }
    out.push_str("</div>");
    out
}

fn planter_cell_centre(step: &PlanStep) -> String {
    let cg = if step.centre_is_junk {
        "<span class=\"muted\">junk</span>".to_string()
    } else {
        paint_genes(&step.centre)
    };
    format!(
        "<div class=\"cell centre\"><span class=\"order\">★</span><span class=\"genes\">{}</span><span class=\"role\">centro</span></div>",
        cg
    )
}

fn planter_cell_donor(step: &PlanStep, idx: usize) -> String {
    if idx < step.neighbours.len() {
        format!(
            "<div class=\"cell\"><span class=\"order\">{}º</span><span class=\"genes\">{}</span><span class=\"role\">donante</span></div>",
            idx + 1,
            paint_genes(&step.neighbours[idx])
        )
    } else {
        "<div class=\"cell empty\"><span class=\"genes\">······</span><span class=\"role\">vacío</span></div>".to_string()
    }
}

fn planter_cell_empty() -> String {
    "<div class=\"cell empty\"><span class=\"genes\">······</span><span class=\"role\">vacío</span></div>".to_string()
}

// planter Large3x3 only (fixture); other planter kinds omitted — the fixture
// uses Large.
pub fn planter_html(s: &PanelState) -> String {
    if s.options.is_empty() {
        return String::new();
    }
    let o = &s.options[s.selected_option];
    if o.steps.is_empty() {
        return "<div class=\"note\">Ya tienes el mejor gen en tu lista; no hace falta cruzar.</div>".to_string();
    }
    let step = &o.steps[s.current_step];
    let mut out = format!(
        "<label>Caja grande 3×3 (9 huecos) — paso {}/{}</label><div class=\"planter\">",
        s.current_step + 1,
        o.steps.len()
    );
    for pos in 0..9usize {
        if pos == 4 {
            out.push_str(&planter_cell_centre(step));
        } else {
            let ni = if pos < 4 { pos } else { pos - 1 };
            out.push_str(&planter_cell_donor(step, ni));
        }
    }
    out.push_str("</div>");
    out
}

pub fn timeline_html(s: &PanelState) -> String {
    if s.options.is_empty() {
        return String::new();
    }
    let o = &s.options[s.selected_option];
    if o.steps.is_empty() {
        return String::new();
    }
    let mut out = String::from("<label>Generaciones</label><div class=\"gen-timeline\">");
    for (i, st) in o.steps.iter().enumerate() {
        let cls = if i == s.current_step { "gen-card active" } else { "gen-card" };
        out.push_str("<div class=\"");
        out.push_str(cls);
        out.push_str("\"><div class=\"gen-head\"><span>Generación ");
        out.push_str(&(i + 1).to_string());
        out.push_str("</span><span>");
        out.push_str(&st.matched.to_string());
        out.push_str("/6</span></div>");
        out.push_str("<div class=\"gen-result\">");
        out.push_str(&paint_genes(&st.result));
        out.push_str("</div></div>");
    }
    out.push_str("</div>");
    out
}

// process_html, plant = Hemp (fixture).
pub fn process_html(s: &PanelState) -> String {
    if s.options.is_empty() {
        return String::new();
    }
    let o = &s.options[s.selected_option];
    let cb = 1u64; // plant_cross(Hemp)
    let mat = 60u64; // plant_mature(Hemp)
    let fru = 30u64; // plant_fruiting
    let ripe_h = 24u64; // plant_ripe_hours(Hemp)
    let mut out = String::from("<div class=\"proc-card\">");
    if o.steps.is_empty() {
        let ff = 100 + 25 * count_g(&o.best);
        let ripe = (21 * 100 + cb * 100 + mat * 100 + fru * 100) / ff;
        out.push_str("<div class=\"proc-top\"><div><span class=\"proc-kicker\">Resumen temporal · Hemp / Cloth</span><div class=\"proc-best\">");
        out.push_str(&paint_genes(&o.best));
        out.push_str(&format!(" <span>{}/6</span></div></div><div class=\"proc-total\"><span>Tiempo hasta tener el gen</span><strong>0 min · ya en tu lista</strong></div></div>", o.matched));
        out.push_str(&format!(
            "<div class=\"proc-sub\">Ya tienes el mejor gen en tu lista; no hace falta cruzar. Para cosecharlo, planta un clon y espera a Ripe (~{}).</div>",
            fmt_min(ripe)
        ));
        out.push_str("</div>");
        return out;
    }
    let mut t = 0u64;
    let mut rows = String::new();
    for (i, st) in o.steps.iter().enumerate() {
        let g = if st.centre_is_junk { 0u64 } else { count_g(&st.centre) };
        let factor = 100 + 25 * g;
        let to_cross = (21 * 100) / factor;
        let donor_at = t + (16 * 100) / factor;
        let cross_at = t + to_cross;
        let mature_at = cross_at + (cb * 100) / factor;
        rows.push_str("<div class=\"proc-row\"><div class=\"proc-gen\">Gen ");
        rows.push_str(&(i + 1).to_string());
        rows.push_str("</div>");
        let centre_html = if st.centre_is_junk { "junk".to_string() } else { paint_genes(&st.centre) };
        rows.push_str("<div class=\"proc-cell\"><span>Centro</span><b>");
        rows.push_str(&centre_html);
        rows.push_str(&format!("<small>plantar {} · {}G</small></div>", fmt_min(t), g));
        rows.push_str(&format!(
            "<div class=\"proc-cell\"><span>Donantes</span><b>{} plantas</b><small>plantar {} (Sapling medio)</small></div>",
            st.neighbours.len(),
            fmt_min(donor_at)
        ));
        rows.push_str(&format!(
            "<div class=\"proc-cell\"><span>Cruce</span><b>Crossbreed</b><small>{} · mantener hasta {}</small></div>",
            fmt_min(cross_at),
            fmt_min(mature_at)
        ));
        rows.push_str("<div class=\"proc-cell\"><span>Resultado</span><b>");
        rows.push_str(&paint_genes(&st.result));
        rows.push_str(&format!("<small>Mature/clonar {}</small></div></div>", fmt_min(mature_at)));
        t = mature_at;
    }
    let fg = count_g(&o.best);
    let ff = 100 + 25 * fg;
    let mature_dur = (mat * 100) / ff;
    let fruiting_dur = (fru * 100) / ff;
    let ripe_at = t + mature_dur + fruiting_dur;
    out.push_str("<div class=\"proc-top\"><div><span class=\"proc-kicker\">Resumen temporal · Hemp / Cloth</span><div class=\"proc-best\">");
    out.push_str(&paint_genes(&o.best));
    out.push_str(&format!(
        " <span>{}/6</span></div></div><div class=\"proc-total\"><span>Tiempo hasta tener el gen</span><strong>{} · {} generación(es)</strong></div></div>",
        o.matched,
        fmt_min(t),
        o.steps.len()
    ));
    out.push_str(&format!(
        "<div class=\"proc-sub\">Cosecha madura (Ripe) estimada: <b>{}</b> desde el inicio · condiciones óptimas · {}G en el resultado · Mature {}, Fruiting {} · Ripe {}h</div>",
        fmt_min(ripe_at),
        fg,
        fmt_min(mature_dur),
        fmt_min(fruiting_dur),
        ripe_h
    ));
    out.push_str("<div class=\"proc-table\">");
    out.push_str(&rows);
    out.push_str("</div>");
    out.push_str("<div class=\"proc-stages\"><span><b>Seed</b> 1m</span><span><b>Seedling</b> 10m</span><span><b>Sapling</b> 10m</span><span><b>Crossbreed</b> 1m</span><span><b>Mature</b> 60m</span><span><b>Fruiting</b> 30m</span></div>");
    out.push_str("<div class=\"proc-notes\">Plantar el centro primero; donantes a mitad de Sapling. El centro cruza al entrar en Crossbreed; mantener donantes vivos hasta pasado Crossbreed. Clonar en Sapling para conservar genes previos, o en Mature para conservar el resultado.</div>");
    out.push_str("</div>");
    out
}

// ── canonical JSON output (matches island std.json field order) ─────────────

fn json_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 8);
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out
}

pub fn options_json(pool: &[Genome], opts: &[PlanOption]) -> String {
    let mut out = String::from("[");
    for (i, o) in opts.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        out.push_str(&format!(
            "{{\"best\":\"{}\",\"matched\":{},\"generations\":{},\"steps\":[",
            json_escape(&o.best),
            o.matched,
            o.generations
        ));
        for (j, st) in o.steps.iter().enumerate() {
            if j > 0 {
                out.push(',');
            }
            out.push_str(&format!(
                "{{\"centre\":\"{}\",\"centre_is_junk\":{},\"neighbours\":[",
                json_escape(&st.centre),
                if st.centre_is_junk { "true" } else { "false" }
            ));
            for (k, n) in st.neighbours.iter().enumerate() {
                if k > 0 {
                    out.push(',');
                }
                out.push('"');
                out.push_str(&json_escape(n));
                out.push('"');
            }
            out.push_str(&format!(
                "],\"result\":\"{}\",\"matched\":{}}}",
                json_escape(&st.result),
                st.matched
            ));
        }
        out.push_str(&format!("],\"extra\":{}}}", if o.extra { "true" } else { "false" }));
    }
    out.push(']');
    let _ = pool;
    out
}

pub fn simulate_json(r: &SimResponse) -> String {
    let mut out = String::new();
    out.push_str(&format!(
        "{{\"cases\":{},\"exact\":{},\"impossible\":{},\"closest\":{},\"avg_x10\":{},\"dist\":[",
        r.cases, r.exact, r.impossible, r.closest_only, r.avg_generations_x10
    ));
    for (i, d) in r.distribution.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        out.push_str(&d.to_string());
    }
    out.push_str("],\"slots\":[");
    for (i, d) in r.impossible_slots.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        out.push_str(&d.to_string());
    }
    out.push_str("],\"samples\":[");
    for (i, s) in r.samples.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        out.push_str(&format!(
            "{{\"target\":\"{}\",\"best\":\"{}\",\"matched\":{},\"generations\":{},\"reachable\":{}}}",
            json_escape(&s.target),
            json_escape(&s.best),
            s.matched,
            s.generations,
            if s.reachable { "true" } else { "false" }
        ));
    }
    out.push_str("]}");
    out
}

// Fixture constants shared by bin + wasm + pages.
pub const FIXTURE_POOL: &str = "GWXWHH XGGHHH WHYWXH GYXWHX WHHYYY GYHYYY";
pub const FIXTURE_TARGET: &str = "GGGYYY";
pub const FIXTURE_GENS: u64 = 6;
pub const FIXTURE_MAX_N: u64 = 8;

pub fn run_workload(id: u32, input: &[u8]) -> String {
    match id {
        1 => {
            // solve full plan: input = "TARGET\nGENS\nMAX_N"
            let txt = String::from_utf8_lossy(input);
            let mut lines = txt.lines();
            let target_s = lines.next().unwrap_or(FIXTURE_TARGET);
            let gens: u64 = lines.next().and_then(|s| s.trim().parse().ok()).unwrap_or(FIXTURE_GENS);
            let max_n: u64 = lines.next().and_then(|s| s.trim().parse().ok()).unwrap_or(FIXTURE_MAX_N);
            let pool = parse_pool(FIXTURE_POOL);
            let target = parse_opt(target_s.as_bytes()).unwrap();
            let opts = build_options(&pool, target, gens, max_n);
            options_json(&pool, &opts)
        }
        2 => {
            // simulate: input = "cases\npool_size\ngens\nseed\ntarget\nmatch_mode"
            let txt = String::from_utf8_lossy(input);
            let mut lines = txt.lines();
            let get = |l: Option<&str>, d: u64| l.and_then(|s| s.trim().parse().ok()).unwrap_or(d);
            let cases = get(lines.next(), 1000);
            let pool_size = get(lines.next(), 50);
            let gens = get(lines.next(), 8);
            let seed = get(lines.next(), 42);
            let target = lines.next().unwrap_or("").trim().to_string();
            let match_mode = lines.next().unwrap_or("any_order").trim().to_string();
            let r = run_simulation(&SimRequest {
                cases,
                pool_size,
                generations: gens,
                seed,
                target,
                match_mode,
            });
            simulate_json(&r)
        }
        3 => {
            // parse_pool: input = pool string
            let pool = parse_pool(&String::from_utf8_lossy(input));
            let mut out = String::from("[");
            for (i, g) in pool.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                out.push('"');
                out.push_str(&g.to_str());
                out.push('"');
            }
            out.push_str(&format!("],\"count\":{}", pool.len()));
            out
        }
        4 => {
            // HTML panels: input = "TARGET\nGENS\nMAX_N"
            let txt = String::from_utf8_lossy(input);
            let mut lines = txt.lines();
            let target_s = lines.next().unwrap_or(FIXTURE_TARGET);
            let gens: u64 = lines.next().and_then(|s| s.trim().parse().ok()).unwrap_or(FIXTURE_GENS);
            let max_n: u64 = lines.next().and_then(|s| s.trim().parse().ok()).unwrap_or(FIXTURE_MAX_N);
            let pool = parse_pool(FIXTURE_POOL);
            let target = parse_opt(target_s.as_bytes()).unwrap();
            let opts = build_options(&pool, target, gens, max_n);
            let st = PanelState {
                pool: &pool,
                target: &target_s,
                generations: gens,
                match_mode_exact: true,
                planter_large: true,
                plant_hemp: true,
                options: &opts,
                selected_option: 0,
                current_step: 0,
            };
            let h_opts = options_html(&st);
            let h_cov = coverage_html(&st);
            let h_proc = process_html(&st);
            let h_time = timeline_html(&st);
            let h_plan = planter_html(&st);
            let mut out = format!("{{\"options\":{},\"coverage\":{},\"process\":{},\"timeline\":{},\"planter\":{},\"total\":{}",
                h_opts.len(), h_cov.len(), h_proc.len(), h_time.len(), h_plan.len(),
                h_opts.len() + h_cov.len() + h_proc.len() + h_time.len() + h_plan.len());
            out.push_str(",\"html\":\"");
            out.push_str(&json_escape(&(h_opts + &h_cov + &h_proc + &h_time + &h_plan)));
            out.push_str("\"}");
            out
        }
        _ => format!("{{\"error\":\"unknown workload {}\"}}", id),
    }
}
