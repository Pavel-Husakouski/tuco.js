// Zero-dependency benchmark harness built on process.hrtime.bigint().
// Each case is a function returning a value; the harness times how many
// invocations fit into a fixed window per batch and reports median/p95/p99.

export type BenchCase = {
  name: string;
  group: string;
  fn: () => unknown;
};

export type BenchOptions = {
  warmupMs: number;
  batchMs: number;
  batches: number;
  gc: boolean;
};

export type BenchResult = {
  name: string;
  group: string;
  opsPerSec: number;
  nsPerOp: number;
  p95: number;
  p99: number;
  min: number;
  max: number;
  batches: number;
  iterations: number;
};

const nowMs = function (): number {
  return performance.now();
};

const percentile = function (sorted: number[], p: number): number {
  const idx = Math.min(sorted.length - 1, Math.floor(p * sorted.length));
  return sorted[idx];
};

export function runCase(c: BenchCase, opts: BenchOptions): BenchResult {
  const fn = c.fn;

  // Warmup: at least 1000 calls or opts.warmupMs, whichever takes longer.
  let sink: unknown = null;
  let warmupCalls = 0;
  const warmupStart = nowMs();
  do {
    sink = fn();
    warmupCalls += 1;
  } while (nowMs() - warmupStart < opts.warmupMs || warmupCalls < 1000);

  const gc =
    opts.gc && typeof (globalThis as any).gc === "function"
      ? ((globalThis as any).gc as () => void)
      : null;
  const samples: number[] = [];
  let totalIterations = 0;

  for (let b = 0; b < opts.batches; b++) {
    if (gc !== null) gc();
    let iters = 0;
    const start = process.hrtime.bigint();
    let elapsed = 0n;
    do {
      sink = fn();
      iters += 1;
      elapsed = process.hrtime.bigint() - start;
    } while (Number(elapsed) / 1e6 < opts.batchMs);
    totalIterations += iters;
    samples.push(iters / (Number(elapsed) / 1e9));
  }

  // Read `sink` once so the benchmarked call cannot be dead-code eliminated.
  if (sink === undefined) {
    throw new Error('benchmark case returned undefined: "' + c.name + '"');
  }
  void sink;

  samples.sort(function (a, b) {
    return a - b;
  });

  const median = samples[Math.floor(samples.length / 2)];

  return {
    name: c.name,
    group: c.group,
    opsPerSec: median,
    nsPerOp: 1e9 / median,
    p95: percentile(samples, 0.95),
    p99: percentile(samples, 0.99),
    min: samples[0],
    max: samples[samples.length - 1],
    batches: opts.batches,
    iterations: totalIterations,
  };
}
