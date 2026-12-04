import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { type Column, parseMigration } from "./sql.ts";
import {
  type HelpFact,
  type I18nFact,
  type OperationFact,
  parseHelp,
  parseI18n,
  parseOpenApi,
  parseSitemap,
  type RouteFact,
  routeOfFile,
  SHELLS,
  type SitemapNodeFact,
} from "./surfaces.ts";

/**
 * The catalog G1 classifies: every object of the eight kinds, read from one or more sources. A source is `main`
 * (the working tree) or a pl-* branch. An object created in several sources appears once, with every source.
 */
export const KINDS = [
  "table",
  "type",
  "function",
  "route",
  "sitemap_node",
  "i18n_file",
  "help_article",
  "api_operation",
] as const;
export type Kind = (typeof KINDS)[number];

export type TableObject = {
  kind: "table";
  id: string;
  sources: string[];
  migration: string;
  columns: (Column & { addedBy?: string })[];
  literals: string[];
  seeded: boolean;
  /** Literals in seed inserts into the table (outside function bodies). */
  seedLiterals: string[];
};
/** A Postgres type: an enum (values are its labels) or a composite (values are its attribute names). */
export type TypeObject = {
  kind: "type";
  id: string;
  sources: string[];
  migration: string;
  typeKind: "enum" | "composite";
  values: string[];
  dropped: boolean;
};
export type FunctionObject = {
  kind: "function";
  id: string;
  sources: string[];
  migration: string;
  params: string[];
  literals: string[];
  dropped: boolean;
};
export type RouteObject = { kind: "route"; sources: string[] } & RouteFact;
export type SitemapObject = { kind: "sitemap_node"; sources: string[] } & SitemapNodeFact;
export type I18nObject = { kind: "i18n_file"; sources: string[] } & I18nFact;
export type HelpObject = { kind: "help_article"; sources: string[] } & HelpFact;
export type OperationObject = { kind: "api_operation"; sources: string[] } & OperationFact;

export type CatalogObject =
  | TableObject
  | TypeObject
  | FunctionObject
  | RouteObject
  | SitemapObject
  | I18nObject
  | HelpObject
  | OperationObject;

/** The files one source contributes: path relative to the repository root, and its text. */
export type SourceFiles = { source: string; files: { path: string; text: () => string }[] };

export class Catalog {
  readonly objects = new Map<string, CatalogObject>();

  key(kind: Kind, id: string): string {
    return `${kind} ${id}`;
  }

  get(kind: Kind, id: string): CatalogObject | undefined {
    return this.objects.get(this.key(kind, id));
  }

  list(kind?: Kind): CatalogObject[] {
    const all = [...this.objects.values()];
    return (kind ? all.filter((o) => o.kind === kind) : all).sort((a, b) =>
      a.kind === b.kind
        ? a.id < b.id
          ? -1
          : a.id > b.id
            ? 1
            : 0
        : KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind),
    );
  }

  /**
   * Adds an object, or returns the one already there. A branch that also creates an object only a branch created
   * joins its sources; an object on main keeps `main` as its only source, whatever a branch does to it.
   */
  private put<T extends CatalogObject>(object: T): T {
    const k = this.key(object.kind, object.id);
    const have = this.objects.get(k) as T | undefined;
    if (!have) {
      this.objects.set(k, object);
      return object;
    }
    if (!have.sources.includes("main")) {
      for (const s of object.sources) if (!have.sources.includes(s)) have.sources.push(s);
    }
    return have;
  }

  /** Reads one source. Migrations are read in file-name order, so later drops and re-creates win. */
  add({ source, files }: SourceFiles): void {
    const migrations = files
      .filter((f) => /^supabase\/migrations\/[^/]+\.sql$/.test(f.path))
      .sort((a, b) => (a.path < b.path ? -1 : 1));
    const inserts = new Map<string, string[]>();
    const pendingColumns: {
      table: string;
      columns: Column[];
      literals: string[];
      migration: string;
    }[] = [];
    for (const file of migrations) {
      const migration = file.path.slice("supabase/migrations/".length);
      const facts = parseMigration(file.text());
      const created = new Set(
        facts.order.filter((o) => o.op === "create").map((o) => `${o.kind} ${o.id}`),
      );
      for (const t of facts.tables) {
        const stored = this.put<TableObject>({
          kind: "table",
          id: t.id,
          sources: [source],
          migration,
          columns: [],
          literals: [],
          seeded: false,
          seedLiterals: [],
        });
        mergeColumns(stored, t.columns, undefined);
        mergeStrings(stored.literals, t.literals);
      }
      for (const e of facts.enums) {
        const stored = this.put<TypeObject>({
          kind: "type",
          id: e.id,
          sources: [source],
          migration,
          typeKind: e.composite ? "composite" : "enum",
          values: [],
          dropped: false,
        });
        mergeStrings(stored.values, e.values);
        stored.dropped = false;
      }
      for (const f of facts.functions) {
        const stored = this.put<FunctionObject>({
          kind: "function",
          id: f.id,
          sources: [source],
          migration,
          params: [],
          literals: [],
          dropped: false,
        });
        mergeStrings(stored.params, f.params);
        mergeStrings(stored.literals, f.literals);
        stored.dropped = false;
      }
      for (const e of facts.enumValueAdds) {
        const stored = this.get("type", e.id);
        if (stored?.kind === "type") mergeStrings(stored.values, e.values);
      }
      for (const add of facts.columnAdds) pendingColumns.push({ ...add, migration });
      for (const d of facts.order.filter((o) => o.op === "drop")) {
        if (created.has(`${d.kind} ${d.id}`)) continue;
        const stored = this.get(d.kind, d.id);
        if (stored && (stored.kind === "type" || stored.kind === "function")) stored.dropped = true;
      }
      for (const i of facts.inserts) {
        const have = inserts.get(i.table) ?? [];
        inserts.set(i.table, have);
        mergeStrings(have, i.literals);
      }
    }
    for (const add of pendingColumns) {
      const stored = this.get("table", add.table);
      if (stored?.kind !== "table") continue;
      mergeColumns(stored, add.columns, source === "main" ? undefined : source);
      mergeStrings(stored.literals, add.literals);
    }
    for (const [id, lits] of inserts) {
      const stored = this.get("table", id);
      if (stored?.kind !== "table") continue;
      stored.seeded = true;
      mergeStrings(stored.seedLiterals, lits);
    }

    for (const file of files) {
      const p = file.path;
      const sitemap = /^apps\/(atlas|gateway|compass|console)\/ia\/sitemap\.yaml$/.exec(p);
      if (sitemap) {
        for (const n of parseSitemap(sitemap[1] as (typeof SHELLS)[number], file.text())) {
          this.put<SitemapObject>({ kind: "sitemap_node", sources: [source], ...n });
        }
        continue;
      }
      const route = routeOfFile(p);
      if (route) {
        this.put<RouteObject>({ kind: "route", sources: [source], ...route });
        continue;
      }
      if (p.startsWith("packages/i18n/")) {
        const i18n = parseI18n(p, file.text());
        if (i18n) this.put<I18nObject>({ kind: "i18n_file", sources: [source], ...i18n });
        continue;
      }
      if (/^apps\/[a-z]+\/help\/articles\//.test(p)) {
        const help = parseHelp(p, file.text());
        if (help) this.put<HelpObject>({ kind: "help_article", sources: [source], ...help });
        continue;
      }
      if (p === OPENAPI_PATH) {
        for (const op of parseOpenApi(file.text())) {
          this.put<OperationObject>({ kind: "api_operation", sources: [source], ...op });
        }
      }
    }
  }
}

export const OPENAPI_PATH = "packages/api/openapi/v1.json";

function mergeStrings(into: string[], from: string[]): void {
  const have = new Set(into);
  for (const s of from) {
    if (!have.has(s)) {
      into.push(s);
      have.add(s);
    }
  }
}

function mergeColumns(table: TableObject, columns: Column[], addedBy: string | undefined): void {
  const have = new Set(table.columns.map((c) => c.name));
  for (const c of columns) {
    if (have.has(c.name)) continue;
    table.columns.push(addedBy ? { ...c, addedBy } : { ...c });
    have.add(c.name);
  }
}

/** True for a path G1 reads: migrations, sitemaps, routes, i18n files, help articles and the v1 document. */
export function isCatalogPath(path: string): boolean {
  return (
    /^supabase\/migrations\/[^/]+\.sql$/.test(path) ||
    /^apps\/(atlas|gateway|compass|console)\/ia\/sitemap\.yaml$/.test(path) ||
    routeOfFile(path) !== null ||
    /^packages\/i18n\/(messages|ui|canon)\/[a-z]{2}-[A-Z]{2}\/.+\.json$/.test(path) ||
    /^apps\/(atlas|gateway|compass|console)\/help\/articles\/[^/]+\/.+\.mdx?$/.test(path) ||
    path === OPENAPI_PATH
  );
}

const ROOTS = [
  "supabase/migrations",
  "packages/i18n",
  "packages/api/openapi",
  ...SHELLS.map((s) => `apps/${s}`),
];
const SKIP = new Set(["node_modules", ".next", ".expo", "dist", "coverage", ".turbo"]);

/** The catalog files in a working tree. */
export function treeFiles(repoRoot: string, source = "main"): SourceFiles {
  const files: SourceFiles["files"] = [];
  const walk = (dir: string) => {
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of entries) {
      if (SKIP.has(name)) continue;
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else {
        const path = relative(repoRoot, full).split("\\").join("/");
        if (isCatalogPath(path)) files.push({ path, text: () => readFileSync(full, "utf8") });
      }
    }
  };
  for (const root of ROOTS) walk(join(repoRoot, root));
  return { source, files };
}
