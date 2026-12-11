/**
 * G36: the PL enum and literal audit (release 6.0 plan, ADR 0170). Scans what the local `pl-*`
 * branches add in `supabase/migrations` and builds packages/schemas/industry-pack-boundary/
 * pl-enum-audit.yaml. The scan reads each branch at the commit that packages/schemas/ownership.yaml
 * records under `basis`, diffed against the `origin_main` commit recorded there, so G1 and G36 read
 * one basis. The rules are the ones the audit's `method` states:
 *
 * - Types: every `create type` statement in a migration the branch adds.
 * - Added enum values: every added `alter type ... add value '...'` line.
 * - Literals: every single-quoted value of 40 characters or fewer on an added line, outside comments
 *   and COMMENT ON, without a dot and not a snake_case identifier, that matches an event term. The
 *   99_notification_kind_seed files are skipped.
 *
 * The scan finds the facts (branch, migration, line, values, sites). The class, action, reason and
 * split of each item are reviewed data, carried over from the committed audit by name (types), by
 * type and value (added values) and by branch and value (literals). An item the audit has not
 * classified yet stops the scan, so a person classifies it.
 */

/** The commits a scan reads: the base, each live branch and the branches counted apart. */
export interface AuditBasis {
  readonly origin_main: string;
  readonly branches: Readonly<Record<string, string>>;
  /** Attempt branches, read but counted apart (ownership.yaml leaves them out). */
  readonly excluded_branches: Readonly<Record<string, string>>;
}

export interface FoundType {
  readonly branch: string;
  readonly file: string;
  readonly line: number;
  readonly name: string | null;
  readonly kind: "enum" | "composite" | "other";
  readonly values: readonly string[];
}

export interface FoundAlter {
  readonly branch: string;
  readonly file: string;
  readonly line: number;
  readonly type: string;
  readonly value: string;
}

export interface FoundLiteral {
  readonly branch: string;
  readonly file: string;
  readonly line: number;
  readonly value: string;
}

/** The event terms of the literal rule (method, second item). */
export const LITERAL_TERM =
  /\b(artists?|sponsors?|speakers?|guests?|talent|performers?|promoters?|show ?days?|shows?|venues?|crew|riders?|advance( packet)?|run of show|day sheet|beo|catering|load.?(in|out)|settlement|stage|showcaller|tour( book)?|headliner|backstage|hospitality|festival|concert|attendees?)\b/i;

const QUOTED = /'((?:[^']|'')*)'/g;

function quoted(text: string): string[] {
  return [...text.matchAll(QUOTED)].map((m) => m[1] ?? "");
}

/** The last path part of a diff or repository path. */
function baseName(path: string): string {
  return path.split("/").at(-1) ?? path;
}

/** Every `create type` statement of one migration file, with the line it starts on. */
export function scanCreateTypes(branch: string, path: string, text: string): FoundType[] {
  const lines = text.split("\n");
  const found: FoundType[] = [];
  lines.forEach((line, i) => {
    if (!/create\s+type/i.test(line)) return;
    const statement: string[] = [];
    for (let j = i; j < lines.length; j += 1) {
      statement.push(lines[j] ?? "");
      if ((lines[j] ?? "").includes(";")) break;
    }
    const stmt = statement.map((l) => l.trim()).join(" ");
    const m = /create\s+type\s+([\w.]+)\s+as\s+(enum|\()/i.exec(stmt);
    const kind = m ? ((m[2] ?? "").toLowerCase() === "enum" ? "enum" : "composite") : "other";
    found.push({
      branch,
      file: baseName(path),
      line: i + 1,
      name: m?.[1] ?? null,
      kind,
      values: kind === "enum" ? quoted(stmt) : [],
    });
  });
  return found;
}

/** The added lines of a unified diff, each with its file and its line in the new file. */
export function addedLines(diff: string): Array<{ file: string; line: number; text: string }> {
  const out: Array<{ file: string; line: number; text: string }> = [];
  let file = "";
  let line = 0;
  for (const raw of diff.split("\n")) {
    if (raw.startsWith("+++ ")) {
      file = baseName(raw.slice(6));
      continue;
    }
    if (raw.startsWith("@@")) {
      line = Number(/\+(\d+)/.exec(raw)?.[1] ?? "1") - 1;
      continue;
    }
    if (raw.startsWith("-")) continue;
    line += 1;
    if (raw.startsWith("+")) out.push({ file, line, text: raw.slice(1) });
  }
  return out;
}

/** The `alter type ... add value` lines a branch diff adds. */
export function scanAlters(branch: string, diff: string): FoundAlter[] {
  const out: FoundAlter[] = [];
  for (const { file, line, text } of addedLines(diff)) {
    const m = /^\s*alter type ([\w.]+) add value (?:if not exists )?'([^']+)'/i.exec(text);
    if (m) out.push({ branch, file, line, type: m[1] ?? "", value: m[2] ?? "" });
  }
  return out;
}

/** Whether a quoted value is left out of the literal rule: long, dotted or a snake_case identifier. */
function skippedLiteral(value: string): boolean {
  return (
    value.length > 40 || value.includes(".") || (/^[a-z0-9_]+$/.test(value) && value.includes("_"))
  );
}

/** The quoted event literals a branch diff adds (method, second item). */
export function scanLiterals(branch: string, diff: string): FoundLiteral[] {
  const out: FoundLiteral[] = [];
  for (const { file, line, text } of addedLines(diff)) {
    if (/^\s*--/.test(text)) continue;
    const code = text.replace(/--[^']*$/, "");
    if (/comment on/i.test(code)) continue;
    if (file.includes("99_notification_kind_seed")) continue;
    for (const value of quoted(code)) {
      if (skippedLiteral(value)) continue;
      if (LITERAL_TERM.test(value)) out.push({ branch, file, line, value });
    }
  }
  return out;
}

export type OwnerClass = "core" | "events" | "mixed";

export interface AuditType {
  readonly name: string;
  readonly branch: string;
  readonly migration: string;
  readonly line: number;
  readonly type_kind: string;
  readonly values?: readonly string[];
  readonly class: OwnerClass;
  readonly action: string;
  readonly reason: string;
  readonly split?: { readonly core: string[]; readonly events: string[]; readonly fix: string };
  readonly migration_header: string;
  readonly note?: string;
}

export interface AuditAlter {
  readonly type: string;
  readonly value: string;
  readonly branch: string;
  readonly migration: string;
  readonly line: number;
  readonly class: OwnerClass;
  readonly reason: string;
  readonly g19_converted_domain?: boolean;
}

export interface AuditLiteral {
  readonly branch: string;
  readonly value: string;
  readonly class: OwnerClass;
  readonly reason: string;
  readonly sites: readonly string[];
  readonly fix?: string;
  readonly covered_by_type?: string;
}

export interface Audit {
  readonly version: 1;
  readonly package: "G36";
  readonly read_on: string;
  readonly basis: AuditBasis;
  readonly method: readonly string[];
  readonly counts: Record<string, unknown>;
  readonly reconciliation: readonly string[];
  readonly feeds: Record<string, string>;
  readonly types: readonly AuditType[];
  readonly alter_type_add_value: readonly AuditAlter[];
  readonly literals: readonly AuditLiteral[];
}

/** What one scan found on every branch of the basis, in branch order. */
export interface ScanFacts {
  readonly types: readonly FoundType[];
  readonly alters: readonly FoundAlter[];
  readonly literals: readonly FoundLiteral[];
  /** The first-line `-- industry-pack:` header of each migration, by `branch file`. */
  readonly headers: ReadonlyMap<string, string | null>;
}

/** PL47 is an events package (speakers, prompter, showcaller, speaker books): each literal is events. */
const PL47_REASON = "PL47 is an events package (speakers, prompter, showcaller, speaker books).";
const ATTEMPT_NOTE =
  "Attempt branch only; not counted in the 128. The live branch pl-49-shift-offer-waves does not create this type.";

const isAttempt = (branch: string): boolean => branch.includes("-attempt-");

function sortedCounts(values: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const v of [...values].sort()) counts[v] = (counts[v] ?? 0) + 1;
  return counts;
}

/**
 * The audit from a scan, with the classes of the previous audit. Throws, listing every item, when the
 * scan finds a type, added value or literal the previous audit does not classify.
 */
export function buildAudit(
  facts: ScanFacts,
  previous: Audit,
  basis: AuditBasis,
  readOn: string,
): Audit {
  const missing: string[] = [];
  const typeClass = new Map(previous.types.map((t) => [t.name, t]));
  const alterClass = new Map(previous.alter_type_add_value.map((a) => [`${a.type}|${a.value}`, a]));
  const literalClass = new Map(previous.literals.map((l) => [`${l.branch}|${l.value}`, l]));

  const types: AuditType[] = [];
  for (const t of facts.types) {
    const known = t.name === null ? undefined : typeClass.get(t.name);
    if (!known || t.name === null) {
      missing.push(`type ${t.name ?? "(unparsed)"} on ${t.branch} ${t.file}:${t.line}`);
      continue;
    }
    types.push({
      name: t.name,
      branch: t.branch,
      migration: t.file,
      line: t.line,
      type_kind: t.kind,
      ...(t.kind === "enum" ? { values: t.values } : {}),
      class: known.class,
      action: known.action,
      reason: known.reason,
      ...(known.split ? { split: known.split } : {}),
      migration_header: facts.headers.get(`${t.branch} ${t.file}`) ?? "none",
      ...(isAttempt(t.branch) ? { note: known.note ?? ATTEMPT_NOTE } : {}),
    });
  }

  const alters: AuditAlter[] = [];
  for (const a of facts.alters) {
    const known = alterClass.get(`${a.type}|${a.value}`);
    if (!known) {
      missing.push(`added value ${a.type} '${a.value}' on ${a.branch} ${a.file}:${a.line}`);
      continue;
    }
    alters.push({
      type: a.type,
      value: a.value,
      branch: a.branch,
      migration: a.file,
      line: a.line,
      class: known.class,
      reason: known.reason,
      ...(known.g19_converted_domain ? { g19_converted_domain: true } : {}),
    });
  }

  const groups = new Map<string, { branch: string; value: string; sites: string[] }>();
  for (const l of facts.literals) {
    const key = `${l.branch}|${l.value}`;
    const group = groups.get(key) ?? { branch: l.branch, value: l.value, sites: [] };
    group.sites.push(`${l.file}:${l.line}`);
    groups.set(key, group);
  }
  const literals: AuditLiteral[] = [];
  for (const [key, g] of groups) {
    const known = literalClass.get(key);
    const pl47 = g.branch.startsWith("pl-47-");
    if (!known && !pl47) {
      missing.push(`literal '${g.value}' on ${g.branch} (${g.sites.join(", ")})`);
      continue;
    }
    literals.push({
      branch: g.branch,
      value: g.value,
      class: known?.class ?? "events",
      reason: known?.reason ?? PL47_REASON,
      sites: g.sites,
      ...(known?.fix ? { fix: known.fix } : {}),
      ...(known?.covered_by_type ? { covered_by_type: known.covered_by_type } : {}),
    });
  }

  if (missing.length > 0) {
    throw new Error(
      `pl-enum-audit: ${missing.length} item(s) are not classified yet; classify them in the audit first:\n  ${missing.join("\n  ")}`,
    );
  }

  const live = types.filter((t) => !isAttempt(t.branch));
  return {
    version: 1,
    package: "G36",
    read_on: readOn,
    basis,
    method: previous.method,
    counts: {
      create_type_lines: live.length,
      create_type_lines_on_attempt_branch: types.length - live.length,
      create_type_by_class: sortedCounts(live.map((t) => t.class)),
      create_type_by_action: sortedCounts(live.map((t) => t.action)),
      alter_type_add_value_lines: alters.length,
      literal_groups: literals.length,
      literal_groups_by_class: sortedCounts(literals.map((l) => l.class)),
      literal_sites: literals.reduce((n, l) => n + l.sites.length, 0),
    },
    reconciliation: previous.reconciliation,
    feeds: previous.feeds,
    types,
    alter_type_add_value: alters,
    literals,
  };
}

/**
 * Whether the audit reads the basis ownership.yaml records: the same base commit, the same live
 * branches at the same commits, and as attempt branches exactly the ones ownership.yaml excludes.
 * Returns the differences, empty when the two agree.
 */
export function basisDifferences(
  audit: AuditBasis,
  ownership: {
    readonly origin_main: string;
    readonly branches: Readonly<Record<string, string>>;
    readonly excluded_branches?: Readonly<Record<string, string>>;
  },
): string[] {
  const out: string[] = [];
  if (String(audit.origin_main) !== String(ownership.origin_main)) {
    out.push(`origin_main: audit ${audit.origin_main}, ownership ${ownership.origin_main}`);
  }
  const names = new Set([...Object.keys(audit.branches), ...Object.keys(ownership.branches)]);
  for (const name of [...names].sort()) {
    const a = audit.branches[name];
    const o = ownership.branches[name];
    if (String(a) !== String(o))
      out.push(`${name}: audit ${a ?? "missing"}, ownership ${o ?? "missing"}`);
  }
  const excluded = Object.keys(ownership.excluded_branches ?? {}).sort();
  const auditExcluded = Object.keys(audit.excluded_branches ?? {}).sort();
  if (excluded.join(",") !== auditExcluded.join(",")) {
    out.push(
      `excluded branches: audit ${auditExcluded.join(", ")}, ownership ${excluded.join(", ")}`,
    );
  }
  return out;
}
