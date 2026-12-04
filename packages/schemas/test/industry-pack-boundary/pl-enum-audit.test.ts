import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

/** G36 audit of the pl-* branches (release 6.0 plan). The file is data for G1; this test keeps its shape sound. */
type Split = { core: string[]; events: string[]; fix: string };
type TypeEntry = {
  name: string;
  branch: string;
  type_kind: "enum" | "composite";
  values?: string[];
  class: "core" | "events" | "mixed";
  action: string;
  split?: Split;
};
type Literal = { branch: string; value: string; class: string; sites: string[] };
type Audit = {
  counts: {
    create_type_lines: number;
    create_type_lines_on_attempt_branch: number;
    create_type_by_class: Record<string, number>;
    literal_groups: number;
    literal_sites: number;
  };
  types: TypeEntry[];
  alter_type_add_value: { class: string }[];
  literals: Literal[];
};

const audit = parse(
  readFileSync(new URL("../../industry-pack-boundary/pl-enum-audit.yaml", import.meta.url), "utf8"),
) as Audit;
const classes = new Set(["core", "events", "mixed"]);
const actions = new Set(["keep_enum", "rename_value", "rename_type", "convert_to_lookup"]);
const live = audit.types.filter((t) => !t.branch.includes("attempt"));

describe("pl-enum-audit.yaml", () => {
  it("lists each type once per branch with a class and an action", () => {
    const keys = audit.types.map((t) => `${t.branch} ${t.name}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const t of audit.types) {
      expect(classes.has(t.class), t.name).toBe(true);
      expect(actions.has(t.action), t.name).toBe(true);
    }
  });

  it("splits every mixed enum into all of its values, and only mixed enums", () => {
    for (const t of audit.types) {
      if (t.class !== "mixed") {
        expect(t.split, t.name).toBeUndefined();
        continue;
      }
      const split = t.split as Split;
      expect([...split.core, ...split.events].sort(), t.name).toEqual([...(t.values ?? [])].sort());
      expect(split.events.length, t.name).toBeGreaterThan(0);
      expect(split.fix.length, t.name).toBeGreaterThan(0);
    }
  });

  it("keeps its counts in step with its lists", () => {
    expect(audit.counts.create_type_lines).toBe(live.length);
    expect(audit.counts.create_type_lines_on_attempt_branch).toBe(audit.types.length - live.length);
    const byClass: Record<string, number> = {};
    for (const t of live) byClass[t.class] = (byClass[t.class] ?? 0) + 1;
    expect(audit.counts.create_type_by_class).toEqual(byClass);
    expect(audit.counts.literal_groups).toBe(audit.literals.length);
    expect(audit.counts.literal_sites).toBe(audit.literals.reduce((n, l) => n + l.sites.length, 0));
  });

  it("classifies every added enum value and literal", () => {
    for (const a of audit.alter_type_add_value) expect(classes.has(a.class)).toBe(true);
    for (const l of audit.literals)
      expect(classes.has(l.class), `${l.branch} ${l.value}`).toBe(true);
  });
});
