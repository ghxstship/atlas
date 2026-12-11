/**
 * A small reader for the migration SQL in supabase/migrations. It finds the objects G1 registers (tables, enums,
 * functions) and the facts it classifies them by (columns, enum values, quoted literals in checks, defaults and
 * function bodies). It is not a SQL parser: it reads the statement shapes this repository writes.
 */
export const DB_SCHEMAS = ["app", "private", "xpms", "api_public"] as const;

/** A column; `references` is the table its inline foreign key names, when it has one. */
export type Column = { name: string; type: string; references?: string };
export type TableFact = { id: string; columns: Column[]; literals: string[] };
export type ColumnAdd = { table: string; columns: Column[]; literals: string[] };
export type EnumFact = { id: string; values: string[]; composite?: true };
export type FunctionFact = { id: string; params: string[]; literals: string[] };
export type Drop = { kind: "function" | "type" | "table"; id: string };

export type MigrationFacts = {
  tables: TableFact[];
  columnAdds: ColumnAdd[];
  enums: EnumFact[];
  enumValueAdds: EnumFact[];
  functions: FunctionFact[];
  /** Tables that receive insert statements outside function bodies (seed rows), with the literals inserted. */
  inserts: { table: string; literals: string[] }[];
  /** Drops in statement order, interleaved with creates through `order`. */
  order: { op: "create" | "drop"; kind: Drop["kind"]; id: string }[];
};

const SCHEMA = `(?:"?(${DB_SCHEMAS.join("|")})"?)`;
const NAME = `"?([a-z_][a-z0-9_]*)"?`;

/** Removes -- and block comments outside single-quoted strings; keeps everything else, including dollar bodies. */
export function stripComments(sql: string): string {
  let out = "";
  let i = 0;
  while (i < sql.length) {
    const c = sql[i];
    if (c === "'") {
      const end = endOfQuoted(sql, i);
      out += sql.slice(i, end);
      i = end;
    } else if (c === "-" && sql[i + 1] === "-") {
      while (i < sql.length && sql[i] !== "\n") i++;
    } else if (c === "/" && sql[i + 1] === "*") {
      const end = sql.indexOf("*/", i + 2);
      i = end < 0 ? sql.length : end + 2;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

function endOfQuoted(sql: string, start: number): number {
  let i = start + 1;
  while (i < sql.length) {
    if (sql[i] === "'") {
      if (sql[i + 1] === "'") {
        i += 2;
        continue;
      }
      return i + 1;
    }
    i++;
  }
  return sql.length;
}

/** The index of the semicolon that ends the statement running from `from`, skipping quoted strings. */
function endOfStatement(sql: string, from: number): number {
  let i = from;
  while (i < sql.length) {
    if (sql[i] === "'") {
      i = endOfQuoted(sql, i);
      continue;
    }
    if (sql[i] === ";") return i;
    i++;
  }
  return sql.length;
}

/** Every single-quoted literal in a piece of SQL, unescaped. */
export function literals(sql: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < sql.length) {
    if (sql[i] === "'") {
      const end = endOfQuoted(sql, i);
      out.push(sql.slice(i + 1, end - 1).replaceAll("''", "'"));
      i = end;
    } else i++;
  }
  return out;
}

/** The text between the parenthesis at `open` and its match, skipping quoted strings. */
export function balanced(sql: string, open: number): string {
  let depth = 0;
  let i = open;
  while (i < sql.length) {
    const c = sql[i];
    if (c === "'") {
      i = endOfQuoted(sql, i);
      continue;
    }
    if (c === "(") depth++;
    else if (c === ")") {
      depth--;
      if (depth === 0) return sql.slice(open + 1, i);
    }
    i++;
  }
  return sql.slice(open + 1);
}

/** Splits on commas at depth zero, outside quoted strings. */
export function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === "'") {
      i = endOfQuoted(text, i);
      continue;
    }
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (c === "," && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
    i++;
  }
  parts.push(text.slice(start));
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** Capture group `i` of a match, or "" when it did not take part. */
function g(m: RegExpExecArray, i: number): string {
  return m[i] ?? "";
}

/** The schema-qualified, lower-case name from capture groups 1 and 2. */
function qid(m: RegExpExecArray): string {
  return `${g(m, 1).toLowerCase()}.${g(m, 2).toLowerCase()}`;
}

const CONSTRAINT_START = /^(constraint|primary|unique|check|foreign|exclude|like)\b/i;

function columnOf(item: string): Column | null {
  if (CONSTRAINT_START.test(item)) return null;
  const m = /^"?([a-z_][a-z0-9_]*)"?\s+("?[a-z_][a-z0-9_.]*"?(?:\s*\[\])?)/i.exec(item);
  if (!m) return null;
  const column: Column = {
    name: g(m, 1).toLowerCase(),
    type: g(m, 2).replaceAll('"', "").toLowerCase(),
  };
  const ref = /\breferences\s+"?([a-z_][a-z0-9_]*)"?\s*\.\s*"?([a-z_][a-z0-9_]*)"?/i.exec(item);
  if (ref) column.references = qid(ref);
  return column;
}

/** Literals that carry meaning in a table body: checks and defaults, not comments. */
function tableLiterals(body: string): string[] {
  return literals(body);
}

/** The body of a function: the text between the first dollar-quote tag after `as` and its closing tag. */
function functionBody(sql: string, from: number): { body: string; end: number } {
  const head = /\bas\s+(\$[a-z_0-9]*\$)/gi;
  head.lastIndex = from;
  const m = head.exec(sql);
  const semi = sql.indexOf(";", from);
  if (!m || (semi >= 0 && semi < m.index && !/\bbegin\s+atomic\b/i.test(sql.slice(from, semi)))) {
    const end = semi < 0 ? sql.length : semi;
    return { body: sql.slice(from, end), end };
  }
  const tag = g(m, 1);
  const start = m.index + m[0].length;
  const close = sql.indexOf(tag, start);
  const end = close < 0 ? sql.length : close + tag.length;
  return { body: sql.slice(start, close < 0 ? sql.length : close), end };
}

/** Removes COMMENT ON statements, whose text is prose, not values. */
export function withoutCommentStatements(sql: string): string {
  return sql.replace(/\bcomment\s+on\s+[^;]*?\s+is\s+'(?:[^']|'')*'\s*;/gis, ";");
}

/** A function created in a migration: its id, argument list and body, and where its statement starts and ends. */
export type FunctionSpan = { id: string; args: string; body: string; start: number; end: number };

/** Every `create function` in SQL whose comments are already stripped, in order. */
export function functionSpans(sql: string): FunctionSpan[] {
  const spans: FunctionSpan[] = [];
  const fn = new RegExp(
    `\\bcreate\\s+(?:or\\s+replace\\s+)?function\\s+${SCHEMA}\\.${NAME}\\s*\\(`,
    "gi",
  );
  for (let m = fn.exec(sql); m; m = fn.exec(sql)) {
    const open = m.index + m[0].length - 1;
    const args = balanced(sql, open);
    const { body, end } = functionBody(sql, open + args.length + 2);
    spans.push({ id: qid(m), args, body, start: m.index, end });
    fn.lastIndex = end;
  }
  return spans;
}

export function parseMigration(source: string): MigrationFacts {
  const sql = withoutCommentStatements(stripComments(source));
  const facts: MigrationFacts = {
    tables: [],
    columnAdds: [],
    enums: [],
    enumValueAdds: [],
    functions: [],
    inserts: [],
    order: [],
  };

  // Functions first, so their bodies can be masked before table and type statements are read.
  const masked: [number, number][] = [];
  for (const { id, args, body, start, end } of functionSpans(sql)) {
    const params = splitTopLevel(args)
      .map((a) =>
        /^(?:(?:in|out|inout|variadic)\s+)?"?([a-z_][a-z0-9_]*)"?\s+\S/i
          .exec(a)?.[1]
          ?.toLowerCase(),
      )
      .filter((p): p is string => p !== undefined);
    facts.functions.push({ id, params, literals: literals(body) });
    facts.order.push({ op: "create", kind: "function", id });
    masked.push([start, end]);
  }
  let outside = "";
  let cursor = 0;
  for (const [a, b] of masked) {
    outside += sql.slice(cursor, a) + ";";
    cursor = b;
  }
  outside += sql.slice(cursor);

  const table = new RegExp(
    `\\bcreate\\s+(?:unlogged\\s+)?table\\s+(?:if\\s+not\\s+exists\\s+)?${SCHEMA}\\.${NAME}\\s*\\(`,
    "gi",
  );
  for (let m = table.exec(outside); m; m = table.exec(outside)) {
    const id = qid(m);
    const body = balanced(outside, m.index + m[0].length - 1);
    const columns = splitTopLevel(body)
      .map(columnOf)
      .filter((c): c is Column => c !== null);
    facts.tables.push({ id, columns, literals: tableLiterals(body) });
    facts.order.push({ op: "create", kind: "table", id });
  }

  const alter = new RegExp(
    `\\balter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?${SCHEMA}\\.${NAME}\\s+([^;]*)`,
    "gi",
  );
  for (let m = alter.exec(outside); m; m = alter.exec(outside)) {
    const id = qid(m);
    const actions = splitTopLevel(g(m, 3));
    const columns: Column[] = [];
    const lits: string[] = [];
    for (const action of actions) {
      const add = /^add\s+(?:column\s+)?(?:if\s+not\s+exists\s+)?(.*)$/is.exec(action);
      if (!add) continue;
      const rest = g(add, 1);
      const column = /^constraint\b/i.test(rest) ? null : columnOf(rest);
      if (column) columns.push(column);
      if (/\b(check|default)\b/i.test(rest)) lits.push(...literals(rest));
    }
    if (columns.length > 0 || lits.length > 0)
      facts.columnAdds.push({ table: id, columns, literals: lits });
  }

  const type = new RegExp(`\\bcreate\\s+type\\s+${SCHEMA}\\.${NAME}\\s+as\\s+(enum\\s*)?\\(`, "gi");
  for (let m = type.exec(outside); m; m = type.exec(outside)) {
    const id = qid(m);
    const body = balanced(outside, m.index + m[0].length - 1);
    if (m[3]) facts.enums.push({ id, values: literals(body) });
    else {
      const attributes = splitTopLevel(body)
        .map(columnOf)
        .filter((c): c is Column => c !== null)
        .map((c) => c.name);
      facts.enums.push({ id, values: attributes, composite: true });
    }
    facts.order.push({ op: "create", kind: "type", id });
  }

  const addValue = new RegExp(
    `\\balter\\s+type\\s+${SCHEMA}\\.${NAME}\\s+add\\s+value\\s+(?:if\\s+not\\s+exists\\s+)?'((?:[^']|'')*)'`,
    "gi",
  );
  for (let m = addValue.exec(outside); m; m = addValue.exec(outside)) {
    facts.enumValueAdds.push({
      id: qid(m),
      values: [g(m, 3).replaceAll("''", "'")],
    });
  }

  const insert = new RegExp(`\\binsert\\s+into\\s+${SCHEMA}\\.${NAME}`, "gi");
  for (let m = insert.exec(outside); m; m = insert.exec(outside)) {
    const end = endOfStatement(outside, m.index + m[0].length);
    facts.inserts.push({
      table: qid(m),
      literals: literals(outside.slice(m.index + m[0].length, end)),
    });
    insert.lastIndex = end;
  }

  const drop = new RegExp(
    `\\bdrop\\s+(function|type|table)\\s+(?:if\\s+exists\\s+)?((?:${SCHEMA}\\.${NAME}(?:\\s*\\([^)]*\\))?\\s*,?\\s*)+)`,
    "gi",
  );
  for (let m = drop.exec(outside); m; m = drop.exec(outside)) {
    const kind = g(m, 1).toLowerCase() as Drop["kind"];
    const each = new RegExp(`${SCHEMA}\\.${NAME}`, "gi");
    const names = g(m, 2);
    for (let n = each.exec(names); n; n = each.exec(names)) {
      facts.order.push({ op: "drop", kind, id: qid(n) });
    }
  }
  return facts;
}
