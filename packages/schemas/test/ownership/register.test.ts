import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { Catalog, KINDS, treeFiles } from "../../src/ownership/catalog.ts";
import type { Entry, G36Audit, Seed } from "../../src/ownership/classify.ts";

/**
 * G1 register test: packages/schemas/ownership.yaml lists every object of the working tree's catalog exactly once,
 * with a valid class, a split on every mixed object and counts that add up. Objects that only pl branches create
 * cannot be re-read here (the branches are local), so the test checks that they name a branch the register read.
 *
 * The register and the G36 audit are local, gitignored files (owner decision 2026-12-11): they name objects and
 * commits of unpushed pl branches. Where they are absent, as in CI and in a fresh clone, the suite is skipped;
 * `generate:ownership` then `check:ownership` is the local step before each train.
 */
const root = fileURLToPath(new URL("../../../../", import.meta.url));
const read = (path: string) => readFileSync(`${root}${path}`, "utf8");

type Counts = {
  total: number;
  by_class: Record<string, number>;
  by_kind: Record<string, { total: number; core: number; events: number; mixed: number }>;
};
type Register = {
  basis: { branches: Record<string, string> };
  counts: Counts;
  objects: Record<string, (Omit<Entry, "sources"> & { sources?: string[] })[]>;
};

const REGISTER_PATH = "packages/schemas/ownership.yaml";
const G36_PATH = "packages/schemas/industry-pack-boundary/pl-enum-audit.yaml";
const present = existsSync(`${root}${REGISTER_PATH}`) && existsSync(`${root}${G36_PATH}`);
const empty: Register = {
  basis: { branches: {} },
  counts: { total: 0, by_class: {}, by_kind: {} },
  objects: {},
};
const register = present ? (parse(read(REGISTER_PATH)) as Register) : empty;
const seed = parse(read("packages/schemas/industry-pack-boundary/ownership-seed.yaml")) as Seed;
const g36 = present ? (parse(read(G36_PATH)) as G36Audit) : { types: [] };
const all = Object.entries(register.objects).flatMap(([kind, list]) =>
  list.map((e) => ({ ...e, kind })),
);
const key = (kind: string, id: string) => `${kind} ${id}`;
const byKey = new Map(all.map((e) => [key(e.kind, e.id), e]));

describe.skipIf(!present)("ownership.yaml (local register)", () => {
  it("lists each object once, under a known kind, with a class, a basis and a split when mixed", () => {
    expect(Object.keys(register.objects)).toEqual([...KINDS]);
    expect(byKey.size).toBe(all.length);
    for (const e of all) {
      expect(["core", "events", "mixed"], e.id).toContain(e.class);
      expect(e.basis, e.id).toBeTruthy();
      if (e.class === "mixed") {
        expect(e.split?.core, e.id).toBeTruthy();
        expect(e.split?.events, e.id).toBeTruthy();
      }
    }
  });

  it("has counts that match its objects", () => {
    expect(register.counts.total).toBe(all.length);
    for (const kind of KINDS) {
      const list = register.objects[kind] ?? [];
      const c = register.counts.by_kind[kind];
      expect(c?.total, kind).toBe(list.length);
      for (const cls of ["core", "events", "mixed"] as const) {
        expect(c?.[cls], `${kind} ${cls}`).toBe(list.filter((e) => e.class === cls).length);
      }
    }
    for (const cls of ["core", "events", "mixed"]) {
      expect(register.counts.by_class[cls]).toBe(all.filter((e) => e.class === cls).length);
    }
  });

  it("lists every object of the working tree's catalog exactly once", () => {
    const catalog = new Catalog();
    catalog.add(treeFiles(root));
    const missing = catalog
      .list()
      .map((o) => key(o.kind, o.id))
      .filter((k) => !byKey.has(k));
    expect(missing, "objects missing from ownership.yaml; run generate:ownership").toEqual([]);
    const tree = new Set(catalog.list().map((o) => key(o.kind, o.id)));
    for (const e of all) {
      if (tree.has(key(e.kind, e.id))) continue;
      expect(
        e.sources?.length,
        `${e.kind} ${e.id} is not in the tree and names no branch`,
      ).toBeGreaterThan(0);
      for (const s of e.sources ?? []) expect(Object.keys(register.basis.branches)).toContain(s);
    }
  }, 60_000);

  it("takes the class of every seed item and override", () => {
    for (const item of seed.items) {
      for (const cls of ["mixed", "events"] as const) {
        const group = item[cls];
        for (const [kind, ids] of [
          ["table", group?.tables],
          ["type", group?.types],
          ["function", group?.functions],
        ] as const) {
          for (const id of ids ?? []) {
            expect(byKey.get(key(kind, id)), `${item.id} ${id}`).toMatchObject({
              class: cls,
              basis: `seed:${item.id}`,
            });
          }
        }
      }
    }
    for (const o of seed.overrides ?? []) {
      expect(byKey.get(key(o.kind, o.id))).toMatchObject({ class: o.class, basis: "override" });
    }
  });

  it("carries the G36 class of every type a live pl branch adds", () => {
    for (const t of g36.types.filter((x) => !x.branch.includes("attempt"))) {
      const e = byKey.get(key("type", t.name));
      expect(e, t.name).toBeDefined();
      if (e?.basis.startsWith("g36:")) expect(e.class, t.name).toBe(t.class);
    }
  });
});
