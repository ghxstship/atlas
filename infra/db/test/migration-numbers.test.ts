import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  FOUNDATION_MIGRATIONS,
  bandProblems,
  isFoundation,
  isOpenBand,
  needsIndustryPackHeader,
  parseMigrationName,
  releaseNumber,
  releaseOf,
  type MigrationNumber,
} from "../src/migration-numbers.ts";
import {
  LIST_PATH,
  appendEntries,
  checkAgainstBase,
  checkReleased,
  formatList,
  industryPackHeader,
  listAtRevision,
  migrationsAtRevision,
  parseList,
  sha256,
  V4_20_0_LIST_SHA256,
  v4200Entries,
} from "../src/released-migrations.ts";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const migrations = readdirSync(`${repo}supabase/migrations`)
  .filter((f) => f.endsWith(".sql"))
  .map((f) => f.slice(0, -".sql".length));

/** Where a migration applies: the legacy era first, then releases by number. */
const rank = (p: MigrationNumber) =>
  p.era === "legacy"
    ? p.number
    : 10_000 + ((p.major * 100 + p.minor) * 100 + p.block) * 100 + p.place;

describe("the repository's migrations (ADR 0022)", () => {
  it("are each numbered in the 4.0 era or by their release", () => {
    const broken = migrations.flatMap((name) => {
      try {
        parseMigrationName(name);
        return [];
      } catch (error) {
        return [(error as Error).message];
      }
    });
    expect(broken).toEqual([]);
  });

  it("sort as text in the order they apply, as Supabase sorts them", () => {
    const byText = [...migrations].sort();
    const byNumber = [...migrations].sort(
      (a, b) => rank(parseMigrationName(a)) - rank(parseMigrationName(b)),
    );
    expect(byText).toEqual(byNumber);
  });

  it("never share a number", () => {
    const numbers = migrations.map((name) => name.slice(0, name.indexOf("_")));
    expect(numbers.filter((n, i) => numbers.indexOf(n) !== i)).toEqual([]);
  });

  it("name their pack in an -- industry-pack: header after 904190999 (ADR 0170; reported until G11)", () => {
    const missing = migrations.filter(
      (name) =>
        needsIndustryPackHeader(parseMigrationName(name)) &&
        industryPackHeader(readFileSync(`${repo}supabase/migrations/${name}.sql`, "utf8")) === null,
    );
    if (missing.length > 0) {
      console.warn(
        `${missing.length} migrations after 904190999 have no "-- industry-pack:" header:\n  ${missing.join("\n  ")}`,
      );
    }
    // Report mode: the header becomes required when G11 lands the pack registry (plan, gate B9).
  });

  it("stay in the open bands and out of 905 block 00 (plan, gate B9; reported until the foundation)", () => {
    const problems = bandProblems(migrations);
    if (problems.length > 0) {
      console.warn(
        `${problems.length} migrations break the 6.0 numbering:\n  ${problems.join("\n  ")}`,
      );
    }
    // Report mode until the foundation (G56) lists its own block 00 migrations; blocking from then.
    if (FOUNDATION_MIGRATIONS.length > 0) expect(problems).toEqual([]);
  });
});

describe("the released migrations (ADR 0022: never edited)", () => {
  const list = parseList(readFileSync(`${repo}${LIST_PATH}`, "utf8"));

  it("list every migration of v4.20.0 at least", () => {
    expect(list.length).toBeGreaterThanOrEqual(742);
    expect(list.map((e) => e.path)).toContain(
      "supabase/migrations/904190999_notification_kind_seed.sql",
    );
    expect(formatList(list)).toBe(readFileSync(`${repo}${LIST_PATH}`, "utf8"));
  });

  it("hold the 742 entries of v4.20.0 unchanged, by a hash pinned outside the list", () => {
    const first = v4200Entries(list);
    expect(first).toHaveLength(742);
    expect(sha256(formatList(first))).toBe(V4_20_0_LIST_SHA256);
  });

  it("are unchanged on this branch", () => {
    const { failures } = checkReleased(list, (path) =>
      existsSync(`${repo}${path}`) ? readFileSync(`${repo}${path}`) : null,
    );
    expect(failures).toEqual([]);
  });
});

describe("released migration checks", () => {
  const a = { path: "supabase/migrations/0001_a.sql", sha256: sha256("a") };
  const b = { path: "supabase/migrations/0002_b.sql", sha256: sha256("b") };
  const c = { path: "supabase/migrations/904200101_c.sql", sha256: sha256("c") };
  const files = (contents: Record<string, string>) => (path: string) =>
    path in contents ? new TextEncoder().encode(contents[path]) : null;

  it("read and write the sha256sum format, sorted by path", () => {
    const text = formatList([c, a, b]);
    expect(text).toBe(`${a.sha256}  ${a.path}\n${b.sha256}  ${b.path}\n${c.sha256}  ${c.path}\n`);
    expect(parseList(text)).toEqual([a, b, c]);
    expect(parseList("")).toEqual([]);
  });

  it("refuse a malformed or repeated line", () => {
    expect(() => parseList("nothash  supabase/migrations/0001_a.sql\n")).toThrow(/:1: expected/);
    expect(() => parseList(formatList([a]) + formatList([a]))).toThrow(/:2: .* listed twice/);
  });

  it("append only what is new and refuse to rewrite a listed migration", () => {
    const { list, added } = appendEntries([a, b], [a, b, c]);
    expect(added).toEqual([c]);
    expect(list).toEqual([a, b, c]);
    expect(() => appendEntries([a], [{ path: a.path, sha256: sha256("edited") }])).toThrow(
      /never changes/,
    );
  });

  it("pass when every file matches", () => {
    const read = files({ [a.path]: "a", [b.path]: "b", [c.path]: "c" });
    expect(checkReleased([a, b, c], read)).toEqual({ failures: [] });
  });

  it("fail when a released migration changes", () => {
    const read = files({ [a.path]: "a", [b.path]: "b edited", [c.path]: "c" });
    expect(checkReleased([a, b, c], read).failures).toEqual([
      `${b.path}: changed since it was released; add a forward migration instead`,
    ]);
  });

  it("fail when a released migration is deleted, the newest of the list included", () => {
    expect(checkReleased([a, b, c], files({ [a.path]: "a", [c.path]: "c" })).failures).toEqual([
      `${b.path}: a released migration was deleted`,
    ]);
    expect(checkReleased([a, b, c], files({ [a.path]: "a", [b.path]: "b" })).failures).toEqual([
      `${c.path}: a released migration was deleted`,
    ]);
    expect(checkReleased([a, b, c], files({ [a.path]: "a" })).failures).toEqual([
      `${b.path}: a released migration was deleted`,
      `${c.path}: a released migration was deleted`,
    ]);
  });

  it("fail when a line of the base branch's list is rewritten or removed, and pass when it grows", () => {
    expect(checkAgainstBase([a, b], [a, b, c]).failures).toEqual([]);
    expect(checkAgainstBase([], [a]).failures).toEqual([]);
    expect(
      checkAgainstBase([a, b, c], [a, { path: b.path, sha256: sha256("b edited") }, c]).failures,
    ).toEqual([`${b.path}: its hash in ${LIST_PATH} was rewritten; a released entry stays`]);
    expect(checkAgainstBase([a, b, c], [a, c]).failures).toEqual([
      `${b.path}: removed from ${LIST_PATH}; a released entry stays`,
    ]);
  });

  it("pin the v4.20.0 entries so that an edited migration with a rewritten line fails", () => {
    const edited = [a, { path: b.path, sha256: sha256("b edited") }];
    expect(sha256(formatList(v4200Entries(edited)))).not.toBe(sha256(formatList([a, b])));
    expect(v4200Entries([a, b, c])).toEqual([a, b]);
  });

  it("read the list of a revision: null for an unknown revision", () => {
    expect(listAtRevision(repo, "no-such-revision-for-this-test")).toBeNull();
    expect(listAtRevision(repo, "HEAD")?.length).toBeGreaterThanOrEqual(742);
  });

  it("read the list of a revision: [] without a list, and a throw for a list that does not parse", () => {
    const dir = mkdtempSync(join(tmpdir(), "xos-released-list-"));
    const git = (...args: string[]) =>
      execFileSync(
        "git",
        ["-C", dir, "-c", "user.name=test", "-c", "user.email=test@example.invalid", ...args],
        { stdio: ["ignore", "pipe", "ignore"] },
      );
    git("init", "-q");
    writeFileSync(join(dir, "README"), "no list yet\n");
    git("add", "README");
    git("commit", "-q", "-m", "no list");
    expect(listAtRevision(dir, "HEAD")).toEqual([]);
    mkdirSync(join(dir, dirname(LIST_PATH)), { recursive: true });
    writeFileSync(join(dir, LIST_PATH), "not a list line\n");
    git("add", LIST_PATH);
    git("commit", "-q", "-m", "broken list");
    expect(() => listAtRevision(dir, "HEAD")).toThrow(/expected/);
  });

  it("hash a revision's migrations from git", () => {
    const head = migrationsAtRevision(repo, "HEAD");
    expect(head.length).toBeGreaterThan(0);
    const first = head.find((e) => e.path === "supabase/migrations/0001_foundation.sql");
    expect(first?.sha256).toBe(
      sha256(readFileSync(`${repo}supabase/migrations/0001_foundation.sql`)),
    );
  });

  it("read the -- industry-pack: header among the leading comments only", () => {
    expect(
      industryPackHeader("-- 905000001 pack registry\n-- industry-pack: core\ncreate table x();"),
    ).toBe("core");
    expect(industryPackHeader("\n-- industry-pack: events \n")).toBe("events");
    expect(
      industryPackHeader("-- a migration\ncreate table x();\n-- industry-pack: core\n"),
    ).toBeNull();
    expect(industryPackHeader("-- industry-pack: Core\n")).toBeNull();
    expect(industryPackHeader("")).toBeNull();
  });
});

describe("parseMigrationName", () => {
  it("reads the 4.0 era up to 6999", () => {
    expect(parseMigrationName("0001_extensions")).toEqual({ era: "legacy", number: 1 });
    expect(parseMigrationName("6999_notification_kind_seed")).toEqual({
      era: "legacy",
      number: 6999,
    });
  });

  it("reads a release number as release, block and place", () => {
    expect(parseMigrationName("905001203_maps_tiles")).toEqual({
      era: "release",
      major: 5,
      minor: 0,
      block: 12,
      place: 3,
    });
    expect(releaseOf(parseMigrationName("904090001_fix"))).toBe("4.9");
    expect(releaseOf(parseMigrationName("0100_x"))).toBeNull();
  });

  it("refuses four digits past 6999, releases before 4.9, place 00 and other shapes", () => {
    expect(() => parseMigrationName("7000_pl1")).toThrow(/end at 6999/);
    expect(() => parseMigrationName("904080001_x")).toThrow(/start at 4.9/);
    expect(() => parseMigrationName("903990001_x")).toThrow(/start at 4.9/);
    expect(() => parseMigrationName("905000100_x")).toThrow(/01 to 99/);
    expect(() => parseMigrationName("50000001_x")).toThrow(/9MMmmBBSS/);
    expect(() => parseMigrationName("905000101_Bad-Name")).toThrow(/snake_case/);
    expect(() => parseMigrationName("20261109120000_x")).toThrow(/9MMmmBBSS/);
  });

  it("reads the 6.0 bands, 905 and 906, in nine digits only (ADR 0170)", () => {
    expect(parseMigrationName("905000001_industry_pack_registry")).toEqual({
      era: "release",
      major: 5,
      minor: 0,
      block: 0,
      place: 1,
    });
    expect(releaseOf(parseMigrationName("906000101_lookup_conversion"))).toBe("6.0");
    expect(() => parseMigrationName("9050000001_x")).toThrow(/9MMmmBBSS/);
    expect(() => parseMigrationName("9060001001_x")).toThrow(/9MMmmBBSS/);
    expect(() => parseMigrationName("90500001_x")).toThrow(/9MMmmBBSS/);
  });

  it("reserves 905 block 00 for the 6.0 foundation", () => {
    expect(isFoundation(parseMigrationName("905000001_x"))).toBe(true);
    expect(isFoundation(parseMigrationName("905000099_x"))).toBe(true);
    expect(isFoundation(parseMigrationName("905000101_x"))).toBe(false);
    expect(isFoundation(parseMigrationName("906000001_x"))).toBe(false);
    expect(isFoundation(parseMigrationName("904190001_x"))).toBe(false);
    expect(isFoundation(parseMigrationName("0001_x"))).toBe(false);
  });

  it("keeps 4.x, 5.0 and 6.0 open and reports 905 block 00 outside the foundation", () => {
    expect(isOpenBand(parseMigrationName("0100_x"))).toBe(true);
    expect(isOpenBand(parseMigrationName("904210101_x"))).toBe(true);
    expect(isOpenBand(parseMigrationName("905000101_x"))).toBe(true);
    expect(isOpenBand(parseMigrationName("906000101_x"))).toBe(true);
    expect(isOpenBand(parseMigrationName("907000001_x"))).toBe(false);
    expect(isOpenBand(parseMigrationName("905010101_x"))).toBe(false);
    expect(isOpenBand(parseMigrationName("999000001_x"))).toBe(false);
    expect(
      bandProblems(
        ["905000001_pl1_probe", "907000001_probe", "905000002_registry", "905000101_pl1", "bad"],
        ["905000002_registry"],
      ),
    ).toEqual([
      "905000001_pl1_probe: 905 block 00 is reserved for the 6.0 foundation; a package starts at 905000101",
      "907000001_probe: release 7.0 is not open; 6.0 numbers are in the 905 and 906 bands",
    ]);
  });

  it("asks for an -- industry-pack: header after 904190999 only", () => {
    expect(needsIndustryPackHeader(parseMigrationName("0150_x"))).toBe(false);
    expect(needsIndustryPackHeader(parseMigrationName("904190999_x"))).toBe(false);
    expect(needsIndustryPackHeader(parseMigrationName("904200101_x"))).toBe(true);
    expect(needsIndustryPackHeader(parseMigrationName("905000001_x"))).toBe(true);
    expect(needsIndustryPackHeader(parseMigrationName("906000101_x"))).toBe(true);
  });
});

describe("releaseNumber", () => {
  it("writes release, block and place as nine digits", () => {
    expect(releaseNumber(5, 0, 12, 3)).toBe("905001203");
    expect(releaseNumber(4, 9, 0, 1)).toBe("904090001");
    expect(releaseNumber(5, 0, 99, 1)).toBe("905009901");
  });

  it("refuses parts that do not fit or a release before 4.9", () => {
    expect(() => releaseNumber(5, 0, 100, 1)).toThrow(RangeError);
    expect(() => releaseNumber(5, 0, 1, 0)).toThrow(RangeError);
    expect(() => releaseNumber(5, 0.5, 1, 1)).toThrow(RangeError);
    expect(() => releaseNumber(4, 8, 0, 1)).toThrow(/start at 4.9/);
  });
});
