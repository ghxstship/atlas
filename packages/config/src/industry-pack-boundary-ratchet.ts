/**
 * The ratchet of gate B1 (release 6.0 plan section 4.2): packages/schemas/industry-pack-boundary/
 * baseline.json holds the violation count of each rule. A change may lower a count and never raise
 * it. Lowered counts are written back with `--update`, which never raises a count; only G1 may
 * regenerate the baseline upward, and that regeneration is reviewed.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Path of packages/schemas/industry-pack-boundary/baseline.json. */
export const BASELINE_PATH = fileURLToPath(
  new URL("../../schemas/industry-pack-boundary/baseline.json", import.meta.url),
);

export interface Baseline {
  readonly version: 1;
  readonly gate: "B1";
  /** What the file is, in one line, for a reader who opens it. */
  readonly about: string;
  /** The day the counts were last written. */
  readonly updated: string;
  readonly total: number;
  readonly rules: Readonly<Record<string, number>>;
}

export interface RuleChange {
  readonly rule: string;
  readonly baseline: number;
  readonly current: number;
}

export interface Comparison {
  /** Rules whose count rose above the baseline: the gate fails. */
  readonly risen: readonly RuleChange[];
  /** Rules whose count fell: the baseline can be lowered with `--update`. */
  readonly lowered: readonly RuleChange[];
  readonly baselineTotal: number;
  readonly currentTotal: number;
}

export const BASELINE_ABOUT =
  "Gate B1 ratchet (ADR 0170, plan section 4.2): today's violation count per rule. A change may lower a count and never raise it.";

function isCountRecord(value: unknown): value is Record<string, number> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((v) => Number.isInteger(v) && (v as number) >= 0)
  );
}

/** Parses a baseline document; throws when it is not one. */
export function parseBaseline(text: string): Baseline {
  const data = JSON.parse(text) as Record<string, unknown>;
  if (data["version"] !== 1 || data["gate"] !== "B1") {
    throw new Error("baseline.json: expected version 1 of gate B1.");
  }
  const rules = data["rules"];
  if (!isCountRecord(rules)) {
    throw new Error("baseline.json: rules must map each rule to a whole count.");
  }
  const total = Object.values(rules).reduce((a, b) => a + b, 0);
  if (data["total"] !== total) {
    throw new Error(`baseline.json: total is ${String(data["total"])}, the rules sum to ${total}.`);
  }
  return {
    version: 1,
    gate: "B1",
    about: typeof data["about"] === "string" ? data["about"] : BASELINE_ABOUT,
    updated: typeof data["updated"] === "string" ? data["updated"] : "",
    total,
    rules,
  };
}

export function readBaseline(path: string = BASELINE_PATH): Baseline {
  return parseBaseline(readFileSync(path, "utf8"));
}

/** Compares current counts with the baseline. A rule missing from the baseline counts as zero. */
export function compareCounts(
  baseline: Baseline,
  current: Readonly<Record<string, number>>,
): Comparison {
  const rules = [...new Set([...Object.keys(baseline.rules), ...Object.keys(current)])].sort();
  const risen: RuleChange[] = [];
  const lowered: RuleChange[] = [];
  for (const rule of rules) {
    const before = baseline.rules[rule] ?? 0;
    const now = current[rule] ?? 0;
    if (now > before) risen.push({ rule, baseline: before, current: now });
    if (now < before) lowered.push({ rule, baseline: before, current: now });
  }
  return {
    risen,
    lowered,
    baselineTotal: baseline.total,
    currentTotal: Object.values(current).reduce((a, b) => a + b, 0),
  };
}

/**
 * The baseline after a ratchet step: each rule keeps the lower of its baseline and current count,
 * and rules the registry no longer has are dropped. A rule new to the registry starts at zero, so a
 * new term must be cleared before it lands, or entered by G1.
 */
export function ratchetBaseline(
  baseline: Baseline,
  current: Readonly<Record<string, number>>,
  rules: readonly string[],
  today: string,
): Baseline {
  const next: Record<string, number> = {};
  for (const rule of rules) {
    next[rule] = Math.min(baseline.rules[rule] ?? 0, current[rule] ?? 0);
  }
  return {
    version: 1,
    gate: "B1",
    about: BASELINE_ABOUT,
    updated: today,
    total: Object.values(next).reduce((a, b) => a + b, 0),
    rules: next,
  };
}

/** A baseline written from counts as they are. Only the first write and G1 use it. */
export function freshBaseline(
  current: Readonly<Record<string, number>>,
  rules: readonly string[],
  today: string,
): Baseline {
  const counts: Record<string, number> = Object.fromEntries(rules.map((r) => [r, current[r] ?? 0]));
  return {
    version: 1,
    gate: "B1",
    about: BASELINE_ABOUT,
    updated: today,
    total: Object.values(counts).reduce((a, b) => a + b, 0),
    rules: counts,
  };
}

export function formatBaseline(baseline: Baseline): string {
  return `${JSON.stringify(baseline, null, 2)}\n`;
}

export function writeBaseline(baseline: Baseline, path: string = BASELINE_PATH): void {
  writeFileSync(path, formatBaseline(baseline));
}
