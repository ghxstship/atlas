import { parse } from "yaml";

/** Readers for the non-database catalogs G1 registers: sitemaps, routes, i18n files, help articles and v1. */

export const SHELLS = ["atlas", "gateway", "compass", "console"] as const;
export type Shell = (typeof SHELLS)[number];

export type SitemapNodeFact = {
  id: string;
  shell: Shell;
  node: string;
  nodeKind: string;
  parent?: string;
  route?: string;
  module?: string;
  label?: string;
  /** Audiences that see the node, when the sitemap restricts them. */
  audiences?: string[];
};

type RawNode = {
  id?: string;
  kind?: string;
  route?: string;
  module?: string;
  label?: string;
  visibility?: Record<string, unknown>;
  children?: RawNode[];
};

/** Every node in a sitemap's `nodes` tree, plus Compass content blocks, keyed `<shell>:<node id>`. */
export function parseSitemap(shell: Shell, text: string): SitemapNodeFact[] {
  const doc = parse(text) as {
    nodes?: RawNode[];
    contentBlocks?: { id: string; label?: string }[];
  };
  const out: SitemapNodeFact[] = [];
  const walk = (nodes: RawNode[] | undefined, parent: string | undefined) => {
    for (const n of nodes ?? []) {
      if (typeof n.id !== "string") continue;
      const fact: SitemapNodeFact = {
        id: `${shell}:${n.id}`,
        shell,
        node: n.id,
        nodeKind: n.kind ?? "item",
      };
      if (parent !== undefined) fact.parent = `${shell}:${parent}`;
      if (n.route !== undefined) fact.route = n.route;
      if (n.module !== undefined) fact.module = n.module;
      if (n.label !== undefined) fact.label = n.label;
      if (n.visibility && typeof n.visibility === "object")
        fact.audiences = Object.keys(n.visibility);
      out.push(fact);
      walk(n.children, n.id);
    }
  };
  walk(doc.nodes, undefined);
  for (const block of doc.contentBlocks ?? []) {
    const fact: SitemapNodeFact = {
      id: `${shell}:block:${block.id}`,
      shell,
      node: `block:${block.id}`,
      nodeKind: "content-block",
    };
    if (block.label !== undefined) fact.label = block.label;
    out.push(fact);
  }
  return out;
}

export type RouteFact = { id: string; shell: Shell; file: string; route: string };

/**
 * The route a page file serves. Next.js pages (`page.tsx`) and Expo Router screens (every `.tsx` under
 * `apps/compass/app` except layouts and `+` files). Route groups drop out; `[param]` becomes `{param}`.
 */
export function routeOfFile(file: string): RouteFact | null {
  const m = /^apps\/(atlas|gateway|compass|console)\/app\/(.*)$/.exec(file);
  if (!m) return null;
  const shell = m[1] as Shell;
  let rest = m[2] ?? "";
  if (shell === "compass") {
    if (!rest.endsWith(".tsx")) return null;
    const base = rest.split("/").at(-1) ?? "";
    if (base.startsWith("_") || base.startsWith("+")) return null;
    rest = rest.slice(0, -".tsx".length);
    if (rest === "index" || rest.endsWith("/index")) rest = rest.slice(0, -"index".length);
  } else {
    if (rest !== "page.tsx" && !rest.endsWith("/page.tsx")) return null;
    rest = rest.slice(0, -"page.tsx".length);
  }
  const segments = rest
    .split("/")
    .filter(Boolean)
    .filter((s) => !(s.startsWith("(") && s.endsWith(")")))
    .map((s) =>
      s.replace(
        /^\[\[?(\.\.\.)?([^\]]+)\]\]?$/,
        (_, dots: string | undefined, p: string) => `{${dots ?? ""}${p}}`,
      ),
    );
  const route = `/${segments.join("/")}`;
  return { id: `${shell}:${route}`, shell, file, route };
}

export type HelpFact = {
  id: string;
  shell: Shell;
  locale: string;
  file: string;
  nodes: string[];
  body: string;
};

/** A help article: `apps/<shell>/help/articles/<locale>/<name>.md` with `nodes:` in its frontmatter. */
export function parseHelp(file: string, text: string): HelpFact | null {
  const m = /^apps\/(atlas|gateway|compass|console)\/help\/articles\/([^/]+)\/(.+\.mdx?)$/.exec(
    file,
  );
  if (!m) return null;
  const fm = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  let nodes: string[] = [];
  let body = text;
  if (fm) {
    const front = parse(fm[1] ?? "") as { nodes?: unknown } | null;
    if (Array.isArray(front?.nodes)) nodes = front.nodes.map(String);
    body = fm[2] ?? "";
  }
  const [, shell = "", locale = "", name = ""] = m;
  return { id: `${shell}:${locale}/${name}`, shell: shell as Shell, locale, file, nodes, body };
}

export type I18nFact = {
  id: string;
  catalog: string;
  locale: string;
  file: string;
  strings: string[];
};

/** An i18n catalog file under `packages/i18n/{messages,ui,canon}/<locale>/<name>.json`, with its string values. */
export function parseI18n(file: string, text: string): I18nFact | null {
  const m = /^packages\/i18n\/(messages|ui|canon)\/([a-z]{2}-[A-Z]{2})\/(.+\.json)$/.exec(file);
  if (!m) return null;
  const strings: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") strings.push(v);
    else if (v && typeof v === "object") for (const x of Object.values(v)) walk(x);
  };
  walk(JSON.parse(text));
  const [, catalog = "", locale = "", name = ""] = m;
  return { id: `${catalog}/${locale}/${name}`, catalog, locale, file, strings };
}

export type OperationFact = { id: string; method: string; path: string; tags: string[] };

const METHODS = new Set(["get", "put", "post", "delete", "patch", "head", "options", "trace"]);

/** Every operation in an OpenAPI document, keyed by operationId (or `METHOD path` when it has none). */
export function parseOpenApi(text: string): OperationFact[] {
  const doc = JSON.parse(text) as { paths?: Record<string, Record<string, unknown>> };
  const out: OperationFact[] = [];
  for (const [path, item] of Object.entries(doc.paths ?? {})) {
    for (const [method, op] of Object.entries(item)) {
      if (!METHODS.has(method) || !op || typeof op !== "object") continue;
      const o = op as { operationId?: string; tags?: string[] };
      out.push({
        id: o.operationId ?? `${method.toUpperCase()} ${path}`,
        method,
        path,
        tags: o.tags ?? [],
      });
    }
  }
  return out;
}
