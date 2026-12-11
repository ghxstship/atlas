import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadTermRegistry } from "../../schemas/src/industry-pack-boundary/index.ts";
import { ruleCodes } from "../src/industry-pack-boundary.ts";
import {
  BASELINE_ABOUT,
  REVIEW_PENDING,
  compareCounts,
  compareWithBase,
  formatBaseline,
  freshBaseline,
  parseBaseline,
  ratchetBaseline,
  readBaseline,
  reviewerOf,
  staleTotalWarning,
  writeBaseline,
  type Baseline,
} from "../src/industry-pack-boundary-ratchet.ts";

const baseline = (rules: Record<string, number>): Baseline => ({
  version: 1,
  gate: "B1",
  about: BASELINE_ABOUT,
  reviewers: [],
  updated: "2026-12-04",
  total: Object.values(rules).reduce((a, b) => a + b, 0),
  rules,
  regenerations: [],
});

describe("the B1 ratchet", () => {
  it("passes when no count rises and reports the counts that fell", () => {
    const c = compareCounts(baseline({ venue: 5, crew: 3 }), { venue: 4, crew: 3 });
    expect(c.risen).toEqual([]);
    expect(c.lowered).toEqual([{ rule: "venue", baseline: 5, current: 4 }]);
    expect(c.baselineTotal).toBe(8);
    expect(c.currentTotal).toBe(7);
  });

  it("fails on a rise, also when a lower count elsewhere keeps the total flat", () => {
    const c = compareCounts(baseline({ venue: 5, crew: 3 }), { venue: 4, crew: 4 });
    expect(c.risen).toEqual([{ rule: "crew", baseline: 3, current: 4 }]);
    expect(c.currentTotal).toBe(c.baselineTotal);
  });

  it("treats a rule missing from the baseline as zero", () => {
    const c = compareCounts(baseline({ venue: 1 }), { venue: 1, festival: 2 });
    expect(c.risen).toEqual([{ rule: "festival", baseline: 0, current: 2 }]);
  });

  it("lowers and never raises the baseline on update", () => {
    const next = ratchetBaseline(
      baseline({ venue: 5, crew: 3, retired: 9 }),
      { venue: 2, crew: 7, festival: 4 },
      ["venue", "crew", "festival"],
      "2026-12-05",
    );
    expect(next.rules).toEqual({ venue: 2, crew: 3, festival: 0 });
    expect(next.total).toBe(5);
    expect(next.updated).toBe("2026-12-05");
  });

  it("writes a fresh baseline with every rule and records the regeneration, review pending", () => {
    const fresh = freshBaseline({ venue: 2 }, ["venue", "crew"], "2026-12-04", "new terms");
    expect(fresh.rules).toEqual({ venue: 2, crew: 0 });
    expect(fresh.total).toBe(2);
    expect(fresh.regenerations).toEqual([
      { date: "2026-12-04", total: 2, reason: "new terms", review: REVIEW_PENDING },
    ]);
    expect(parseBaseline(formatBaseline(fresh))).toEqual(fresh);
    expect(() => freshBaseline({}, [], "2026-12-04", " ")).toThrow(/reason/);
    const again = freshBaseline({ venue: 3 }, ["venue"], "2026-12-05", "more", fresh.regenerations);
    expect(again.regenerations.map((r) => r.reason)).toEqual(["new terms", "more"]);
    // An update keeps the record.
    expect(ratchetBaseline(again, { venue: 1 }, ["venue"], "2026-12-06").regenerations).toEqual(
      again.regenerations,
    );
  });

  it("refuses a baseline raised above the base branch without a reviewed regeneration", () => {
    const base: Baseline = { ...baseline({ venue: 5, crew: 3 }), reviewers: ["G1 review"] };
    expect(compareWithBase(base, baseline({ venue: 4, crew: 3 })).accepted).toBe(true);
    const raised = { ...baseline({ venue: 6, crew: 3 }) };
    const c = compareWithBase(base, raised);
    expect(c.accepted).toBe(false);
    expect(c.raised).toEqual([{ rule: "venue", baseline: 5, current: 6 }]);
    const pending = freshBaseline({ venue: 6, crew: 3 }, ["venue", "crew"], "2026-12-05", "why");
    expect(compareWithBase(base, pending).accepted).toBe(false);
    const reviewed: Baseline = {
      ...pending,
      regenerations: pending.regenerations.map((r) => ({ ...r, review: "G1 review, 2026-12-05" })),
    };
    expect(compareWithBase(base, reviewed).accepted).toBe(true);
    // A regeneration already on the base branch does not cover a new raise.
    expect(compareWithBase(reviewed, { ...reviewed, rules: { venue: 7, crew: 3 } }).accepted).toBe(
      false,
    );
  });

  it("refuses a rule the base counts and the branch drops, unless a regeneration is reviewed", () => {
    const base: Baseline = { ...baseline({ venue: 5, rigging: 593 }), reviewers: ["owner"] };
    // The term and its baseline entry both deleted: nothing rises, the rule is gone.
    const dropped = baseline({ venue: 5 });
    const c = compareWithBase(base, dropped, ["venue"]);
    expect(c.raised).toEqual([]);
    expect(c.removed).toEqual(["rigging"]);
    expect(c.accepted).toBe(false);
    // The term deleted from the registry while the baseline still lists it.
    const kept = baseline({ venue: 5, rigging: 593 });
    expect(compareWithBase(base, kept, ["venue"]).removed).toEqual(["rigging"]);
    expect(compareWithBase(base, kept, ["venue", "rigging"]).accepted).toBe(true);
    // A rule at zero is still a rule: dropping it stops the gate counting it.
    const zero: Baseline = { ...baseline({ venue: 5, rigging: 0 }), reviewers: ["owner"] };
    expect(compareWithBase(zero, baseline({ venue: 5 }), ["venue"]).accepted).toBe(false);
    // A reviewed regeneration covers the removal, as it covers a raise.
    const regenerated = freshBaseline({ venue: 5 }, ["venue"], "2026-12-05", "retire rigging");
    const reviewed: Baseline = {
      ...regenerated,
      regenerations: regenerated.regenerations.map((r) => ({ ...r, review: "owner, 2026-12-05" })),
    };
    expect(compareWithBase(base, reviewed, ["venue"]).accepted).toBe(true);
    expect(compareWithBase(base, regenerated, ["venue"]).accepted).toBe(false);
  });

  it("accepts a raise only when the review names a reviewer the base copy lists", () => {
    const base: Baseline = { ...baseline({ venue: 5 }), reviewers: ["owner"] };
    const pending = freshBaseline({ venue: 6 }, ["venue"], "2026-12-05", "new objects");
    const withReview = (review: string): Baseline => ({
      ...pending,
      regenerations: pending.regenerations.map((r) => ({ ...r, review })),
    });
    expect(compareWithBase(base, withReview("owner, 2026-12-05")).accepted).toBe(true);
    expect(compareWithBase(base, withReview("owner")).reviewed).toHaveLength(1);
    // Free text, a name the base does not list and a pending review are all refused.
    expect(compareWithBase(base, withReview("looks fine")).accepted).toBe(false);
    expect(compareWithBase(base, withReview("owner review pending")).accepted).toBe(false);
    expect(compareWithBase(base, withReview("someone, 2026-12-05")).accepted).toBe(false);
    expect(compareWithBase(base, withReview(REVIEW_PENDING)).accepted).toBe(false);
  });

  it("reads the reviewers from the base copy, never from the branch's own copy", () => {
    const base = baseline({ venue: 5 });
    const pending = freshBaseline(
      { venue: 6 },
      ["venue"],
      "2026-12-05",
      "new objects",
      [],
      ["intruder"],
    );
    const selfApproved: Baseline = {
      ...pending,
      regenerations: pending.regenerations.map((r) => ({ ...r, review: "intruder, 2026-12-05" })),
    };
    expect(selfApproved.reviewers).toEqual(["intruder"]);
    expect(compareWithBase(base, selfApproved).accepted).toBe(false);
    expect(compareWithBase({ ...base, reviewers: ["intruder"] }, selfApproved).accepted).toBe(true);
  });

  it("names the reviewer of a review by the text before the first comma", () => {
    expect(reviewerOf("owner, 2026-12-05", ["owner"])).toBe("owner");
    expect(reviewerOf(" owner ", ["owner"])).toBe("owner");
    expect(reviewerOf(REVIEW_PENDING, ["owner", REVIEW_PENDING])).toBeNull();
    expect(reviewerOf("owner", [])).toBeNull();
  });

  it("keeps the reviewers through an update and a regeneration, and parses them", () => {
    const listed: Baseline = { ...baseline({ venue: 2 }), reviewers: ["owner"] };
    expect(ratchetBaseline(listed, { venue: 1 }, ["venue"], "2026-12-06").reviewers).toEqual([
      "owner",
    ]);
    const fresh = freshBaseline({ venue: 1 }, ["venue"], "2026-12-06", "why", [], ["owner"]);
    expect(parseBaseline(formatBaseline(fresh)).reviewers).toEqual(["owner"]);
    expect(() =>
      parseBaseline('{"version":1,"gate":"B1","total":0,"rules":{},"reviewers":"owner"}'),
    ).toThrow(/reviewers/);
  });

  it("round-trips through a file", () => {
    const path = join(mkdtempSync(join(tmpdir(), "b1-")), "baseline.json");
    writeBaseline(baseline({ venue: 1 }), path);
    expect(readBaseline(path).rules).toEqual({ venue: 1 });
    expect(readFileSync(path, "utf8").endsWith("}\n")).toBe(true);
  });

  it("refuses a baseline of another gate or a bad count", () => {
    expect(() => parseBaseline('{"version":1,"gate":"B2","total":0,"rules":{}}')).toThrow(
      /gate B1/,
    );
    expect(() => parseBaseline('{"version":1,"gate":"B1","total":1,"rules":{"a":-1}}')).toThrow(
      /whole count/,
    );
    const minimal = parseBaseline('{"version":1,"gate":"B1","total":1,"rules":{"a":1}}');
    expect(minimal.about).toBe(BASELINE_ABOUT);
    expect(minimal.updated).toBe("");
    expect(minimal.reviewers).toEqual([]);
    expect(minimal.regenerations).toEqual([]);
    expect(() =>
      parseBaseline(
        '{"version":1,"gate":"B1","total":0,"rules":{},"regenerations":[{"date":"x"}]}',
      ),
    ).toThrow(/regeneration 1/);
  });

  it("derives a stale total from the rules and only warns, so two merged --update runs cannot fail the gate", () => {
    // Two branches each lowered a different rule by one on the same day: both wrote total 9, the
    // merge keeps total 9 while the rules now sum to 8.
    const merged = '{"version":1,"gate":"B1","total":9,"rules":{"a":3,"b":5}}';
    const parsed = parseBaseline(merged);
    expect(parsed.total).toBe(8);
    expect(compareCounts(parsed, { a: 3, b: 5 }).risen).toEqual([]);
    expect(staleTotalWarning(merged)).toMatch(/stored total is 9, the rules sum to 8/);
    expect(staleTotalWarning('{"version":1,"gate":"B1","total":8,"rules":{"a":3,"b":5}}')).toBe(
      null,
    );
    // The next --update writes the sum.
    expect(ratchetBaseline(parsed, { a: 3, b: 5 }, ["a", "b"], "2026-12-11").total).toBe(8);
  });

  it("the committed baseline lists exactly the rules of terms.yaml", () => {
    const committed = readBaseline();
    expect(Object.keys(committed.rules)).toEqual(ruleCodes(loadTermRegistry()));
    expect(committed.total).toBeGreaterThan(0);
  });

  it("the committed baseline lists the owner as reviewer, and every review is pending or names a listed reviewer", () => {
    const committed = readBaseline();
    expect(committed.reviewers).toEqual(["owner"]);
    for (const r of committed.regenerations) {
      if (r.review === REVIEW_PENDING) continue;
      const reviewer = r.review.split(",")[0]?.trim();
      expect(committed.reviewers).toContain(reviewer);
    }
  });
});
