import { KINDS, type Kind } from "./catalog.ts";
import type { Entry, OwnerClass } from "./classify.ts";

/** Renders `packages/schemas/ownership.yaml` from the classified entries. */
export const OWNERSHIP_PATH = "packages/schemas/ownership.yaml";
export const SEED_PATH = "packages/schemas/industry-pack-boundary/ownership-seed.yaml";
export const G36_PATH = "packages/schemas/industry-pack-boundary/pl-enum-audit.yaml";

export type Basis = {
  origin_main: string;
  main: string;
  branches: Record<string, string>;
  excluded_branches: Record<string, string>;
};

export type Counts = {
  total: number;
  by_class: Record<OwnerClass, number>;
  by_kind: Record<Kind, Record<OwnerClass | "total", number>>;
  from_branches: Record<Kind, number>;
  dropped: number;
};

const CLASSES: OwnerClass[] = ["core", "events", "mixed"];

export function countEntries(entries: Entry[]): Counts {
  const zero = () => ({ total: 0, core: 0, events: 0, mixed: 0 });
  const by_kind = Object.fromEntries(KINDS.map((k) => [k, zero()])) as Counts["by_kind"];
  const from_branches = Object.fromEntries(KINDS.map((k) => [k, 0])) as Counts["from_branches"];
  const by_class = { core: 0, events: 0, mixed: 0 };
  let dropped = 0;
  for (const e of entries) {
    by_kind[e.kind].total++;
    by_kind[e.kind][e.class]++;
    by_class[e.class]++;
    if (!e.sources.includes("main")) from_branches[e.kind]++;
    if (e.dropped) dropped++;
  }
  return { total: entries.length, by_class, by_kind, from_branches, dropped };
}

const RESERVED = /^(true|false|null|yes|no|on|off|y|n|~)$/i;

/** A YAML scalar: plain when safe in both block and flow context, else a JSON (double-quoted) string. */
export function scalar(value: string | number): string {
  if (typeof value === "number") return String(value);
  if (/^[A-Za-z_][A-Za-z0-9_./-]*$/.test(value) && !RESERVED.test(value)) return value;
  return JSON.stringify(value);
}

function list(values: string[]): string {
  return `[${values.map(scalar).join(", ")}]`;
}

function renderEntry(e: Entry): string[] {
  const simple =
    !e.split &&
    !e.terms &&
    !e.dropped &&
    !e.type_kind &&
    e.sources.length === 1 &&
    e.sources[0] === "main";
  if (simple)
    return [`    - { id: ${scalar(e.id)}, class: ${e.class}, basis: ${scalar(e.basis)} }`];
  const lines = [
    `    - id: ${scalar(e.id)}`,
    `      class: ${e.class}`,
    `      basis: ${scalar(e.basis)}`,
  ];
  if (!(e.sources.length === 1 && e.sources[0] === "main"))
    lines.push(`      sources: ${list(e.sources)}`);
  if (e.type_kind) lines.push(`      type_kind: ${e.type_kind}`);
  if (e.dropped) lines.push(`      dropped: true`);
  if (e.terms) lines.push(`      terms: ${list(e.terms)}`);
  if (e.split) {
    lines.push(`      split:`);
    lines.push(`        core: ${scalar(e.split.core)}`);
    lines.push(`        events: ${scalar(e.split.events)}`);
    for (const key of ["core_values", "events_values", "columns", "literals"] as const) {
      const v = e.split[key];
      if (v) lines.push(`        ${key}: ${list(v)}`);
    }
  }
  return lines;
}

export function renderOwnership(entries: Entry[], basis: Basis, readOn: string): string {
  const counts = countEntries(entries);
  const out: string[] = [
    "# G1: the ownership register (release 6.0 plan, ADR 0170). Generated; do not edit by hand.",
    "# Regenerate with `pnpm --filter @xos/schemas generate:ownership` (needs the local pl-* branches).",
    "# Each object is core, events or mixed. `basis` names the rule that decided it (see",
    "# packages/schemas/src/ownership/classify.ts); a mixed object carries its split.",
    "version: 1",
    "package: G1",
    `read_on: ${scalar(readOn)}`,
    "inputs:",
    `  seed: ${SEED_PATH}`,
    `  g36: ${G36_PATH}`,
    "basis:",
    `  origin_main: ${scalar(basis.origin_main)}`,
    `  main: ${scalar(basis.main)}`,
    "  branches:",
    ...Object.entries(basis.branches)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([b, sha]) => `    ${b}: ${JSON.stringify(sha)}`),
    "  excluded_branches:",
    ...Object.entries(basis.excluded_branches)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([b, why]) => `    ${b}: ${scalar(why)}`),
    "counts:",
    `  total: ${counts.total}`,
    `  dropped: ${counts.dropped}`,
    "  by_class:",
    ...CLASSES.map((c) => `    ${c}: ${counts.by_class[c]}`),
    "  by_kind:",
    ...KINDS.map(
      (k) =>
        `    ${k}: { total: ${counts.by_kind[k].total}, core: ${counts.by_kind[k].core}, events: ${counts.by_kind[k].events}, mixed: ${counts.by_kind[k].mixed} }`,
    ),
    "  from_branches:",
    ...KINDS.map((k) => `    ${k}: ${counts.from_branches[k]}`),
    "objects:",
  ];
  for (const kind of KINDS) {
    const group = entries.filter((e) => e.kind === kind);
    if (group.length === 0) {
      out.push(`  ${kind}: []`);
      continue;
    }
    out.push(`  ${kind}:`);
    for (const e of group) out.push(...renderEntry(e));
  }
  return `${out.join("\n")}\n`;
}
