import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadTermRegistry } from "../../schemas/src/industry-pack-boundary/index.ts";
import { ruleCodes } from "../src/industry-pack-boundary.ts";
import {
  BASELINE_ABOUT,
  compareCounts,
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

  it("writes a fresh baseline with every rule", () => {
    const fresh = freshBaseline({ venue: 2 }, ["venue", "crew"], "2026-12-04");
    expect(fresh.rules).toEqual({ venue: 2, crew: 0 });
    expect(fresh.total).toBe(2);
    expect(parseBaseline(formatBaseline(fresh))).toEqual(fresh);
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
  });

  it("the committed baseline lists exactly the rules of terms.yaml", () => {
    const committed = readBaseline();
    expect(Object.keys(committed.rules)).toEqual(ruleCodes(loadTermRegistry()));
    expect(committed.total).toBeGreaterThan(0);
  });
});
