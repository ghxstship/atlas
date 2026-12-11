/**
 * Released migrations never change (ADR 0022). `infra/db/released-migrations.sha256` holds the SHA-256 of every
 * migration a release shipped, in `sha256sum` format with paths from the repository root, so
 * `shasum -a 256 -c infra/db/released-migrations.sha256` checks it too. It starts with every migration of v4.20.0;
 * each later 4.x release appends its own (a release checklist step, `pnpm --filter @xos/infra released-migrations
 * append <tag>`).
 *
 * The check fails when a listed file's bytes differ or a listed file is missing. The list lives on the same branch as
 * the migrations it lists, so a branch that carries an entry also carries its file: a missing file is a deleted
 * released migration, wherever it sits in the list.
 *
 * A branch could edit a released migration and rewrite its line of the list, so the list is anchored twice outside
 * itself. The test pins the SHA-256 of the v4.20.0 entries (`V4_20_0_LIST_SHA256`), and `check --base <ref>` (CI:
 * `ci/base`, main before the change) fails when a line of the base branch's list is changed or missing here: the list only grows.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

export const LIST_PATH = "infra/db/released-migrations.sha256";
export const MIGRATIONS_DIR = "supabase/migrations";

export interface ReleasedMigration {
  readonly sha256: string;
  /** The path from the repository root, `supabase/migrations/<name>.sql`. */
  readonly path: string;
}

export function sha256(bytes: Uint8Array | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

const LINE = /^([0-9a-f]{64}) {2}(\S+)$/;

/** Reads the list; a malformed or repeated line throws, naming its line number. */
export function parseList(text: string): ReleasedMigration[] {
  const seen = new Set<string>();
  return text
    .split("\n")
    .map((line, index) => ({ line, number: index + 1 }))
    .filter(({ line }) => line !== "")
    .map(({ line, number }) => {
      const match = LINE.exec(line);
      if (!match) throw new Error(`${LIST_PATH}:${number}: expected "<sha256>  <path>"`);
      const [, hash, path] = match as unknown as [string, string, string];
      if (seen.has(path)) throw new Error(`${LIST_PATH}:${number}: ${path} is listed twice`);
      seen.add(path);
      return { sha256: hash, path };
    });
}

/** Writes the list sorted by path, as Supabase applies the migrations. */
export function formatList(entries: readonly ReleasedMigration[]): string {
  return [...entries]
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    .map((e) => `${e.sha256}  ${e.path}\n`)
    .join("");
}

/** Adds the entries whose path is not listed yet; a listed path with other bytes throws (never rewrite history). */
export function appendEntries(
  list: readonly ReleasedMigration[],
  additions: readonly ReleasedMigration[],
): { list: ReleasedMigration[]; added: ReleasedMigration[] } {
  const byPath = new Map(list.map((e) => [e.path, e.sha256]));
  const added = additions.filter((e) => {
    const listed = byPath.get(e.path);
    if (listed === undefined) return true;
    if (listed !== e.sha256) {
      throw new Error(
        `${e.path} differs from its released bytes; a released migration never changes`,
      );
    }
    return false;
  });
  return { list: [...list, ...added], added };
}

export interface CheckResult {
  /** Listed files whose bytes changed, or that are missing. */
  readonly failures: readonly string[];
}

/** Compares the list with the files `read` returns (null for a missing file). */
export function checkReleased(
  list: readonly ReleasedMigration[],
  read: (path: string) => Uint8Array | null,
): CheckResult {
  const sorted = [...list].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const failures: string[] = [];
  for (const entry of sorted) {
    const bytes = read(entry.path);
    if (bytes === null) {
      failures.push(`${entry.path}: a released migration was deleted`);
    } else if (sha256(bytes) !== entry.sha256) {
      failures.push(
        `${entry.path}: changed since it was released; add a forward migration instead`,
      );
    }
  }
  return { failures };
}

/** The last migration of v4.20.0; the first list holds every path up to it. */
export const V4_20_0_LAST_PATH = `${MIGRATIONS_DIR}/904190999_notification_kind_seed.sql`;
/** SHA-256 of the list's v4.20.0 entries as `formatList` writes them: 742 lines. They never change. */
export const V4_20_0_LIST_SHA256 =
  "9fd60a47bde40da772b2789c50099d82dd9118e638b824bc835a8a64da6bf897";

/** The entries of v4.20.0 in a list: every path up to the last migration of that release. */
export function v4200Entries(list: readonly ReleasedMigration[]): ReleasedMigration[] {
  return list.filter((e) => e.path <= V4_20_0_LAST_PATH);
}

/** Lines of the base branch's list that this list changed or dropped: the list only grows. */
export function checkAgainstBase(
  base: readonly ReleasedMigration[],
  head: readonly ReleasedMigration[],
): CheckResult {
  const byPath = new Map(head.map((e) => [e.path, e.sha256]));
  const failures: string[] = [];
  for (const entry of base) {
    const listed = byPath.get(entry.path);
    if (listed === undefined) {
      failures.push(`${entry.path}: removed from ${LIST_PATH}; a released entry stays`);
    } else if (listed !== entry.sha256) {
      failures.push(
        `${entry.path}: its hash in ${LIST_PATH} was rewritten; a released entry stays`,
      );
    }
  }
  return { failures };
}

/**
 * The list at a git revision: null when the revision is unknown, [] when it has no list yet. A list
 * that is there but does not parse throws, so a broken base list fails the compare instead of
 * passing as "the first list".
 */
export function listAtRevision(repo: string, revision: string): ReleasedMigration[] | null {
  const git = (args: string[]) =>
    execFileSync("git", ["-C", repo, ...args], { stdio: ["ignore", "pipe", "ignore"] });
  try {
    git(["rev-parse", "--verify", "--quiet", `${revision}^{commit}`]);
  } catch {
    return null;
  }
  try {
    git(["cat-file", "-e", `${revision}:${LIST_PATH}`]);
  } catch {
    return [];
  }
  return parseList(git(["show", `${revision}:${LIST_PATH}`]).toString());
}

/** Every migration file at a git revision, hashed from the bytes git holds for it. */
export function migrationsAtRevision(repo: string, revision: string): ReleasedMigration[] {
  const git = (args: string[], input?: string) =>
    execFileSync("git", ["-C", repo, ...args], { input, maxBuffer: 1 << 30 });
  // "<mode> blob <object>\t<name>" for each file in the directory.
  const files = git(["ls-tree", `${revision}:${MIGRATIONS_DIR}`])
    .toString()
    .split("\n")
    .map((line) => /^\d+ blob ([0-9a-f]+)\t(.+\.sql)$/.exec(line))
    .filter((match) => match !== null)
    .map(([, object, name]) => ({ object: object as string, name: name as string }));
  // One `cat-file --batch` for all of them: "<object> blob <size>\n<bytes>\n" each, in order.
  const out = git(["cat-file", "--batch"], files.map((f) => `${f.object}\n`).join(""));
  let at = 0;
  return files.map(({ name }) => {
    const headerEnd = out.indexOf(0x0a, at);
    const size = Number(out.subarray(at, headerEnd).toString().split(" ")[2]);
    const bytes = out.subarray(headerEnd + 1, headerEnd + 1 + size);
    at = headerEnd + 1 + size + 1;
    return { sha256: sha256(bytes), path: `${MIGRATIONS_DIR}/${name}` };
  });
}

const HEADER = /^-- industry-pack: ([a-z][a-z0-9_]*)\s*$/;

/**
 * The pack a migration names in its `-- industry-pack: <code>` header (ADR 0170), or null. The header is one of the
 * comment lines before the first statement.
 */
export function industryPackHeader(sql: string): string | null {
  for (const raw of sql.split("\n")) {
    const line = raw.trimEnd();
    if (line === "") continue;
    if (!line.startsWith("--")) return null;
    const match = HEADER.exec(line);
    if (match) return match[1] as string;
  }
  return null;
}
