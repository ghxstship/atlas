import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  addedLines,
  basisDifferences,
  buildAudit,
  scanAlters,
  scanCreateTypes,
  scanLiterals,
  type Audit as AuditDoc,
  type AuditBasis,
} from "../../src/industry-pack-boundary/pl-enum-audit.ts";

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
  basis: AuditBasis;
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

/**
 * The audit and the register are local, gitignored files (owner decision 2026-12-11): they name objects and
 * commits of unpushed pl branches. Where they are absent, as in CI, the tests that read them are skipped and
 * the scan rules below still run on their own fixtures.
 */
const AUDIT_URL = new URL("../../industry-pack-boundary/pl-enum-audit.yaml", import.meta.url);
const OWNERSHIP_URL = new URL("../../ownership.yaml", import.meta.url);
const present = existsSync(AUDIT_URL) && existsSync(OWNERSHIP_URL);
type OwnershipBasis = {
  origin_main: string;
  branches: Record<string, string>;
  excluded_branches?: Record<string, string>;
};
const audit = (present ? parse(readFileSync(AUDIT_URL, "utf8")) : { types: [] }) as Audit;
const ownershipBasis: OwnershipBasis = present
  ? (parse(readFileSync(OWNERSHIP_URL, "utf8")) as { basis: OwnershipBasis }).basis
  : { origin_main: "", branches: {} };
const classes = new Set(["core", "events", "mixed"]);
const actions = new Set(["keep_enum", "rename_value", "rename_type", "convert_to_lookup"]);
const live = audit.types.filter((t) => !t.branch.includes("attempt"));

describe.skipIf(!present)("pl-enum-audit.yaml (local audit)", () => {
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

  it("reads the same basis as ownership.yaml: the base commit and every branch head", () => {
    expect(basisDifferences(audit.basis, ownershipBasis)).toEqual([]);
    expect(Object.keys(audit.basis.branches).sort()).toEqual(
      Object.keys(ownershipBasis.branches).sort(),
    );
  });

  it("names every difference between two bases", () => {
    // The branch names come from the local register, so none is written into this file.
    const [changed, dropped] = Object.keys(ownershipBasis.branches).sort() as [string, string];
    const branches = { ...audit.basis.branches, [changed]: "000000001" };
    expect(basisDifferences({ ...audit.basis, branches }, ownershipBasis)).toEqual([
      `${changed}: audit 000000001, ownership ${ownershipBasis.branches[changed]}`,
    ]);
    expect(
      basisDifferences({ ...audit.basis, origin_main: "000000000" }, ownershipBasis)[0],
    ).toMatch(/^origin_main: audit 000000000/);
    const fewer = Object.fromEntries(
      Object.entries(audit.basis.branches).filter(([b]) => b !== dropped),
    );
    expect(basisDifferences({ ...audit.basis, branches: fewer }, ownershipBasis)).toEqual([
      `${dropped}: audit missing, ownership ${ownershipBasis.branches[dropped]}`,
    ]);
    expect(basisDifferences({ ...audit.basis, excluded_branches: {} }, ownershipBasis)[0]).toMatch(
      /^excluded branches/,
    );
  });
});

describe("the G36 scan", () => {
  const migration = [
    "-- industry-pack: core",
    "create type app.demo_state as enum ('Draft', 'Live');",
    "create type app.demo_row as (",
    "  a text",
    ");",
  ].join("\n");

  it("reads create type statements with their first line, kind and enum values", () => {
    expect(scanCreateTypes("pl-1-x", "supabase/migrations/905000101_demo.sql", migration)).toEqual([
      {
        branch: "pl-1-x",
        file: "905000101_demo.sql",
        line: 2,
        name: "app.demo_state",
        kind: "enum",
        values: ["Draft", "Live"],
      },
      {
        branch: "pl-1-x",
        file: "905000101_demo.sql",
        line: 3,
        name: "app.demo_row",
        kind: "composite",
        values: [],
      },
    ]);
  });

  const diff = [
    "diff --git a/supabase/migrations/905000102_demo.sql b/supabase/migrations/905000102_demo.sql",
    "--- a/supabase/migrations/905000102_demo.sql",
    "+++ b/supabase/migrations/905000102_demo.sql",
    "@@ -1,2 +1,7 @@",
    " select 1;",
    "+alter type app.integration_category add value if not exists 'Rental';",
    "+insert into t values ('Crew', 'crew_lead', 'show.read', 'Neutral');",
    "+-- 'Artist' in a comment",
    "+comment on table t is 'Venue table';",
    "-select 'Sponsor';",
    "+select 'Venue'; -- a trailing rider comment",
  ].join("\n");

  it("numbers the added lines of a diff in the new file", () => {
    expect(addedLines(diff).map((l) => `${l.file}:${l.line}`)).toEqual([
      "905000102_demo.sql:2",
      "905000102_demo.sql:3",
      "905000102_demo.sql:4",
      "905000102_demo.sql:5",
      "905000102_demo.sql:6",
    ]);
  });

  it("reads added enum values and the literal rule of method", () => {
    expect(scanAlters("pl-1-x", diff)).toEqual([
      {
        branch: "pl-1-x",
        file: "905000102_demo.sql",
        line: 2,
        type: "app.integration_category",
        value: "Rental",
      },
    ]);
    // Snake_case and dotted values, comments and COMMENT ON are left out.
    expect(scanLiterals("pl-1-x", diff).map((l) => `${l.line} ${l.value}`)).toEqual([
      "3 Crew",
      "6 Venue",
    ]);
  });

  it.skipIf(!present)(
    "carries the classes of the previous audit and stops on an item it has not classified",
    () => {
      const previous = audit as unknown as AuditDoc;
      const basis: AuditBasis = { origin_main: "1", branches: {}, excluded_branches: {} };
      const first = previous.types[0] as AuditDoc["types"][number];
      const built = buildAudit(
        {
          types: [
            {
              branch: first.branch,
              file: first.migration,
              line: first.line,
              name: first.name,
              kind: "enum",
              values: [...(first.values ?? [])],
            },
          ],
          alters: [],
          literals: [],
          headers: new Map([[`${first.branch} ${first.migration}`, first.migration_header]]),
        },
        previous,
        basis,
        "2026-12-05",
      );
      expect(built.types).toEqual([first]);
      expect(built.counts["create_type_lines"]).toBe(1);
      expect(() =>
        buildAudit(
          {
            types: [],
            alters: [],
            literals: [{ branch: "pl-1-x", file: "a.sql", line: 1, value: "Backstage" }],
            headers: new Map(),
          },
          previous,
          basis,
          "2026-12-05",
        ),
      ).toThrow(/not classified yet[\s\S]*Backstage/);
    },
  );
});
