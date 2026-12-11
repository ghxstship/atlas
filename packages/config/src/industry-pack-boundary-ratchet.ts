/**
 * The ratchet of gate B1 (release 6.0 plan section 4.2): packages/schemas/industry-pack-boundary/
 * baseline.json holds the violation count of each rule. A change may lower a count and never raise
 * it. Lowered counts are written back with `--update`, which never raises a count; only G1 may
 * regenerate the baseline upward, and that regeneration is reviewed.
 *
 * Each regeneration (`--init --reason "..."`) is recorded in the baseline with `review: "pending"`.
 * The CLI compares the baseline with the copy on `main` (or `--base <ref>`): a count above that copy
 * fails the gate unless the branch records a new regeneration whose review names a reviewer that the
 * base copy lists under `reviewers`. The list is read from the base branch, never from the branch's
 * own copy, so a branch cannot add itself as a reviewer. A review reads `<reviewer>` or
 * `<reviewer>, <date>`; the part before the first comma must equal a listed reviewer.
 *
 * What this does not do: the review text is read from the branch, so whoever raises a count can also
 * type a listed reviewer's name. The record stops a raise by accident and makes every raise a visible
 * line of the diff; it is an attestation for the person who reviews the pull request, not a control
 * the gate enforces. The CLI prints every accepted raise as a notice for that reviewer.
 *
 * `total` is derived: the gate reads it as the sum of the rules and never fails on the stored value.
 * Two branches that each ran `--update` on different rules and lowered the total by the same amount on
 * the same day merge without a conflict and leave the stored total stale; the gate then prints a
 * warning (`staleTotalWarning`), and the next `--update` writes the sum. Main does not turn red.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Path of packages/schemas/industry-pack-boundary/baseline.json. */
export const BASELINE_PATH = fileURLToPath(
  new URL("../../schemas/industry-pack-boundary/baseline.json", import.meta.url),
);

/** One upward regeneration of the baseline, recorded so that review can find it. */
export interface Regeneration {
  /** The day the counts were written. */
  readonly date: string;
  /** The total the regeneration wrote. */
  readonly total: number;
  /** Why the counts were rewritten. */
  readonly reason: string;
  /** "pending", or who reviewed the regeneration and when: `<reviewer>, <date>`. */
  readonly review: string;
}

export const REVIEW_PENDING = "pending";

export interface Baseline {
  readonly version: 1;
  readonly gate: "B1";
  /** What the file is, in one line, for a reader who opens it. */
  readonly about: string;
  /**
   * Who may review an upward regeneration. Only the base branch's copy counts: a raise is accepted
   * when an added regeneration's review names one of the reviewers that the base copy lists.
   */
  readonly reviewers: readonly string[];
  /** The day the counts were last written. */
  readonly updated: string;
  readonly total: number;
  readonly rules: Readonly<Record<string, number>>;
  /** Every upward regeneration, oldest first. */
  readonly regenerations: readonly Regeneration[];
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
  // The total is derived from the rules; a stale stored total is only a warning (staleTotalWarning).
  const total = Object.values(rules).reduce((a, b) => a + b, 0);
  return {
    version: 1,
    gate: "B1",
    about: typeof data["about"] === "string" ? data["about"] : BASELINE_ABOUT,
    reviewers: parseReviewers(data["reviewers"]),
    updated: typeof data["updated"] === "string" ? data["updated"] : "",
    total,
    rules,
    regenerations: parseRegenerations(data["regenerations"]),
  };
}

function parseReviewers(value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every((v) => typeof v === "string" && v.trim() !== "")) {
    throw new Error("baseline.json: reviewers must be a list of names.");
  }
  return value.map((v: string) => v.trim());
}

function parseRegenerations(value: unknown): Regeneration[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error("baseline.json: regenerations must be a list.");
  return value.map((item: unknown, i) => {
    const r = item as Record<string, unknown>;
    const ok =
      typeof r === "object" &&
      r !== null &&
      typeof r["date"] === "string" &&
      Number.isInteger(r["total"]) &&
      typeof r["reason"] === "string" &&
      r["reason"] !== "" &&
      typeof r["review"] === "string" &&
      r["review"] !== "";
    if (!ok) {
      throw new Error(
        `baseline.json: regeneration ${i + 1} needs a date, total, reason and review.`,
      );
    }
    return {
      date: r["date"] as string,
      total: r["total"] as number,
      reason: r["reason"] as string,
      review: r["review"] as string,
    };
  });
}

/**
 * A warning when the stored `total` differs from the sum of the rules, or null. Two merged `--update`
 * runs can leave it stale; the gate reads the sum, so this never fails it. `--update` rewrites it.
 */
export function staleTotalWarning(text: string): string | null {
  const data = JSON.parse(text) as Record<string, unknown>;
  const rules = data["rules"];
  if (!isCountRecord(rules)) return null;
  const total = Object.values(rules).reduce((a, b) => a + b, 0);
  if (data["total"] === total) return null;
  return `baseline.json: the stored total is ${String(data["total"])}, the rules sum to ${total}; the gate reads ${total}. Run --update (or set total to ${total}) to rewrite it.`;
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
    reviewers: baseline.reviewers,
    updated: today,
    total: Object.values(next).reduce((a, b) => a + b, 0),
    rules: next,
    regenerations: baseline.regenerations,
  };
}

/**
 * A baseline written from counts as they are. Only the first write and G1 use it; it keeps the
 * regenerations recorded before and adds this one, with its review pending.
 */
export function freshBaseline(
  current: Readonly<Record<string, number>>,
  rules: readonly string[],
  today: string,
  reason: string,
  previous: readonly Regeneration[] = [],
  reviewers: readonly string[] = [],
): Baseline {
  if (reason.trim() === "") throw new Error("A regeneration needs a reason.");
  const counts: Record<string, number> = Object.fromEntries(rules.map((r) => [r, current[r] ?? 0]));
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return {
    version: 1,
    gate: "B1",
    about: BASELINE_ABOUT,
    reviewers,
    updated: today,
    total,
    rules: counts,
    regenerations: [
      ...previous,
      { date: today, total, reason: reason.trim(), review: REVIEW_PENDING },
    ],
  };
}

export interface BaseComparison {
  /** Rules whose count in the branch's baseline is above the base copy. */
  readonly raised: readonly RuleChange[];
  /**
   * Rules the base copy counts that the branch drops: missing from the branch's baseline, or from
   * the term registry it scans with. Dropping a rule stops the gate counting it, so it needs the
   * same reviewed regeneration as a raise.
   */
  readonly removed: readonly string[];
  /** The regenerations the branch records that the base copy does not. */
  readonly added: readonly Regeneration[];
  /** The added regenerations whose review names a reviewer of the base copy. */
  readonly reviewed: readonly Regeneration[];
  /**
   * True when nothing was raised or removed, or a new regeneration names a reviewer of the base copy.
   */
  readonly accepted: boolean;
}

/**
 * The reviewer a review names: the text before the first comma, when it is one of `reviewers`;
 * null for "pending" and for any name the list does not hold.
 */
export function reviewerOf(review: string, reviewers: readonly string[]): string | null {
  const name = (review.split(",")[0] ?? "").trim();
  if (name === "" || name === REVIEW_PENDING) return null;
  return reviewers.includes(name) ? name : null;
}

/**
 * Compares a branch's baseline with the copy on the base branch. Raising a count is G1's reviewed
 * regeneration: it is accepted only when the branch records a new regeneration whose review names a
 * reviewer listed in the BASE copy's `reviewers`. The branch's own `reviewers` are ignored, so the
 * branch cannot add a reviewer. The review itself is the branch's own text (see the module header):
 * the person who reviews the pull request confirms it. Removing a rule the base copy counts (from the
 * baseline, or from `registryRules`, the rules the term registry scans for today) is treated the
 * same as a raise: deleting a term and its baseline entry would otherwise retire it unreviewed.
 */
export function compareWithBase(
  base: Baseline,
  head: Baseline,
  registryRules?: readonly string[],
): BaseComparison {
  const raised: RuleChange[] = [];
  for (const [rule, count] of Object.entries(head.rules)) {
    const before = base.rules[rule] ?? 0;
    if (count > before) raised.push({ rule, baseline: before, current: count });
  }
  const registry = registryRules === undefined ? null : new Set(registryRules);
  const removed = Object.keys(base.rules)
    .filter((rule) => head.rules[rule] === undefined || (registry !== null && !registry.has(rule)))
    .sort();
  const known = new Set(base.regenerations.map((r) => `${r.date}|${r.total}|${r.reason}`));
  const added = head.regenerations.filter((r) => !known.has(`${r.date}|${r.total}|${r.reason}`));
  const reviewed = added.filter((r) => reviewerOf(r.review, base.reviewers) !== null);
  return {
    raised,
    removed,
    added,
    reviewed,
    accepted: (raised.length === 0 && removed.length === 0) || reviewed.length > 0,
  };
}

export function formatBaseline(baseline: Baseline): string {
  return `${JSON.stringify(baseline, null, 2)}\n`;
}

export function writeBaseline(baseline: Baseline, path: string = BASELINE_PATH): void {
  writeFileSync(path, formatBaseline(baseline));
}
