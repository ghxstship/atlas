import type {
  Catalog,
  CatalogObject,
  TypeObject,
  FunctionObject,
  HelpObject,
  I18nObject,
  Kind,
  OperationObject,
  RouteObject,
  SitemapObject,
  TableObject,
} from "./catalog.ts";
import { findTerms, isOccasion, strongest, type Term } from "./terms.ts";

/**
 * The G1 classification rules. Each object gets a class (core, events or mixed), the rule that decided it (`basis`)
 * and, when mixed, its split. Rules run in order and the first that applies wins:
 * 1. the map seed (`ownership-seed.yaml`); 2. the G36 audit for enums the pl branches add;
 * 3. the object's own name; 4. the facts inside it (columns, values, literals, seed rows, nodes, strings).
 */
export type OwnerClass = "core" | "events" | "mixed";

export type Split = {
  core: string;
  events: string;
  core_values?: string[];
  events_values?: string[];
  columns?: string[];
  literals?: string[];
};

export type Entry = {
  kind: Kind;
  id: string;
  class: OwnerClass;
  basis: string;
  sources: string[];
  terms?: string[];
  split?: Split;
  dropped?: true;
  type_kind?: "composite";
};

export type SeedItem = {
  id: string;
  item: string;
  split: { core: string; events: string };
  mixed?: { tables?: string[]; types?: string[]; functions?: string[] };
  events?: { tables?: string[]; types?: string[]; functions?: string[] };
};
export type Override = { kind: Kind; id: string; class: OwnerClass; reason: string; split?: Split };
export type Seed = { version: number; items: SeedItem[]; overrides?: Override[] };

export type G36Type = {
  name: string;
  branch: string;
  class: OwnerClass;
  action: string;
  reason?: string;
  values?: string[];
  split?: { core: string[]; events: string[]; fix: string };
};
export type G36Audit = { types: G36Type[] };

/** Modules whose nodes the events pack owns (decision D6), and modules that hold both. */
export const EVENT_MODULES = new Set(["advancing", "show", "hospitality"]);
export const MIXED_MODULES = new Set(["credentials", "crew", "places", "logistics"]);
/** Gateway and Compass audiences that exist only for events. */
export const EVENT_AUDIENCES = new Set(["artist", "artist-representative", "sponsor"]);
/** v1 tags owned by the events pack, and tags that hold both. */
export const EVENT_TAGS = new Set(["Advancing", "Show", "Hospitality"]);
export const MIXED_TAGS = new Set(["Credentials", "Crew"]);
/** The event catalogs in packages/i18n/messages. */
export const EVENT_CATALOGS = new Set(["advancing.json", "show.json", "hospitality.json"]);
/** Words too common as verbs or plain English to count in prose. */
const PROSE_IGNORED = new Set([
  "show",
  "stage",
  "strike",
  "cue",
  "dock",
  "talent",
  "speaker",
  "guest",
]);

const LIST_LIMIT = 12;

function termNames(hits: Term[]): string[] {
  return [...new Set(hits.map((h) => h.term))].sort();
}

/** A value-like literal: short and not a sentence, SQL fragment or pattern. */
function valueLike(literal: string): boolean {
  return (
    literal.length > 0 &&
    literal.length <= 48 &&
    !/[%{}\n$]/.test(literal) &&
    literal.split(" ").length <= 5
  );
}

function termLiterals(lits: string[]): { literal: string; hits: Term[] }[] {
  return lits
    .filter(valueLike)
    .map((literal) => ({ literal, hits: findTerms(literal) }))
    .filter((x) => x.hits.length > 0);
}

function proseHits(text: string): Term[] {
  return findTerms(text).filter((h) => !PROSE_IGNORED.has(h.term));
}

function nameSplit(hits: Term[]): Split {
  const meanings = hits.filter((h) => h.core).map((h) => `${h.term} reads as ${h.core}`);
  return {
    core: `Neutral mechanism in core${meanings.length ? ` (${meanings.join("; ")})` : ""}.`,
    events: `The ${termNames(hits).join(", ")} wording and any event-only rows or columns go to events.`,
  };
}

function cap<T>(list: T[]): T[] {
  return list.slice(0, LIST_LIMIT);
}

function lastName(id: string): string {
  return id.slice(id.indexOf(".") + 1);
}

export type ClassifyInputs = { catalog: Catalog; seed: Seed; g36: G36Audit };

export function classify({ catalog, seed, g36 }: ClassifyInputs): Entry[] {
  const seeded = new Map<string, { item: SeedItem; cls: OwnerClass }>();
  for (const item of seed.items) {
    for (const cls of ["mixed", "events"] as const) {
      const group = item[cls];
      for (const [kind, ids] of [
        ["table", group?.tables],
        ["type", group?.types],
        ["function", group?.functions],
      ] as const) {
        for (const id of ids ?? []) {
          if (!catalog.get(kind, id))
            throw new Error(`Seed ${item.id} names ${kind} ${id}, which no source creates.`);
          seeded.set(`${kind} ${id}`, { item, cls });
        }
      }
    }
  }
  const overrides = new Map<string, Override>();
  for (const o of seed.overrides ?? []) {
    if (!catalog.get(o.kind, o.id))
      throw new Error(`Override names ${o.kind} ${o.id}, which no source creates.`);
    if (o.class === "mixed" && !o.split)
      throw new Error(`Override ${o.kind} ${o.id} is mixed and has no split.`);
    overrides.set(`${o.kind} ${o.id}`, o);
  }
  const g36ByName = new Map<string, G36Type>();
  for (const t of g36.types) if (!t.branch.includes("attempt")) g36ByName.set(t.name, t);

  const entries = new Map<string, Entry>();
  const done = (o: CatalogObject, e: Omit<Entry, "kind" | "id" | "sources">): Entry => {
    const entry: Entry = { kind: o.kind, id: o.id, sources: [...o.sources].sort(), ...e };
    if ((o.kind === "type" || o.kind === "function") && o.dropped) entry.dropped = true;
    if (o.kind === "type" && o.typeKind === "composite") entry.type_kind = "composite";
    entries.set(`${o.kind} ${o.id}`, entry);
    return entry;
  };
  const fromSeed = (o: CatalogObject): Entry | null => {
    const override = overrides.get(`${o.kind} ${o.id}`);
    if (override) {
      return done(o, {
        class: override.class,
        basis: "override",
        ...(override.split ? { split: { ...override.split } } : {}),
      });
    }
    const s = seeded.get(`${o.kind} ${o.id}`);
    if (!s) return null;
    return done(o, {
      class: s.cls,
      basis: `seed:${s.item.id}`,
      ...(s.cls === "mixed" ? { split: { ...s.item.split } } : {}),
    });
  };

  const decide = (o: CatalogObject, verdict: () => Verdict): Entry =>
    fromSeed(o) ?? done(o, verdict());

  // Types first: tables read their column types against these classes.
  for (const o of catalog.list("type") as TypeObject[]) {
    if (fromSeed(o)) continue;
    const audit = g36ByName.get(o.id);
    if (audit && !o.sources.includes("main")) {
      const e: Omit<Entry, "kind" | "id" | "sources"> = {
        class: audit.class,
        basis: `g36:${audit.action}`,
      };
      if (audit.split) {
        e.split = {
          core: `Core values: ${audit.split.core.join(", ") || "none"}.`,
          events: audit.split.fix,
          core_values: audit.split.core,
          events_values: audit.split.events,
        };
      }
      done(o, e);
      continue;
    }
    done(o, classifyType(o));
  }

  for (const o of catalog.list("table") as TableObject[]) {
    if (fromSeed(o)) continue;
    done(
      o,
      classifyTable(o, (type) => entries.get(`type ${type}`)?.class),
    );
  }

  for (const o of catalog.list("function") as FunctionObject[]) {
    if (fromSeed(o)) continue;
    done(o, classifyFunction(o));
  }

  const nodes = catalog.list("sitemap_node") as SitemapObject[];
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const nodeClass = (n: SitemapObject): Entry => {
    const have = entries.get(`sitemap_node ${n.id}`);
    if (have) return have;
    const parent = n.parent ? nodeById.get(n.parent) : undefined;
    const parentEntry = parent ? nodeClass(parent) : undefined;
    return decide(n, () => classifyNode(n, parentEntry, (id) => nodeById.get(id)));
  };
  for (const n of nodes) nodeClass(n);

  const routeIndex = new Map<string, Entry>();
  for (const n of nodes) {
    if (n.route)
      routeIndex.set(`${n.shell}:${n.route}`, entries.get(`sitemap_node ${n.id}`) as Entry);
  }
  for (const o of catalog.list("route") as RouteObject[])
    decide(o, () => classifyRoute(o, routeIndex));

  const i18n = catalog.list("i18n_file") as I18nObject[];
  for (const o of i18n.filter((f) => f.locale === "en-US")) decide(o, () => classifyI18n(o));
  for (const o of i18n.filter((f) => f.locale !== "en-US")) {
    const twin = entries.get(`i18n_file ${o.catalog}/en-US/${o.id.split("/").slice(2).join("/")}`);
    decide(o, () => (twin ? fromTwin(twin) : classifyI18n(o)));
  }

  const help = catalog.list("help_article") as HelpObject[];
  const nodeEntry = (shell: string, node: string) => entries.get(`sitemap_node ${shell}:${node}`);
  for (const o of help.filter((h) => h.locale === "en-US"))
    decide(o, () => classifyHelp(o, nodeEntry));
  for (const o of help.filter((h) => h.locale !== "en-US")) {
    const twin = entries.get(`help_article ${o.shell}:en-US/${o.id.split("/").slice(1).join("/")}`);
    decide(o, () => (twin ? fromTwin(twin) : classifyHelp(o, nodeEntry)));
  }

  for (const o of catalog.list("api_operation") as OperationObject[])
    decide(o, () => classifyOperation(o));

  return catalog.list().map((o) => entries.get(`${o.kind} ${o.id}`) as Entry);
}

type Verdict = Omit<Entry, "kind" | "id" | "sources">;

function fromTwin(twin: Entry): Verdict {
  const v: Verdict = { class: twin.class, basis: `twin:${twin.id}` };
  if (twin.terms) v.terms = twin.terms;
  if (twin.split) v.split = twin.split;
  return v;
}

function byName(id: string): Verdict | null {
  const name = lastName(id);
  if (isOccasion(name, id)) {
    return { class: "events", basis: "occasion", terms: ["event (occasion)"] };
  }
  const hits = findTerms(name);
  const s = strongest(hits);
  if (s === "events") return { class: "events", basis: "name", terms: termNames(hits) };
  if (s === "mixed")
    return { class: "mixed", basis: "name", terms: termNames(hits), split: nameSplit(hits) };
  return null;
}

export function classifyType(o: TypeObject): Verdict {
  if (o.typeKind === "composite") return byName(o.id) ?? { class: "core", basis: "composite" };
  const eventValues = o.values.filter((v) => findTerms(v).length > 0);
  const coreValues = o.values.filter((v) => !eventValues.includes(v));
  const named = byName(o.id);
  if (named?.class === "events") return named;
  if (named?.class === "mixed") {
    return {
      ...named,
      split: { ...(named.split as Split), core_values: coreValues, events_values: eventValues },
    };
  }
  if (eventValues.length === 0) return { class: "core", basis: "values" };
  const terms = termNames(eventValues.flatMap((v) => findTerms(v)));
  if (coreValues.length === 0) return { class: "events", basis: "values", terms };
  return {
    class: "mixed",
    basis: "values",
    terms,
    split: {
      core: "The type and its neutral values stay in core as a lookup domain.",
      events: "The event values become lookup rows seeded by events (rule 3, G19).",
      core_values: coreValues,
      events_values: eventValues,
    },
  };
}

export function classifyTable(
  o: TableObject,
  enumClass: (type: string) => OwnerClass | undefined,
): Verdict {
  const named = byName(o.id);
  if (named) return named;

  const eventColumns: string[] = [];
  const hits: Term[] = [];
  for (const c of o.columns) {
    const columnHits = findTerms(c.name, o.id);
    const typeClass = enumClass(c.type.replace(/\[\]$/, "")) ?? enumClass(`app.${c.type}`);
    if (isOccasion(c.name, `${o.id}.${c.name}`)) {
      eventColumns.push(`${c.name} (occasion)`);
    } else if (columnHits.length > 0) {
      eventColumns.push(c.name);
      hits.push(...columnHits);
    } else if (typeClass === "events" || typeClass === "mixed") {
      eventColumns.push(`${c.name} (${c.type}, ${typeClass} enum)`);
    }
  }
  const lits = termLiterals(o.literals);
  const seedLits = termLiterals(o.seedLiterals);
  for (const l of [...lits, ...seedLits]) hits.push(...l.hits);
  if (eventColumns.length === 0 && lits.length === 0 && seedLits.length === 0) {
    return { class: "core", basis: o.seeded ? "seed-rows" : "columns" };
  }
  const split: Split = {
    core: "The table stays in core.",
    events: [
      eventColumns.length
        ? "Event columns move to a pack extension table or become lookups (G20, G23)"
        : "",
      lits.length ? "event values in checks and defaults become lookups (G19)" : "",
      seedLits.length ? "seed rows with event values are tagged events (G21, G52)" : "",
    ]
      .filter(Boolean)
      .join("; ")
      .replace(/^./, (c) => c.toUpperCase())
      .concat("."),
  };
  if (eventColumns.length) split.columns = cap(eventColumns);
  const literalList = [...new Set([...lits, ...seedLits].map((l) => l.literal))];
  if (literalList.length) split.literals = cap(literalList);
  const basis = eventColumns.length ? "columns" : lits.length ? "checks" : "seed-rows";
  return { class: "mixed", basis, terms: termNames(hits), split };
}

export function classifyFunction(o: FunctionObject): Verdict {
  const named = byName(o.id);
  if (named) return named;
  const params = o.params.filter((p) => isOccasion(p) || findTerms(p, o.id).length > 0);
  const lits = termLiterals(o.literals).filter(
    (l) => strongest(l.hits) === "events" || /_/.test(l.literal),
  );
  if (params.length === 0 && lits.length === 0) return { class: "core", basis: "body" };
  const split: Split = {
    core: "The function stays in core.",
    events: [
      params.length ? "Event parameters move to a pack function or take neutral names" : "",
      lits.length
        ? "event literals in the body become lookup reads or pack code; released refusal and event codes stay as allowlisted wire values"
        : "",
    ]
      .filter(Boolean)
      .join("; ")
      .replace(/^./, (c) => c.toUpperCase())
      .concat("."),
  };
  if (params.length) split.columns = cap(params);
  if (lits.length) split.literals = cap(lits.map((l) => l.literal));
  return {
    class: "mixed",
    basis: params.length ? "params" : "body",
    terms: termNames([...params.flatMap((p) => findTerms(p)), ...lits.flatMap((l) => l.hits)]),
    split,
  };
}

export function effectiveModule(
  n: SitemapObject,
  lookup: (id: string) => SitemapObject | undefined,
): string | undefined {
  let cur: SitemapObject | undefined = n;
  while (cur) {
    if (cur.module) return cur.module;
    cur = cur.parent ? lookup(cur.parent) : undefined;
  }
  return undefined;
}

export function classifyNode(
  n: SitemapObject,
  parent: Entry | undefined,
  lookup: (id: string) => SitemapObject | undefined,
): Verdict {
  const module = effectiveModule(n, lookup);
  if (module && EVENT_MODULES.has(module)) return { class: "events", basis: `module:${module}` };
  if (parent?.class === "events") return { class: "events", basis: `parent:${parent.id}` };
  if (n.audiences && n.audiences.length > 0 && n.audiences.every((a) => EVENT_AUDIENCES.has(a))) {
    return { class: "events", basis: "audience" };
  }
  const hits = [
    ...findTerms(n.node),
    ...(n.route ? findTerms(n.route) : []),
    ...(n.label ? findTerms(n.label) : []),
  ];
  const s = strongest(hits);
  if (s === "events") return { class: "events", basis: "name", terms: termNames(hits) };
  if (s === "mixed")
    return { class: "mixed", basis: "name", terms: termNames(hits), split: nameSplit(hits) };
  if (module && MIXED_MODULES.has(module)) {
    return {
      class: "mixed",
      basis: `module:${module}`,
      split: {
        core: `The node stays in core under the ${module} module.`,
        events:
          "Event wording on it takes term tokens; event-only children go to the pack fragment (G16).",
      },
    };
  }
  return { class: "core", basis: module ? `module:${module}` : "name" };
}

export function classifyRoute(o: RouteObject, routeIndex: Map<string, Entry>): Verdict {
  const node = routeIndex.get(`${o.shell}:${o.route}`);
  if (node) {
    const v: Verdict = { class: node.class, basis: `node:${node.id}` };
    if (node.terms) v.terms = node.terms;
    if (node.split) v.split = node.split;
    return v;
  }
  const hits = findTerms(o.route.replace(/\{[^}]*\}/g, ""));
  const s = strongest(hits);
  if (s === "events") return { class: "events", basis: "path", terms: termNames(hits) };
  if (s === "mixed")
    return { class: "mixed", basis: "path", terms: termNames(hits), split: nameSplit(hits) };
  return { class: "core", basis: "path" };
}

export function classifyI18n(o: I18nObject): Verdict {
  const name = o.id.split("/").slice(2).join("/");
  if (o.catalog === "messages" && EVENT_CATALOGS.has(name))
    return { class: "events", basis: "event-catalog" };
  const hits = o.strings.map(proseHits).filter((h) => h.length > 0);
  if (hits.length === 0) return { class: "core", basis: "strings" };
  return {
    class: "mixed",
    basis: "strings",
    terms: termNames(hits.flat()),
    split: {
      core: `${o.strings.length - hits.length} of ${o.strings.length} strings are neutral and stay in core.`,
      events: `${hits.length} strings with event terms move to industry-packs/events/messages or take term tokens (G5).`,
    },
  };
}

export function classifyHelp(
  o: HelpObject,
  nodeEntry: (shell: string, node: string) => Entry | undefined,
): Verdict {
  const nodeClasses = o.nodes
    .map((n) => nodeEntry(o.shell, n)?.class)
    .filter((c): c is OwnerClass => !!c);
  if (nodeClasses.length > 0 && nodeClasses.every((c) => c === "events"))
    return { class: "events", basis: "nodes" };
  const hits = proseHits(o.body);
  const eventNodes = nodeClasses.filter((c) => c !== "core").length;
  if (hits.length === 0 && eventNodes === 0) return { class: "core", basis: "body" };
  const v: Verdict = {
    class: "mixed",
    basis: hits.length ? "body" : "nodes",
    split: {
      core: "The article stays in core help with neutral wording.",
      events:
        "Event passages move to industry-packs/events/help or take term tokens; the article gains industry-pack: frontmatter.",
    },
  };
  if (hits.length) v.terms = termNames(hits);
  return v;
}

export function classifyOperation(o: OperationObject): Verdict {
  if (o.tags.some((t) => EVENT_TAGS.has(t))) return { class: "events", basis: "tag" };
  const hits = [...findTerms(o.id), ...findTerms(o.path.replace(/\{[^}]*\}/g, ""))];
  const s = strongest(hits);
  if (s === "events") return { class: "events", basis: "name", terms: termNames(hits) };
  const wire = {
    core: "The operation stays in v1 unchanged; neutral display text in the docs.",
    events:
      "Its event wire names stay (wire allowlist); ownership is recorded in catalog/industry-packs.ts (G26).",
  };
  if (s === "mixed") return { class: "mixed", basis: "name", terms: termNames(hits), split: wire };
  if (o.tags.some((t) => MIXED_TAGS.has(t))) return { class: "mixed", basis: "tag", split: wire };
  return { class: "core", basis: "name" };
}
