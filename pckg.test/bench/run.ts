// Benchmark CLI. Runs the suite, prints a table, and optionally writes a JSON
// baseline (--save) or compares against one (--compare, failing on regressions
// above --threshold, default 20%).
//
//   tsx pckg.test/bench/run.ts [--save] [--compare] [--threshold N]
//                              [--filter substr] [--warmup-ms N] [--batch-ms N]
//                              [--batches N] [--gc]

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, BenchOptions, BenchResult } from "./harness";
import { cases } from "./suite";

const here = dirname(fileURLToPath(import.meta.url));
const baselinePath = join(here, "results.json");

type Args = {
  save: boolean;
  compare: boolean;
  threshold: number;
  filter: string;
  options: BenchOptions;
};

function parseArgs(argv: string[]): Args {
  const args: Args = {
    save: false,
    compare: false,
    threshold: 20,
    filter: "",
    options: { warmupMs: 250, batchMs: 100, batches: 25, gc: false },
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--save") args.save = true;
    else if (a === "--compare") args.compare = true;
    else if (a === "--threshold") args.threshold = Number(argv[++i]);
    else if (a === "--warmup-ms") args.options.warmupMs = Number(argv[++i]);
    else if (a === "--batch-ms") args.options.batchMs = Number(argv[++i]);
    else if (a === "--batches") args.options.batches = Number(argv[++i]);
    else if (a === "--gc") args.options.gc = true;
    else if (a === "--filter") args.filter = String(argv[++i]);
  }
  return args;
}

function fmt(n: number): string {
  if (n >= 1e9) return (n / 1e9).toFixed(2) + "G";
  if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(2) + "k";
  return n >= 100 ? n.toFixed(0) : n.toFixed(2);
}

const pad = function (s: string, n: number): string {
  return s.length >= n ? s : s + " ".repeat(n - s.length);
};

function run(): void {
  const args = parseArgs(process.argv.slice(2));
  const selected = args.filter
    ? cases.filter(function (c) {
        return c.name.includes(args.filter) || c.group.includes(args.filter);
      })
    : cases;

  console.log("tuco benchmark — " + selected.length + " case(s)");
  if (args.options.gc && typeof (globalThis as any).gc !== "function") {
    console.log("note: --gc needs node --expose-gc to take effect");
  }

  const results: BenchResult[] = [];

  for (const c of selected) {
    let smokeError = "";
    try {
      c.fn();
    } catch (e) {
      smokeError = "  [smoke error: " + String(e) + "]";
    }
    const r = runCase(c, args.options);
    results.push(r);
    console.log(
      pad(r.group, 12) +
        "  " +
        pad(r.name, 36) +
        "  " +
        pad(fmt(r.opsPerSec), 12) +
        " ops/s" +
        smokeError,
    );
  }

  console.log("");

  if (args.compare) compare(results, args.threshold);
  if (args.save) save(results, args.threshold);
}

function save(results: BenchResult[], threshold: number): void {
  const map: Record<string, unknown> = {};
  for (const r of results) {
    map[r.name] = {
      opsPerSec: r.opsPerSec,
      nsPerOp: r.nsPerOp,
      p95: r.p95,
      p99: r.p99,
    };
  }
  const payload = {
    date: new Date().toISOString(),
    node: process.version,
    threshold,
    results: map,
  };
  writeFileSync(baselinePath, JSON.stringify(payload, null, 2) + "\n");
  console.log("baseline written to " + baselinePath);
}

function compare(results: BenchResult[], threshold: number): void {
  const base = JSON.parse(readFileSync(baselinePath, "utf8"));
  const baseResults = base.results as Record<string, { opsPerSec: number }>;
  let regressions = 0;

  console.log(
    pad("case", 50) + pad("baseline", 14) + pad("current", 14) + "delta",
  );

  for (const r of results) {
    const b = baseResults[r.name];
    if (b === undefined) {
      console.log(pad(r.name, 50) + "new case (no baseline)");
      continue;
    }
    const delta = ((r.opsPerSec - b.opsPerSec) / b.opsPerSec) * 100;
    const flag = delta < -threshold ? "  REGRESSION" : "";
    if (delta < -threshold) regressions += 1;
    console.log(
      pad(r.name, 50) +
        pad(fmt(b.opsPerSec), 14) +
        pad(fmt(r.opsPerSec), 14) +
        (delta >= 0 ? "+" : "") +
        delta.toFixed(1) +
        "%" +
        flag,
    );
  }

  if (regressions > 0) {
    console.error(
      regressions + " case(s) regressed more than " + threshold + "%",
    );
    process.exitCode = 1;
  } else {
    console.log("no regression above " + threshold + "%");
  }
}

run();
