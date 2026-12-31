// Native --release harness: runs the four fixture workloads N times with
// std::time::Instant and prints JSON. This is the raw-compute ceiling
// (variant c) and also feeds the correctness comparison.
//
// Usage: rgbench-bin [--runs N] [--workload all|1|2|3|4]

use std::time::Instant;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let mut runs = 20usize;
    let mut only: u32 = 0;
    let mut i = 0;
    while i < args.len() {
        if args[i] == "--runs" {
            runs = args[i + 1].parse().unwrap();
            i += 2;
        } else if args[i] == "--workload" {
            if args[i + 1] == "all" {
                only = 0;
            } else {
                only = args[i + 1].parse().unwrap();
            }
            i += 2;
        } else {
            i += 1;
        }
    }

    let fixture_input = format!("{}\n{}\n{}", rgbench::FIXTURE_TARGET, rgbench::FIXTURE_GENS, rgbench::FIXTURE_MAX_N);
    let sim_input = "1000\n50\n8\n42\n\nany_order";

    // Correctness payload (first run of each workload, uncounted).
    let mut out = String::from("{");
    let mut first = true;
    let mut push = |out: &mut String, s: String| {
        if !first {
            out.push(',');
        }
        first = false;
        out.push_str(&s);
    };

    // workload 1: solve full plan
    let r1 = rgbench::run_workload(1, fixture_input.as_bytes());
    push(&mut out, format!("\"solve\":{}", r1));
    // workload 2: simulate 1000
    let r2 = rgbench::run_workload(2, sim_input.as_bytes());
    push(&mut out, format!("\"simulate\":{}", r2));
    // workload 3: parse_pool
    let r3 = rgbench::run_workload(3, rgbench::FIXTURE_POOL.as_bytes());
    push(&mut out, format!("\"parse\":{}", r3));
    // workload 4: HTML panels (lengths only for the summary; html kept out)
    let r4 = rgbench::run_workload(4, fixture_input.as_bytes());
    push(&mut out, format!("\"html\":{}", r4));

    // Timed runs.
    let mut timings = String::from("{");
    let mut tf = true;
    let mut bench = |name: &str, id: u32, input: &[u8]| {
        if only != 0 && only != id {
            return;
        }
        // warmup
        let _ = rgbench::run_workload(id, input);
        let mut xs = Vec::with_capacity(runs);
        for _ in 0..runs {
            let t0 = Instant::now();
            let _ = rgbench::run_workload(id, input);
            xs.push(t0.elapsed().as_secs_f64() * 1000.0);
        }
        xs.sort_by(|a, b| a.partial_cmp(b).unwrap());
        let mean: f64 = xs.iter().sum::<f64>() / xs.len() as f64;
        let median = xs[xs.len() / 2];
        if !tf {
            timings.push(',');
        }
        tf = false;
        timings.push_str(&format!(
            "\"{}\":{{\"mean\":{:.3},\"median\":{:.3},\"min\":{:.3},\"max\":{:.3},\"n\":{}}}",
            name,
            mean,
            median,
            xs[0],
            xs[xs.len() - 1],
            runs
        ));
    };
    bench("solve_full_plan", 1, fixture_input.as_bytes());
    bench("simulate_1000", 2, sim_input.as_bytes());
    bench("parse_pool", 3, rgbench::FIXTURE_POOL.as_bytes());
    bench("html_panels", 4, fixture_input.as_bytes());
    timings.push('}');

    out.push_str(&format!(",\"timings_ms\":{}", timings));
    out.push('}');
    println!("{}", out);
}
