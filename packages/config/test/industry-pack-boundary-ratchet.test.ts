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
  writeBaseline,
  type Baseline,
} from "../src/industry-pack-boundary-ratchet.ts";

const baseline = (rules: Record<string, number>): Baseline => ({
  version: 1,
  gate: "B1",
  about: BASELINE_ABOUT,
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
    const base = baseline({ venue: 5, crew: 3 });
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

  it("round-trips through a file", () => {
    const path = join(mkdtempSync(join(tmpdir(), "b1-")), "baseline.json");
    writeBaseline(baseline({ venue: 1 }), path);
    expect(readBaseline(path).rules).toEqual({ venue: 1 });
    expect(readFileSync(path, "utf8").endsWith("}\n")).toBe(true);
  });

  it("refuses a baseline of another gate, a bad count or a wrong total", () => {
    expect(() => parseBaseline('{"version":1,"gate":"B2","total":0,"rules":{}}')).toThrow(
      /gate B1/,
    );
    expect(() => parseBaseline('{"version":1,"gate":"B1","total":1,"rules":{"a":-1}}')).toThrow(
      /whole count/,
    );
    expect(() => parseBaseline('{"version":1,"gate":"B1","total":5,"rules":{"a":1}}')).toThrow(
      /sum to 1/,
    );
    const minimal = parseBaseline('{"version":1,"gate":"B1","total":1,"rules":{"a":1}}');
    expect(minimal.about).toBe(BASELINE_ABOUT);
    expect(minimal.updated).toBe("");
    expect(minimal.regenerations).toEqual([]);
    expect(() =>
      parseBaseline(
        '{"version":1,"gate":"B1","total":0,"rules":{},"regenerations":[{"date":"x"}]}',
      ),
    ).toThrow(/regeneration 1/);
  });

  it("the committed baseline lists exactly the rules of terms.yaml", () => {
    const committed = readBaseline();
    expect(Object.keys(committed.rules)).toEqual(ruleCodes(loadTermRegistry()));
    expect(committed.total).toBeGreaterThan(0);
  });
});
