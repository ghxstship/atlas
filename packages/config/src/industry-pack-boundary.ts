/**
 * Gate B1, `pnpm lint:industry-pack-boundary` (ADR 0170, release 6.0 plan section 4.2, work package
 * G6). Scans core source for the terms of packages/schemas/industry-pack-boundary/terms.yaml, the
 * occasion rule for "event" and the naming rule for "pack", outside the names of wire-allowlist.yaml.
 *
 * Core is every `packages/*` workspace, the four apps, `canon/import`, `supabase/functions` (with
 * `_vendor`), `supabase/seeds`, the email templates in `supabase/templates` and every migration
 * numbered above 904190999. That covers the i18n catalogs, help, email, sitemaps and the
 * `packages/schemas` registries, which all live there.
 *
 * Each file is cut into tokens: names (identifiers, keys, paths), string literals and text. A token
 * counts once per rule it breaks. The gate runs in report mode with a ratchet (see
 * ./industry-pack-boundary-ratchet.ts).
 *
 * Wire names (wire-allowlist.yaml) are exempt only on the v1 surface ({@link isV1Surface}). Anywhere
 * else a token that references a frozen v1 name is counted under {@link WIRE_REFERENCE_RULE}, once per
 * term it carries, and a token that merely shares a wire name's spelling is counted under its term
 * rule (see {@link isWireReference}). wire_reference is ratcheted like every rule but is left out of
 * the 6.0 target of zero, because frozen v1 names stay (ADR 0170 rule 1).
 */
import ts from "typescript";
import {
  isCodeForm,
  isLegacyPackName,
  isOccasionName,
  localeOfPath,
  namingHits,
  OCCASION_RULE,
  occasionTextHits,
  termHits,
  toSnakeName,
  wireNames,
  wireValues,
  type TermRegistry,
  type TextPlace,
  type WireAllowlist,
} from "../../schemas/src/industry-pack-boundary/index.ts";

/** A name (identifier, key, path), a string literal, or text (catalog value, help, email, JSX). */
export type TokenKind = "name" | "string" | "text";

export interface Token {
  readonly kind: TokenKind;
  readonly value: string;
  /** 1-based line, or 0 when the format has no lines worth reporting (JSON). */
  readonly line: number;
  /** The key path of a JSON value, used for the per-key allowlists. */
  readonly key?: string;
  /**
   * An identifier bound by an import from `@xos/api` or `@xos/sdk-*` (the binding and each use of it
   * in the file), so a v1 schema or SDK name it carries is a wire reference.
   */
  readonly wireImport?: boolean;
}

/** Which "text scope" of the occasion rule a file belongs to (terms.yaml `text_scope`). */
export type TextScope = "core_catalogs" | "help" | "email";

export interface Finding {
  readonly file: string;
  readonly line: number;
  readonly rule: string;
  readonly match: string;
  readonly token: string;
  /** For a {@link WIRE_REFERENCE_RULE} finding, the term rule the wire name carries. */
  readonly term?: string;
}

/**
 * The rule of a token off the v1 surface that references a name frozen in API v1 (a column, path,
 * permission code, module code, v1 code value, operationId, or a v1 schema or SDK name imported from
 * `@xos/api` or `@xos/sdk-*`). It counts once per term the name carries. It is ratcheted like every
 * other rule, so it can only go down, but it is not part of the 6.0 target of zero: frozen v1 names
 * stay (ADR 0170 rule 1, plan section 4.1 point 2).
 */
export const WIRE_REFERENCE_RULE = "wire_reference";

/** Rules the 6.0 tag does not require at zero (plan section 4.2, B1). */
export const ZERO_TARGET_EXCLUDED: ReadonlySet<string> = new Set([WIRE_REFERENCE_RULE]);

/** The roots of core (plan section 4.1, point 1, and gate B1). */
export const CORE_ROOTS: readonly string[] = [
  "packages/",
  "apps/atlas/",
  "apps/gateway/",
  "apps/compass/",
  "apps/console/",
  "canon/import/",
  "supabase/functions/",
  "supabase/seeds/",
  "supabase/templates/",
];

/** Migrations above this number are new and in scope (plan section 4.2, B9). */
export const LAST_RELEASED_MIGRATION = 904190999;

/**
 * Paths inside core that the gate does not scan, each with the reason. The boundary's own definition
 * and its tests hold the terms on purpose; the events term values belong to the events pack.
 */
export const EXEMPT_PATHS: ReadonlyArray<{ readonly pattern: RegExp; readonly reason: string }> = [
  {
    pattern: /^packages\/schemas\/industry-pack-boundary\//,
    reason:
      "The definition of the boundary: terms.yaml, wire-allowlist.yaml, baseline.json, ownership-seed.yaml and pl-enum-audit.yaml.",
  },
  {
    pattern:
      /^packages\/schemas\/(industry-pack-boundary\/pl-enum-audit\.yaml|test\/industry-pack-boundary\/pl-enum-audit\.test\.ts)$/,
    reason: "The audit of the post-launch enum values, which quotes the values it audits.",
  },
  {
    pattern: /^packages\/schemas\/ownership\.yaml$/,
    reason:
      "The G1 register of every object by its name today; it lists the old names on purpose, and each object is counted where it is defined.",
  },
  {
    pattern: /^packages\/schemas\/(src|test)\/industry-pack-boundary\//,
    reason: "The loader and tests of the boundary definition.",
  },
  {
    pattern: /^packages\/config\/(src|test)\/industry-pack-boundary[-./]/,
    reason: "This gate, its tests and its fixtures.",
  },
  {
    pattern: /^packages\/i18n\/terms\/events\//,
    reason: "The events term values, owned by the events pack (plan section 3.4).",
  },
  {
    pattern: /^packages\/i18n\/test\/industry-pack-terms\.test\.ts$/,
    reason: "The term file tests of G2, which name the events values on purpose.",
  },
];

const CODE_EXTENSIONS = new Set(["ts", "tsx", "js", "jsx", "mjs", "cjs", "mts", "cts"]);
const GENERIC_EXTENSIONS: Readonly<Record<string, GenericSyntax>> = {
  py: { lineComments: ["#"], blockComments: false, tripleQuotes: true },
  sh: { lineComments: ["#"], blockComments: false, tripleQuotes: false },
  swift: { lineComments: ["//"], blockComments: true, tripleQuotes: true },
  strings: { lineComments: ["//"], blockComments: true, tripleQuotes: false },
};
const LINE_EXTENSIONS = new Set(["txt", "csv"]);

/** File extensions the gate reads. Everything else (images, styles, plists) is skipped. */
export const SCANNED_EXTENSIONS: ReadonlySet<string> = new Set([
  ...CODE_EXTENSIONS,
  ...Object.keys(GENERIC_EXTENSIONS),
  ...LINE_EXTENSIONS,
  "json",
  "yaml",
  "yml",
  "sql",
  "md",
  "mdx",
  "html",
]);

function extensionOf(path: string): string {
  const base = path.split("/").at(-1) ?? path;
  const dot = base.lastIndexOf(".");
  return dot <= 0 ? "" : base.slice(dot + 1).toLowerCase();
}

/** Whether a repository path is core and in the scope of gate B1 (extension aside). */
export function inScope(path: string): boolean {
  if (EXEMPT_PATHS.some((e) => e.pattern.test(path))) return false;
  if (/(^|\/)(node_modules|\.next|dist|coverage|\.turbo|\.expo)\//.test(path)) return false;
  if (CORE_ROOTS.some((root) => path.startsWith(root))) return true;
  const migration = /^supabase\/migrations\/(\d+)_[^/]*\.sql$/.exec(path);
  return migration !== null && Number(migration[1]) > LAST_RELEASED_MIGRATION;
}

/** Whether gate B1 reads the file: in scope and of a scanned type. */
export function isScanned(path: string): boolean {
  return inScope(path) && SCANNED_EXTENSIONS.has(extensionOf(path));
}

/** The occasion text scope of a file, if any (terms.yaml `occasion_rule.text_scope`). */
export function textScopeOf(path: string): TextScope | null {
  if (path.startsWith("packages/i18n/messages/") || extensionOf(path) === "strings") {
    return "core_catalogs";
  }
  if (/^apps\/(atlas|gateway|compass|console)\/(src\/)?help\//.test(path)) return "help";
  if (path.startsWith("packages/email/") || path.startsWith("supabase/templates/")) return "email";
  return null;
}

/** The area a path is reported under: `packages/<name>`, `apps/<name>` or the supabase folder. */
export function areaOf(path: string): string {
  return path.split("/").slice(0, 2).join("/");
}

// ---------------------------------------------------------------------------------------------
// Tokenizers
// ---------------------------------------------------------------------------------------------

function scriptKindOf(ext: string): ts.ScriptKind {
  if (ext === "tsx") return ts.ScriptKind.TSX;
  if (ext === "jsx") return ts.ScriptKind.JSX;
  if (ext === "js" || ext === "mjs" || ext === "cjs") return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

/** Modules that serve or call API v1 by its frozen names: the API and the generated SDKs. */
export const WIRE_MODULE: RegExp = /^@xos\/(api|sdk-[a-z0-9-]+)(\/|$)/;

/** The local names a file binds by importing from {@link WIRE_MODULE}. */
function wireImportNames(file: ts.SourceFile): Set<string> {
  const names = new Set<string>();
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
      continue;
    }
    if (!WIRE_MODULE.test(statement.moduleSpecifier.text)) continue;
    const clause = statement.importClause;
    if (clause === undefined) continue;
    if (clause.name) names.add(clause.name.text);
    const bindings = clause.namedBindings;
    if (bindings && ts.isNamespaceImport(bindings)) names.add(bindings.name.text);
    if (bindings && ts.isNamedImports(bindings)) {
      for (const element of bindings.elements) names.add(element.name.text);
    }
  }
  return names;
}

/** Whether an identifier is a wire import binding, or a member read through a namespace one. */
function isWireImportUse(node: ts.Identifier, imported: ReadonlySet<string>): boolean {
  if (imported.has(node.text)) return true;
  const parent = node.parent;
  if (parent && ts.isPropertyAccessExpression(parent) && parent.name === node) {
    return ts.isIdentifier(parent.expression) && imported.has(parent.expression.text);
  }
  if (parent && ts.isQualifiedName(parent) && parent.right === node) {
    return ts.isIdentifier(parent.left) && imported.has(parent.left.text);
  }
  if (parent && ts.isImportSpecifier(parent)) {
    return parent.propertyName === node && imported.has(parent.name.text);
  }
  return false;
}

/** Identifiers, string and template literals, and JSX text of TypeScript and JavaScript. Comments are not read. */
export function tokenizeCode(path: string, source: string): Token[] {
  const ext = extensionOf(path);
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, scriptKindOf(ext));
  const tokens: Token[] = [];
  const imported = wireImportNames(file);
  const lineOf = (node: ts.Node) =>
    file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node)) {
      const token: Token = { kind: "name", value: node.text, line: lineOf(node) };
      tokens.push(
        imported.size > 0 && isWireImportUse(node, imported)
          ? { ...token, wireImport: true }
          : token,
      );
    } else if (ts.isPrivateIdentifier(node)) {
      tokens.push({ kind: "name", value: node.text, line: lineOf(node) });
    } else if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      tokens.push({ kind: "string", value: node.text, line: lineOf(node) });
    } else if (ts.isJsxText(node)) {
      if (!node.containsOnlyTriviaWhiteSpaces) {
        tokens.push({ kind: "text", value: node.text.trim(), line: lineOf(node) });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return tokens;
}

/** Keys (as names, with their key path) and string values of a JSON document. */
export function tokenizeJson(source: string): Token[] {
  const tokens: Token[] = [];
  const walk = (value: unknown, path: string): void => {
    if (typeof value === "string") {
      tokens.push({ kind: "string", value, line: 0, key: path });
    } else if (Array.isArray(value)) {
      value.forEach((item, i) => walk(item, `${path}[${i}]`));
    } else if (value !== null && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) {
        const child = path === "" ? k : `${path}.${k}`;
        tokens.push({ kind: "name", value: k, line: 0, key: child });
        walk(v, child);
      }
    }
  };
  walk(JSON.parse(source), "");
  return tokens;
}

function unquote(value: string): string {
  const v = value.trim();
  if (v.length >= 2 && (v[0] === '"' || v[0] === "'") && v.at(-1) === v[0]) {
    return v.slice(1, -1);
  }
  return v;
}

/** Removes a `#` comment that is not inside quotes. */
function stripYamlComment(line: string): string {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (quote !== null) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === "#" && (i === 0 || /\s/.test(line[i - 1] ?? ""))) {
      return line.slice(0, i);
    }
  }
  return line;
}

function splitFlow(inner: string): string[] {
  return inner
    .split(",")
    .map((s) => unquote(s))
    .filter((s) => s.length > 0);
}

/**
 * Keys and scalars of a YAML document, read line by line: `key: value`, `- item`, flow lists and the
 * lines of block scalars (`|`, `>`), which are text. Comments are not read.
 */
export function tokenizeYaml(source: string, firstLine = 1): Token[] {
  const tokens: Token[] = [];
  const lines = source.split("\n");
  let blockIndent = -1;
  lines.forEach((raw, i) => {
    const line = firstLine + i;
    const indent = raw.length - raw.trimStart().length;
    if (blockIndent >= 0) {
      if (raw.trim() === "" || indent > blockIndent) {
        if (raw.trim() !== "") tokens.push({ kind: "text", value: raw.trim(), line });
        return;
      }
      blockIndent = -1;
    }
    let rest = stripYamlComment(raw).trim();
    if (rest === "" || rest === "---" || rest === "...") return;
    while (rest.startsWith("- ") || rest === "-") rest = rest.slice(1).trim();
    const keyMatch = /^("[^"]*"|'[^']*'|[^\s"'{[][^:]*?):(\s+|$)(.*)$/.exec(rest);
    let value = rest;
    if (keyMatch) {
      tokens.push({ kind: "name", value: unquote(keyMatch[1] ?? ""), line });
      value = (keyMatch[3] ?? "").trim();
    }
    if (value === "") return;
    if (/^[|>][-+]?\d*$/.test(value)) {
      blockIndent = indent;
      return;
    }
    if (value.startsWith("[") && value.endsWith("]")) {
      for (const item of splitFlow(value.slice(1, -1))) {
        tokens.push({ kind: "string", value: item, line });
      }
      return;
    }
    if (value.startsWith("&") || value.startsWith("*")) return;
    tokens.push({ kind: "string", value: unquote(value), line });
  });
  return tokens;
}

/**
 * Identifiers (dotted names joined, `"quoted"` names unquoted) and string literals of SQL. Dollar
 * quoted bodies are read as SQL. Comments are not read.
 */
export function tokenizeSql(source: string, firstLine = 1): Token[] {
  const tokens: Token[] = [];
  let line = firstLine;
  let i = 0;
  const n = source.length;
  const count = (text: string) => {
    for (const c of text) if (c === "\n") line += 1;
  };
  while (i < n) {
    const c = source[i] ?? "";
    const rest = source.slice(i, i + 2);
    if (rest === "--") {
      const end = source.indexOf("\n", i);
      i = end < 0 ? n : end;
    } else if (rest === "/*") {
      const end = source.indexOf("*/", i + 2);
      const stop = end < 0 ? n : end + 2;
      count(source.slice(i, stop));
      i = stop;
    } else if (c === "'") {
      let j = i + 1;
      let value = "";
      while (j < n) {
        if (source[j] === "'" && source[j + 1] === "'") {
          value += "'";
          j += 2;
        } else if (source[j] === "'") {
          break;
        } else {
          value += source[j];
          j += 1;
        }
      }
      tokens.push({ kind: "string", value, line });
      count(source.slice(i, j + 1));
      i = j + 1;
    } else if (c === "$" && /^\$[A-Za-z_]*\$/.test(source.slice(i, i + 64))) {
      const tag = /^\$[A-Za-z_]*\$/.exec(source.slice(i, i + 64))?.[0] ?? "$$";
      const end = source.indexOf(tag, i + tag.length);
      const stop = end < 0 ? n : end;
      tokens.push(...tokenizeSql(source.slice(i + tag.length, stop), line));
      count(source.slice(i, stop + tag.length));
      i = stop + tag.length;
    } else if (/[A-Za-z_"]/.test(c)) {
      const m =
        /^(?:"[^"]*"|[A-Za-z_][A-Za-z0-9_$]*)(?:\.(?:"[^"]*"|[A-Za-z_][A-Za-z0-9_$]*))*/.exec(
          source.slice(i, i + 512),
        );
      const word = m?.[0] ?? c;
      tokens.push({ kind: "name", value: word.replaceAll('"', ""), line });
      count(word);
      i += word.length;
    } else {
      if (c === "\n") line += 1;
      i += 1;
    }
  }
  return tokens;
}

interface GenericSyntax {
  readonly lineComments: readonly string[];
  readonly blockComments: boolean;
  readonly tripleQuotes: boolean;
}

/** Identifiers and quoted strings of Python, shell, Swift and `.strings` files. Comments are not read. */
export function tokenizeGeneric(source: string, syntax: GenericSyntax): Token[] {
  const tokens: Token[] = [];
  let line = 1;
  let i = 0;
  const n = source.length;
  while (i < n) {
    const c = source[i] ?? "";
    if (syntax.lineComments.some((p) => source.startsWith(p, i))) {
      const end = source.indexOf("\n", i);
      i = end < 0 ? n : end;
    } else if (syntax.blockComments && source.startsWith("/*", i)) {
      const end = source.indexOf("*/", i + 2);
      const stop = end < 0 ? n : end + 2;
      for (const ch of source.slice(i, stop)) if (ch === "\n") line += 1;
      i = stop;
    } else if (c === '"' || c === "'") {
      const triple = syntax.tripleQuotes && source.startsWith(c.repeat(3), i);
      const close = triple ? c.repeat(3) : c;
      let j = i + close.length;
      while (j < n && !source.startsWith(close, j)) {
        if (!triple && source[j] === "\n") break;
        j += source[j] === "\\" ? 2 : 1;
      }
      const value = source.slice(i + close.length, j);
      tokens.push({ kind: "string", value, line });
      for (const ch of value) if (ch === "\n") line += 1;
      i = j + close.length;
    } else if (/[A-Za-z_]/.test(c)) {
      const word = /^[A-Za-z_][A-Za-z0-9_]*/.exec(source.slice(i, i + 256))?.[0] ?? c;
      tokens.push({ kind: "name", value: word, line });
      i += word.length;
    } else {
      if (c === "\n") line += 1;
      i += 1;
    }
  }
  return tokens;
}

/** Each line of a plain list (or each cell of a CSV row) is one string. */
export function tokenizeLines(source: string, csv: boolean): Token[] {
  const tokens: Token[] = [];
  source.split("\n").forEach((raw, i) => {
    const cells = csv ? raw.split(",") : [raw];
    for (const cell of cells) {
      const value = unquote(cell);
      if (value !== "") tokens.push({ kind: "string", value, line: i + 1 });
    }
  });
  return tokens;
}

/** Front matter (as YAML) and the text lines of a Markdown file. */
export function tokenizeMarkdown(source: string): Token[] {
  const lines = source.split("\n");
  let start = 0;
  const tokens: Token[] = [];
  if (lines[0]?.trim() === "---") {
    const end = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
    if (end > 0) {
      tokens.push(...tokenizeYaml(lines.slice(1, end).join("\n"), 2));
      start = end + 1;
    }
  }
  for (let i = start; i < lines.length; i += 1) {
    const value = (lines[i] ?? "").trim();
    if (value !== "") tokens.push({ kind: "text", value, line: i + 1 });
  }
  return tokens;
}

/** The visible text of an HTML email template, line by line; tags, styles and scripts are dropped. */
export function tokenizeHtml(source: string): Token[] {
  const blanked = source.replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, (m) =>
    m.replace(/[^\n]/g, " "),
  );
  const tokens: Token[] = [];
  blanked.split("\n").forEach((raw, i) => {
    const value = raw
      .replace(/<[^>]*>/g, " ")
      .replace(/\{\{[^}]*\}\}/g, " ")
      .replace(/&[a-z#0-9]+;/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (value !== "") tokens.push({ kind: "text", value, line: i + 1 });
  });
  return tokens;
}

/** The tokens of a file, by its extension. A JSON file that does not parse is read as lines. */
export function tokenize(path: string, source: string): Token[] {
  const ext = extensionOf(path);
  if (CODE_EXTENSIONS.has(ext)) return tokenizeCode(path, source);
  if (ext === "json") {
    try {
      return tokenizeJson(source);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      return tokenizeLines(source, false);
    }
  }
  if (ext === "yaml" || ext === "yml") return tokenizeYaml(source);
  if (ext === "sql") return tokenizeSql(source);
  if (ext === "md" || ext === "mdx") return tokenizeMarkdown(source);
  if (ext === "html") return tokenizeHtml(source);
  const generic = GENERIC_EXTENSIONS[ext];
  if (generic) return tokenizeGeneric(source, generic);
  if (LINE_EXTENSIONS.has(ext)) return tokenizeLines(source, ext === "csv");
  return [];
}

// ---------------------------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------------------------

/** The registry, the allowlist and the lookups built from them once per run. */
export interface BoundaryContext {
  readonly registry: TermRegistry;
  readonly allowlist: WireAllowlist;
  readonly wire: ReadonlySet<string>;
  /**
   * The wire names written as codes: columns, paths, phase codes, module and permission codes, code
   * form tags and enum values, domain event and refusal rule codes and whole operationIds. As a string
   * they always reference the wire (see {@link isWireReference}).
   */
  readonly wireCodes: ReadonlySet<string>;
  /** Display-form v1 enum values and tags, accepted only as a whole name or string in code. */
  readonly wireValues: ReadonlySet<string>;
  readonly wirePaths: readonly string[];
  /** Named occasion objects by their last part, as written (`event_types`, `event_type_id`). */
  readonly occasionNames: ReadonlySet<string>;
  /**
   * Aurora request pack strings the naming rule accepts, by file: their texts, and their message
   * keys with every leading part of them (so the key `auroraPack` is accepted too).
   */
  readonly aurora: ReadonlyMap<string, { texts: Set<string>; keys: Set<string> }>;
  /** Technical event message keys, as `file#key`. */
  readonly technicalEventKeys: ReadonlySet<string>;
  readonly rules: readonly string[];
  readonly cache: Map<string, readonly TokenRule[]>;
}

export function createContext(registry: TermRegistry, allowlist: WireAllowlist): BoundaryContext {
  const aurora = new Map<string, { texts: Set<string>; keys: Set<string> }>();
  for (const s of allowlist.auroraRequestPackStrings) {
    const entry = aurora.get(s.file) ?? { texts: new Set<string>(), keys: new Set<string>() };
    entry.texts.add(s.text);
    const parts = s.key.split(".");
    parts.forEach((_, i) => entry.keys.add(parts.slice(0, i + 1).join(".")));
    aurora.set(s.file, entry);
  }
  const occasion = registry.occasion;
  return {
    registry,
    allowlist,
    wire: wireNames(allowlist),
    wireCodes: new Set([
      ...allowlist.properties.map((n) => n.name),
      ...allowlist.paths.map((n) => n.name),
      ...allowlist.phaseCodes.map((n) => n.name),
      ...allowlist.apiTags.map((n) => n.name).filter(isCodeForm),
      ...allowlist.moduleCodes.map((n) => n.name),
      ...allowlist.permissionCodes.map((n) => n.name),
      ...allowlist.v1EnumValues.map((n) => n.name).filter(isCodeForm),
      ...allowlist.domainEventCodes.map((n) => n.code),
      ...allowlist.refusalRuleCodes.map((n) => n.code),
      ...allowlist.v1OperationIds.map((n) => n.name),
    ]),
    wireValues: wireValues(allowlist),
    wirePaths: allowlist.paths.map((p) => p.name),
    occasionNames: new Set(
      [...occasion.tables, ...occasion.columns].map((q) => q.split(".").at(-1) ?? q),
    ),
    aurora,
    technicalEventKeys: new Set(allowlist.technicalEventKeys.map((k) => `${k.file}#${k.key}`)),
    rules: ruleCodes(registry),
    cache: new Map(),
  };
}

/**
 * Every rule the gate counts: each term code, the occasion rule, the naming rule, the stakeholder
 * pack names in use before 6.0, which the naming rule counts apart, and the wire references off the
 * v1 surface ({@link WIRE_REFERENCE_RULE}).
 */
export function ruleCodes(registry: TermRegistry): string[] {
  return [
    ...registry.terms.map((t) => t.code),
    OCCASION_RULE,
    registry.naming.code,
    registry.naming.legacy.code,
    WIRE_REFERENCE_RULE,
  ];
}

/**
 * The part of a token that the wire allowlist does not cover: "" for a name frozen in API v1
 * (wire-allowlist.yaml), the rest after an allowlisted path prefix (`/venues/rider-upload` leaves
 * `/rider-upload`, which is checked), and the token itself otherwise.
 */
export function wireRest(ctx: BoundaryContext, value: string): string {
  if (ctx.wire.has(value)) return "";
  const schema = /^#\/components\/schemas\/([A-Za-z0-9]+)$/.exec(value);
  if (schema && ctx.wire.has(schema[1] ?? "")) return "";
  const path = value.replace(/^\/(api\/)?v1(?=\/)/, "");
  for (const w of ctx.wirePaths) {
    if (path === w) return "";
    if (path.startsWith(`${w}/`) || path.startsWith(`${w}?`)) {
      const rest = path.slice(w.length);
      return /^\/*$/.test(rest) ? "" : rest;
    }
  }
  return value;
}

/** Whether a token is wholly a name frozen in API v1 (wire-allowlist.yaml). */
export function isWireName(ctx: BoundaryContext, value: string): boolean {
  return wireRest(ctx, value) === "";
}

/** The packages that serve or call API v1 by its frozen names: the API itself and the two SDKs. */
export const V1_SURFACE: RegExp = /^packages\/(api|sdk-ts|sdk-python)\//;

/** The generated database types, which mirror the frozen columns and enums one to one. */
export const GENERATED_DATABASE_TYPES = "packages/data/src/database.types.ts";

/**
 * Whether wire names are exempt in a file: the v1 surface ({@link V1_SURFACE}) and the generated
 * database types. Everywhere else a wire reference is counted under {@link WIRE_REFERENCE_RULE}.
 */
export function isV1Surface(path: string): boolean {
  return V1_SURFACE.test(path) || path === GENERATED_DATABASE_TYPES;
}

/**
 * Whether a wire-name token off the v1 surface references the wire, or is a core name that only
 * shares the spelling. The test, simplest first:
 *
 * - A string (literal or data value) that is a wire code (a column such as `venue_id`, a path, a
 *   phase, module or permission code, a code-form tag or enum value, a domain event or refusal rule
 *   code, a whole operationId) or a `#/components/schemas/` reference: a wire reference. Code passes
 *   columns, codes and routes to the wire as strings.
 * - A name (identifier, key, SQL name) that is a wire code with a separator (`venue_id`, `load_in`,
 *   `show.read`): a wire reference. A bare word such as `crew` or `show` may be a local variable, so
 *   it counts under its term.
 * - A v1 schema or SDK name (`Venue`, `RunOfShow`, `runsOfShow`, `RunsOfShowResource`): a wire
 *   reference only as an identifier bound by an import from `@xos/api` or `@xos/sdk-*`. A core type
 *   or variable with the same spelling (the `Venue` of `@xos/data/places`, `const Venue = 1`) counts
 *   under its term.
 */
export function isWireReference(
  ctx: BoundaryContext,
  token: Pick<Token, "kind" | "wireImport">,
  value: string,
): boolean {
  if (token.wireImport === true) return true;
  const code =
    ctx.wireCodes.has(value) ||
    /^#\/components\/schemas\/[A-Za-z0-9]+$/.test(value) ||
    (value.startsWith("/") && wireRest(ctx, value) === "");
  if (!code) return false;
  return token.kind === "string" || /[_./:-]/.test(value);
}

/** The allowlisted path a value starts with, when the rest after it is checked on its own. */
function wirePathPrefix(ctx: BoundaryContext, value: string, rest: string): string | null {
  if (rest === "" || rest === value) return null;
  const path = value.replace(/^\/(api\/)?v1(?=\/)/, "");
  return ctx.wirePaths.find((w) => path.startsWith(w) && path.slice(w.length) === rest) ?? null;
}

/**
 * Whether a file may carry the display-form v1 values (`Crew`, `Guest List`) as whole names or
 * strings: code and data of the v1 surface ({@link V1_SURFACE}), outside the text scopes and not UI
 * markup (TSX, JSX, Markdown, HTML). Anywhere else the same words are counted, as the wire allowlist
 * accepts a listed name and flags the same word everywhere else (plan section 4.2, B1).
 */
export function acceptsWireValues(path: string): boolean {
  return (
    V1_SURFACE.test(path) && textScopeOf(path) === null && !/\.(tsx|jsx|md|mdx|html)$/i.test(path)
  );
}

/** A string with no white space that reads as a name: a code, key, path, slug or one word. */
function isNameLike(value: string): boolean {
  return value.length > 0 && value.length <= 200 && /^[\w$@./:\-{}[\]#*?=+~()]+$/.test(value);
}

type Hits = Map<string, string>;

/** A rule a token breaks, its first match, and for a wire reference the term rule it carries. */
export type TokenRule = readonly [rule: string, match: string, term?: string];

function addHits(out: Hits, hits: ReadonlyArray<{ rule: string; match: string }>): void {
  for (const h of hits) if (!out.has(h.rule)) out.set(h.rule, h.match);
}

/**
 * `recordEvent` is also the telemetry verb, so the named object `record_event` counts only as
 * written, never through the snake form of a camelCase name.
 */
const SNAKE_ONLY_EXACT = new Set(["record_event"]);

function isNamedOccasionObject(ctx: BoundaryContext, value: string): boolean {
  if (ctx.occasionNames.has(value)) return true;
  const snake = toSnakeName(value);
  return !SNAKE_ONLY_EXACT.has(snake) && ctx.occasionNames.has(snake);
}

function nameHits(ctx: BoundaryContext, value: string, out: Hits): void {
  addHits(out, termHits(ctx.registry, value, "identifier"));
  const naming = namingHits(ctx.registry, value, "identifier");
  if (naming.length > 0 && isLegacyPackName(ctx.registry, value)) {
    if (!out.has(ctx.registry.naming.legacy.code)) {
      out.set(ctx.registry.naming.legacy.code, naming[0]?.match ?? value);
    }
  } else {
    addHits(out, naming);
  }
  const occasion =
    isNamedOccasionObject(ctx, value) ||
    value.split(/[/:#?]+/).some((part) => part !== "" && isOccasionName(ctx.registry, part));
  if (occasion) out.set(OCCASION_RULE, value);
}

function textHits(ctx: BoundaryContext, value: string, place: TextPlace, out: Hits): void {
  addHits(out, termHits(ctx.registry, value, "text"));
  addHits(out, namingHits(ctx.registry, value, "text"));
  if (place.scope !== null) addHits(out, occasionTextHits(ctx.registry, value, place));
}

/**
 * The rules a token breaks, with the first match of each. The wire allowlist covers names and
 * strings outside a text scope only: a wire name breaks none, and after an allowlisted path prefix
 * the rest is checked. A display-form v1 value (`Crew`, `Guest List`) is accepted only as a whole
 * name or string where `wireValuesAccepted` (the v1 surface, see {@link acceptsWireValues}). Text,
 * and every token of a text scope, is checked whatever the allowlist lists. A string that reads as a name is checked as a name,
 * and also as text when it starts with a capital or is one plain word in a text scope (so a catalog
 * key such as `clock.event` is a name, not text); other strings and text are checked as text. The
 * occasion text rule runs only in its text scope, and a locale pattern of it (es-US) only in a file
 * of that locale or of none.
 */
export function tokenRules(
  ctx: BoundaryContext,
  token: Pick<Token, "kind" | "value" | "wireImport">,
  scope: TextScope | null,
  locale: string | null = null,
  wireValuesAccepted: boolean = scope === null,
  wireNamesExempt: boolean = wireValuesAccepted,
): readonly TokenRule[] {
  const place: TextPlace = { scope, locale };
  const cacheKey = `${token.kind}\u0000${scope ?? ""}\u0000${locale ?? ""}\u0000${wireValuesAccepted ? 1 : 0}${wireNamesExempt ? 1 : 0}${token.wireImport === true ? 1 : 0}\u0000${token.value}`;
  const cached = ctx.cache.get(cacheKey);
  if (cached) return cached;
  const out: Hits = new Map();
  const wireRefs: TokenRule[] = [];
  let value = token.value;
  const trimmed = value.trim();
  let wire = false;
  // Off the v1 surface and in UI markup a string that reads as display words (`Rider`, `Guest List`)
  // is display text, even when a v1 schema or value has the same spelling.
  const display =
    !wireValuesAccepted &&
    token.kind === "string" &&
    /^[A-Z][a-z]+(?: [A-Za-z][a-z]*)*$/.test(trimmed);
  if (trimmed !== "" && token.kind !== "text" && scope === null && !display) {
    if (wireValuesAccepted && ctx.wireValues.has(trimmed)) {
      wire = true;
    } else {
      const rest = wireRest(ctx, trimmed);
      if (rest === "") {
        // Off the v1 surface a wire reference counts under wire_reference, once per term it carries;
        // a core name that only shares the spelling counts under its term.
        if (wireNamesExempt) wire = true;
        else if (isWireReference(ctx, token, trimmed)) {
          wire = true;
          wireRefs.push(...asWireReferences(ctx, token.kind, trimmed));
        }
      } else if (rest !== trimmed) {
        const prefix = wirePathPrefix(ctx, trimmed, rest);
        if (!wireNamesExempt && prefix !== null) {
          wireRefs.push(...asWireReferences(ctx, "string", prefix));
        }
        value = rest;
      }
    }
  }
  if (trimmed !== "" && !wire) {
    if (token.kind === "name") {
      nameHits(ctx, value, out);
    } else if (token.kind === "string" && isNameLike(value)) {
      nameHits(ctx, value, out);
      if (/^[A-Z]/.test(value) || (scope !== null && /^[A-Za-z]+$/.test(value))) {
        textHits(ctx, value, place, out);
      }
    } else {
      textHits(ctx, value, place, out);
    }
  }
  const result: TokenRule[] = [...out.entries(), ...wireRefs];
  ctx.cache.set(cacheKey, result);
  return result;
}

/** The term rules a wire name carries, each as one {@link WIRE_REFERENCE_RULE} hit. */
function asWireReferences(ctx: BoundaryContext, kind: TokenKind, value: string): TokenRule[] {
  const hits: Hits = new Map();
  nameHits(ctx, value, hits);
  if (kind === "string" && /^[A-Z]/.test(value)) {
    textHits(ctx, value, { scope: null, locale: null }, hits);
  }
  return [...hits.entries()].map(([rule, match]) => [WIRE_REFERENCE_RULE, match, rule] as const);
}

/** The findings of one file. The path itself is checked as a name, once. */
export function scanFile(ctx: BoundaryContext, path: string, source: string): Finding[] {
  const scope = textScopeOf(path);
  const locale = localeOfPath(path);
  const valuesAccepted = acceptsWireValues(path);
  const namesExempt = isV1Surface(path);
  const aurora = ctx.aurora.get(path);
  const isAurora = (token: Token) =>
    aurora !== undefined &&
    (aurora.texts.has(token.value) || (token.key !== undefined && aurora.keys.has(token.key)));
  const findings: Finding[] = [];
  const finding = (line: number, [rule, match, term]: TokenRule, token: string): Finding =>
    term === undefined
      ? { file: path, line, rule, match, token }
      : { file: path, line, rule, match, token, term };
  const pathRules = tokenRules(ctx, { kind: "name", value: path }, null);
  for (const hit of pathRules) findings.push(finding(0, hit, path));
  for (const token of tokenize(path, source)) {
    for (const hit of tokenRules(ctx, token, scope, locale, valuesAccepted, namesExempt)) {
      const rule = hit[2] ?? hit[0];
      if (rule === ctx.registry.naming.code && isAurora(token)) continue;
      if (
        rule === OCCASION_RULE &&
        token.key !== undefined &&
        ctx.technicalEventKeys.has(`${path}#${token.key}`)
      ) {
        continue;
      }
      findings.push(finding(token.line, hit, token.value));
    }
  }
  return findings;
}

/** Counts per rule, every rule listed (zero when it has no finding). */
export function countByRule(
  findings: readonly Finding[],
  rules: readonly string[],
): Record<string, number> {
  const counts: Record<string, number> = Object.fromEntries(rules.map((r) => [r, 0]));
  for (const f of findings) counts[f.rule] = (counts[f.rule] ?? 0) + 1;
  return counts;
}

/** Counts per area, largest first. */
export function countByArea(findings: readonly Finding[]): Array<[string, number]> {
  const counts = new Map<string, number>();
  for (const f of findings) counts.set(areaOf(f.file), (counts.get(areaOf(f.file)) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export interface ScanResult {
  readonly files: number;
  readonly findings: readonly Finding[];
  readonly counts: Readonly<Record<string, number>>;
}

/** Scans the given repository paths with `read` (path to source); paths out of scope are skipped. */
export function scanFiles(
  ctx: BoundaryContext,
  paths: readonly string[],
  read: (path: string) => string,
): ScanResult {
  const scanned = paths.filter(isScanned).sort();
  const findings = scanned.flatMap((path) => scanFile(ctx, path, read(path)));
  return { files: scanned.length, findings, counts: countByRule(findings, ctx.rules) };
}
