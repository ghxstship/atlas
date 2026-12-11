/**
 * Migration numbers (ADR 0022, amendment of 2026-11-09). Two eras, so every name still sorts in the order it applies:
 *
 * - the closed 4.0 era, four digits from 0001 to 6999, which releases 4.0 to 4.8 applied and which never changes;
 * - release numbers, nine digits `9 MM mm BB SS` from the first migration after 4.8: the release that first ships the
 *   migration (major MM, minor mm), its block BB in that release, and its place SS in the block (01 to 99).
 *
 * Supabase sorts versions as text, so the leading 9 puts every release number after 6999, and the fixed width keeps
 * text order and number order the same. A release's blocks: 00 for fixes made on the release train itself, 01 to 98
 * for its packages in dependency order (5.0's are the post-launch packages, PL1 to PL68), and 99 for the release's
 * integration (its one notification kind seed and clash fixes) and every patch release after it ships.
 *
 * Release 6.0 (ADR 0170) ships two bands in this form: 905, the 5.0 packages under their own numbers, and 906, the
 * core-ization of 4.x. In 905, block 00 (`905000001` to `905000099`) is reserved for the 6.0 foundation, which sorts
 * before PL1 (`905000101`); no package takes it. Every migration after 904190999 names its pack in a
 * `-- industry-pack: <code>` header (core, events, ...).
 */

export const LEGACY_LAST = 6999;

/** The first release on release numbers: the next after 4.8. */
export const FIRST_RELEASE = { major: 4, minor: 9 } as const;

export const INTEGRATION_BLOCK = 99;

/** 905 block 00: the 6.0 foundation (ADR 0170), never a package. */
export const FOUNDATION = { major: 5, minor: 0, block: 0 } as const;

/** The last migration without an `-- industry-pack:` header; every later one carries it (ADR 0170). */
export const LAST_WITHOUT_INDUSTRY_PACK = "904190999";

export type MigrationNumber =
  | { readonly era: "legacy"; readonly number: number }
  | {
      readonly era: "release";
      readonly major: number;
      readonly minor: number;
      readonly block: number;
      readonly place: number;
    };

const LEGACY = /^(\d{4})_[a-z0-9_]+$/;
const RELEASE = /^9(\d{2})(\d{2})(\d{2})(\d{2})_[a-z0-9_]+$/;

/** Reads a migration's base name (without .sql or .test.sql); a name that breaks a rule throws, saying which. */
export function parseMigrationName(name: string): MigrationNumber {
  const legacy = LEGACY.exec(name);
  if (legacy) {
    const number = Number(legacy[1]);
    if (number > LEGACY_LAST) {
      throw new Error(
        `${name}: four-digit numbers end at ${LEGACY_LAST}; new migrations take a release number, 9MMmmBBSS (ADR 0022)`,
      );
    }
    return { era: "legacy", number };
  }
  const release = RELEASE.exec(name);
  if (!release) {
    throw new Error(
      `${name}: a migration is <number>_<snake_case>, numbered 9MMmmBBSS for its release (ADR 0022)`,
    );
  }
  const [major, minor, block, place] = release.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
  ];
  if (
    major < FIRST_RELEASE.major ||
    (major === FIRST_RELEASE.major && minor < FIRST_RELEASE.minor)
  ) {
    throw new Error(
      `${name}: release numbers start at ${FIRST_RELEASE.major}.${FIRST_RELEASE.minor}; 4.8 and earlier are four digits`,
    );
  }
  if (place === 0) throw new Error(`${name}: places in a block run from 01 to 99`);
  return { era: "release", major, minor, block, place };
}

/** The release number for a release, block and place: `releaseNumber(5, 0, 12, 3)` is "905001203". */
export function releaseNumber(major: number, minor: number, block: number, place: number): string {
  const two = (n: number, what: string) => {
    if (!Number.isInteger(n) || n < 0 || n > 99) throw new RangeError(`${what} is two digits`);
    return String(n).padStart(2, "0");
  };
  if (place < 1) throw new RangeError("places in a block run from 01 to 99");
  const number = `9${two(major, "major")}${two(minor, "minor")}${two(block, "block")}${two(place, "place")}`;
  parseMigrationName(`${number}_check`);
  return number;
}

/** A release number's release, as people write it: "5.0". Legacy numbers name no release. */
export function releaseOf(parsed: MigrationNumber): string | null {
  return parsed.era === "release" ? `${parsed.major}.${parsed.minor}` : null;
}

/** True for a migration in 905 block 00, the block reserved for the 6.0 foundation. */
export function isFoundation(parsed: MigrationNumber): boolean {
  return (
    parsed.era === "release" &&
    parsed.major === FOUNDATION.major &&
    parsed.minor === FOUNDATION.minor &&
    parsed.block === FOUNDATION.block
  );
}

/**
 * The 905 block 00 migrations of the 6.0 foundation, by base name. G56 lists them when it lands; no other migration
 * takes the block. Once the list is not empty, the band checks of gate B9 block instead of report.
 */
export const FOUNDATION_MIGRATIONS: readonly string[] = [];

/** True for a release a migration may name while 6.0 is built: 4.9 onward on the 4.x train, 5.0 (905) and 6.0 (906). */
export function isOpenBand(parsed: MigrationNumber): boolean {
  if (parsed.era === "legacy") return true;
  if (parsed.major === 4) return true;
  return parsed.minor === 0 && (parsed.major === 5 || parsed.major === 6);
}

/**
 * The numbering problems of gate B9 beyond `parseMigrationName`: a release outside the open bands, and a migration in
 * 905 block 00 that the foundation does not list. Names that do not parse are left to `parseMigrationName`.
 */
export function bandProblems(
  names: readonly string[],
  foundation: readonly string[] = FOUNDATION_MIGRATIONS,
): string[] {
  return names.flatMap((name) => {
    let parsed: MigrationNumber;
    try {
      parsed = parseMigrationName(name);
    } catch {
      return [];
    }
    if (!isOpenBand(parsed)) {
      return [
        `${name}: release ${releaseOf(parsed)} is not open; 6.0 numbers are in the 905 and 906 bands`,
      ];
    }
    if (isFoundation(parsed) && !foundation.includes(name)) {
      return [
        `${name}: 905 block 00 is reserved for the 6.0 foundation; a package starts at 905000101`,
      ];
    }
    return [];
  });
}

/** True for a migration numbered after 904190999, which must carry an `-- industry-pack:` header. */
export function needsIndustryPackHeader(parsed: MigrationNumber): boolean {
  if (parsed.era === "legacy") return false;
  return (
    releaseNumber(parsed.major, parsed.minor, parsed.block, parsed.place) >
    LAST_WITHOUT_INDUSTRY_PACK
  );
}
