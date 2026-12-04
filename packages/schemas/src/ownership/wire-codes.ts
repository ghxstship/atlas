import { stringify } from "yaml";
import {
  isOccasionName,
  localeOfPath,
  namingHits,
  occasionTextHits,
  termHits,
  toSnakeName,
  type TermRegistry,
} from "../industry-pack-boundary/index.ts";
import type { OwnerClass } from "./classify.ts";
import { functionSpans, stripComments, withoutCommentStatements } from "./sql.ts";
import { nameTerms, termLexicon } from "./terms.ts";

/**
 * The generated lists of the wire allowlist (release 6.0 plan section 4.1 point 2, work package G1):
 * - domain_event_codes: the codes seeded into private.domain_event_types by the released migrations, each owned
 *   by the pack of its subject table;
 * - refusal_rule_codes: the codes passed to private.refuse in the released migrations, each owned by the pack of
 *   the function that raises it;
 * - technical_event_keys: the catalog message keys whose "event" word is technical under the occasion rule.
 * An owner is `core` or `events`. An object of class mixed gives `events` to a code that carries a term of the
 * registry (`credential.issued`, `venue.created`, as plan section 5 counts them) and `core` to the rest, which its
 * core part keeps.
 */
export type Owner = "core" | "events";
export type GeneratedCode = { code: string; owner: Owner; meaning: string };
export type TechnicalEventKey = { file: string; key: string; meaning: string };

/** A migration file: its repository path and text. */
export type MigrationFile = { path: string; text: string };

/** The em dash, written by code point so that no source file carries one. */
export const EM_DASH = String.fromCodePoint(0x2014);

const MIN_MEANING = 10;
const MAX_MEANING = 400;

/** A meaning as the allowlist holds it: one line, no em dash, at most 400 characters. */
export function cleanMeaning(text: string): string {
  const flat = text
    .replace(/\s+/g, " ")
    .replace(new RegExp(`\\s*${EM_DASH}\\s*`, "g"), ", ")
    .trim();
  return flat.length <= MAX_MEANING ? flat : `${flat.slice(0, MAX_MEANING - 3).trimEnd()}...`;
}

function unquote(literal: string): string {
  return literal.replaceAll("''", "'");
}

/** The owner of a code whose object has the given class. */
export function ownerOf(cls: OwnerClass | undefined, code: string): Owner {
  if (cls === "events") return "events";
  if (cls === "mixed") return nameTerms(code).length > 0 ? "events" : "core";
  return "core";
}

export type DomainEventSeed = { code: string; subject: string; description: string };

const TUPLE = /\(\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'\s*\)/y;

/** Every row a migration inserts into private.domain_event_types, in order. */
export function domainEventSeeds(source: string): DomainEventSeed[] {
  const sql = withoutCommentStatements(stripComments(source));
  const seeds: DomainEventSeed[] = [];
  const insert =
    /\binsert\s+into\s+private\.domain_event_types\s*\(\s*code\s*,\s*subject\s*,\s*description\s*\)\s*values\s*/gi;
  for (let m = insert.exec(sql); m; m = insert.exec(sql)) {
    let at = m.index + m[0].length;
    for (;;) {
      TUPLE.lastIndex = at;
      const t = TUPLE.exec(sql);
      if (!t) break;
      seeds.push({
        code: unquote(t[1] ?? ""),
        subject: unquote(t[2] ?? ""),
        description: unquote(t[3] ?? ""),
      });
      at = TUPLE.lastIndex;
      const comma = /\s*,\s*/y;
      comma.lastIndex = at;
      if (!comma.exec(sql)) break;
      at = comma.lastIndex;
    }
  }
  return seeds;
}

export type RefusalCall = { code: string; fn: string | null; message: string | null };

const REFUSE =
  /\bprivate\.refuse\(\s*'((?:[^']|'')*)'\s*(?:,\s*(?:format\(\s*)?'((?:[^']|'')*)')?/gi;

/** Every private.refuse call with a literal code, with the function it sits in (null outside a function). */
export function refusalCalls(source: string): RefusalCall[] {
  const sql = withoutCommentStatements(stripComments(source));
  const spans = functionSpans(sql).filter((f) => f.id !== "private.refuse");
  const calls: RefusalCall[] = [];
  for (const m of sql.matchAll(REFUSE)) {
    const at = m.index;
    const fn = spans.find((f) => f.start <= at && at < f.end)?.id ?? null;
    calls.push({ code: unquote(m[1] ?? ""), fn, message: m[2] ? unquote(m[2]) : null });
  }
  return calls;
}

/** Class lookup of the ownership register: `table app.projects` or `function app.list_tasks`. */
export type ClassOf = (kind: "table" | "function", id: string) => OwnerClass | undefined;

const SCHEMAS = ["app", "private", "xpms", "api_public"];

/** The domain event codes of the released migrations, sorted by code. */
export function domainEventCodes(files: MigrationFile[], classOf: ClassOf): GeneratedCode[] {
  const byCode = new Map<string, GeneratedCode>();
  for (const file of files) {
    for (const seed of domainEventSeeds(file.text)) {
      if (byCode.has(seed.code)) continue;
      const subject = seed.subject.includes(".")
        ? [seed.subject]
        : SCHEMAS.map((s) => `${s}.${seed.subject}`);
      const cls = subject.map((id) => classOf("table", id)).find((c) => c !== undefined);
      const description = cleanMeaning(seed.description);
      byCode.set(seed.code, {
        code: seed.code,
        owner: ownerOf(cls, seed.code),
        meaning:
          description.length >= MIN_MEANING
            ? description
            : cleanMeaning(`${description} (rows of ${seed.subject})`),
      });
    }
  }
  return [...byCode.values()].sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
}

/**
 * The refusal rule codes of the released migrations, sorted by code. A code raised in several places is owned by
 * events only when every place resolves to events: a code core still raises stays core. Its meaning is the
 * first message of its calls with no format specifier; else the first templated message, introduced by the
 * function that raises it and with each format specifier read as "(value)"; else the function that raises it.
 */
export function refusalRuleCodes(files: MigrationFile[], classOf: ClassOf): GeneratedCode[] {
  type Seen = {
    owners: Set<Owner>;
    meaning: string | null;
    template: string | null;
    fn: string | null;
  };
  const seen = new Map<string, Seen>();
  for (const file of files) {
    for (const call of refusalCalls(file.text)) {
      if (!call.code) continue;
      const owner = call.fn ? ownerOf(classOf("function", call.fn), call.code) : "core";
      const entry: Seen = seen.get(call.code) ?? {
        owners: new Set<Owner>(),
        meaning: null,
        template: null,
        fn: call.fn,
      };
      entry.owners.add(owner);
      if (call.message) {
        const message = cleanMeaning(call.message);
        if (message.length >= MIN_MEANING) {
          if (!FORMAT_SPEC.test(message)) entry.meaning ??= message;
          else if (entry.template === null) {
            const by = call.fn ? `Raised by ${call.fn}` : "Raised outside a function";
            const reads = message.replace(new RegExp(FORMAT_SPEC.source, "g"), "(value)");
            entry.template = cleanMeaning(`${by}; the message reads "${reads}"`);
          }
        }
      }
      entry.fn ??= call.fn;
      seen.set(call.code, entry);
    }
  }
  return [...seen.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([code, e]) => ({
      code,
      owner: e.owners.size === 1 && e.owners.has("events") ? "events" : "core",
      meaning:
        e.meaning ??
        e.template ??
        (e.fn
          ? `The rule ${e.fn} refuses with.`
          : "A rule a migration refuses with outside a function."),
    }));
}

/** A format() specifier in a refusal message: `%s`, `%I`, `%L`. */
const FORMAT_SPEC = /%[sIL]/;

/**
 * A core-owned code whose meaning still carries an events word gets the clause gate B1 uses for v1 names: `Core
 * reads venue as site.` An events-owned code keeps its events words, as they are the events industry pack's.
 */
export function withCoreReading(
  codes: readonly GeneratedCode[],
  registry: TermRegistry,
  coreText: (termKey: string) => string | undefined,
): GeneratedCode[] {
  return codes.map((c) => {
    if (c.owner !== "core") return c;
    const words = boundaryWords(registry, coreText, c.meaning).filter(
      (w) => !w.includes("stakeholder pack"),
    );
    if (words.length === 0) return c;
    return { ...c, meaning: cleanMeaning(`${c.meaning} Core reads ${words.join(", ")}.`) };
  });
}

/**
 * The technical meanings of "event" in the core catalogs, by catalog file name and message key. A key that no
 * rule matches is an occasion use: it is not listed, so gate B1 keeps flagging it until it takes a term token.
 * Every rule must match at least one key (test/ownership/wire-codes.test.ts).
 */
export type TechnicalEventRule = { file: string; key: RegExp; meaning: string };

const DOMAIN_EVENT =
  "A domain event of private.domain_event_types, the list webhooks and automations subscribe to.";
const AUDIT_EVENT = "An audit log event: a recorded change to members, access or settings.";
const WORKFORCE_EVENT =
  "A workforce event (app.workforce_events): a briefing, call or other scheduled gathering of the workforce, with its invitations, replies and check-ins.";
const WEATHER_EVENT = "The event name of an official weather alert, such as Tornado Warning.";
const INCIDENT_EVENT = "The injury or illness event an OSHA record describes.";
const LOG_EVENT = "A row of a log table of recorded system events, listed by its trash label.";

export const TECHNICAL_EVENT_RULES: readonly TechnicalEventRule[] = [
  { file: "activity.json", key: /^audit\.empty$/, meaning: AUDIT_EVENT },
  {
    file: "shell.json",
    key: /^pages\.(activity|settings)\.auditLog\.empty$/,
    meaning: AUDIT_EVENT,
  },
  { file: "settingsSurfaces.json", key: /^audit\./, meaning: AUDIT_EVENT },
  { file: "settings.json", key: /^descriptions\.webhooks$/, meaning: DOMAIN_EVENT },
  { file: "settings.json", key: /^automations\./, meaning: DOMAIN_EVENT },
  { file: "shell.json", key: /^pages\.settings\.webhooks\.empty$/, meaning: DOMAIN_EVENT },
  {
    file: "settingsSurfaces.json",
    key: /^(webhooks|deliveries|automations)\.|^errors\.webhook_events_required$|^fieldErrors\.events$/,
    meaning: DOMAIN_EVENT,
  },
  { file: "integrations.json", key: /^chat\.event\./, meaning: DOMAIN_EVENT },
  {
    file: "assets.json",
    key: /^fields\.eventId$/,
    meaning: "A scan event: one recorded scan of an asset tag.",
  },
  {
    file: "procurement.json",
    key: /^refusals\.(receipt|return)_event_required$/,
    meaning: "The client event id that makes a receipt or return request safe to send twice.",
  },
  {
    file: "compliance.json",
    key: /^osha\.fields\.(eventLocation|eventTime|timeUnknown)$/,
    meaning: INCIDENT_EVENT,
  },
  { file: "documents.json", key: /^osha\.(log\.columns|case\.items)\./, meaning: INCIDENT_EVENT },
  { file: "email.json", key: /^kinds\.weather\.warning\.subject$/, meaning: WEATHER_EVENT },
  {
    file: "workforce.json",
    key: /^weather\.templates\.defaultHoldWarning$/,
    meaning: WEATHER_EVENT,
  },
  { file: "views.json", key: /^export\.columns\.event$/, meaning: WEATHER_EVENT },
  {
    file: "trash.json",
    key: /^kinds\.(activity|advance_issue|audit|cookie_consent|domain|integration_inbound|product|shipment_tracking|sms_consent|stakeholder_pack|stripe|supplier_diversity|usage|webhook_endpoint|work_detail)_events$/,
    meaning: LOG_EVENT,
  },
  {
    file: "trash.json",
    key: /^kinds\.(workforce_events|event_check_ins|event_rsvps)$/,
    meaning: WORKFORCE_EVENT,
  },
  {
    file: "workforce.json",
    key: /^(events|compass\.events|compass\.hub\.screens)\.|^refusals\.workforce_event_/,
    meaning: WORKFORCE_EVENT,
  },
  { file: "nav.json", key: /^atlas\.pages\.schedule\.events$/, meaning: WORKFORCE_EVENT },
  {
    file: "compass.json",
    key: /^queue\.kinds\.event_(rsvps|check_ins)$/,
    meaning: WORKFORCE_EVENT,
  },
  { file: "platform.json", key: /^inbox\.kinds\.event\.invited$/, meaning: WORKFORCE_EVENT },
  {
    file: "settings.json",
    key: /^notifications\.categories\.schedule\.help$/,
    meaning: WORKFORCE_EVENT,
  },
];

/** A catalog file: its repository path (packages/i18n/messages/<locale>/<name>.json) and parsed JSON. */
export type CatalogFile = { path: string; json: unknown };

/** Every string of a catalog with its key path, as gate B1 reads it (`a.b[0].c`). */
export function catalogStrings(json: unknown): { key: string; text: string }[] {
  const out: { key: string; text: string }[] = [];
  const walk = (value: unknown, path: string): void => {
    if (typeof value === "string") out.push({ key: path, text: value });
    else if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${path}[${i}]`));
    else if (value !== null && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) walk(v, path === "" ? k : `${path}.${k}`);
    }
  };
  walk(json, "");
  return out;
}

export type EventStrings = {
  technical: TechnicalEventKey[];
  /** Keys with an occasion hit that no rule matches: occasion uses, left to term tokens. */
  occasion: { file: string; key: string }[];
  /** How many keys each rule matched, in rule order. */
  ruleHits: number[];
};

/** Splits the catalog strings that carry "event" into technical keys (listed) and occasion keys (not listed). */
export function classifyEventStrings(catalogs: CatalogFile[]): EventStrings {
  const { registry } = termLexicon();
  const technical: TechnicalEventKey[] = [];
  const occasion: { file: string; key: string }[] = [];
  const ruleHits = TECHNICAL_EVENT_RULES.map(() => 0);
  for (const catalog of [...catalogs].sort((a, b) => (a.path < b.path ? -1 : 1))) {
    const name = catalog.path.split("/").at(-1) ?? catalog.path;
    const place = { scope: "core_catalogs", locale: localeOfPath(catalog.path) };
    for (const { key, text } of catalogStrings(catalog.json)) {
      if (occasionTextHits(registry, text, place).length === 0) continue;
      const index = TECHNICAL_EVENT_RULES.findIndex((r) => r.file === name && r.key.test(key));
      if (index < 0) {
        occasion.push({ file: catalog.path, key });
        continue;
      }
      ruleHits[index] = (ruleHits[index] ?? 0) + 1;
      technical.push({
        file: catalog.path,
        key,
        meaning: TECHNICAL_EVENT_RULES[index]?.meaning ?? "",
      });
    }
  }
  return { technical, occasion, ruleHits };
}

/** The parts of packages/api/openapi/v1.json the v1 lists read. */
export type V1Spec = {
  paths: Record<string, Record<string, unknown>>;
  components: { schemas: Record<string, unknown> };
};

/** A v1 name and its meaning, as v1_operation_ids and v1_schema_names hold them. */
export type V1WireName = { name: string; meaning: string };

/**
 * The boundary words a v1 name carries, each with the core word it reads as: `venue as site`. A term
 * with no core word reads as a word of the events industry pack. The name is read as a name and as text, the
 * way gate B1 reads a capitalized string.
 */
export function boundaryWords(
  registry: TermRegistry,
  coreText: (termKey: string) => string | undefined,
  name: string,
): string[] {
  const words: string[] = [];
  const add = (word: string) => {
    if (!words.includes(word)) words.push(word);
  };
  const hits = [...termHits(registry, name, "identifier"), ...termHits(registry, name, "text")];
  for (const h of hits) {
    const term = registry.terms.find((t) => t.code === h.rule);
    const core = term?.termKey ? coreText(term.termKey) : undefined;
    const word = h.match.toLowerCase().replaceAll("_", " ");
    add(core ? `${word} as ${core}` : `${word} as a word of the events industry pack`);
  }
  for (const h of namingHits(registry, name, "identifier")) {
    add(`${h.match} as the stakeholder pack or Aurora AI request it names`);
  }
  const occasion = registry.occasion;
  const named = new Set([...occasion.tables, ...occasion.columns].map((q) => q.split(".").at(-1)));
  const parts = name.split(".");
  if (parts.some((p) => isOccasionName(registry, p) || named.has(toSnakeName(p)))) {
    add(`event as ${coreText(occasion.termKey) ?? "project"}`);
  }
  return words;
}

const HTTP_METHODS = ["get", "put", "post", "delete", "patch", "head", "options", "trace"];

/**
 * The v1 operationIds and schema names that carry a boundary word, sorted, each with its meaning. The
 * generated SDKs (packages/sdk-ts, packages/sdk-python) and the API contract mirror these names, so
 * gate B1 reads them, and the names derived from an operationId, as frozen.
 */
export function v1WireNames(
  spec: V1Spec,
  registry: TermRegistry,
  coreText: (termKey: string) => string | undefined,
): { operationIds: V1WireName[]; schemaNames: V1WireName[] } {
  const reads = (words: string[]) => `Core reads ${words.join(", ")}.`;
  const operationIds: V1WireName[] = [];
  for (const [path, item] of Object.entries(spec.paths)) {
    for (const method of HTTP_METHODS) {
      const op = item[method] as { operationId?: string } | undefined;
      if (!op?.operationId) continue;
      const words = boundaryWords(registry, coreText, op.operationId);
      if (words.length === 0) continue;
      operationIds.push({
        name: op.operationId,
        meaning: cleanMeaning(
          `The v1 operation ${method.toUpperCase()} ${path}, kept as written on the wire. ${reads(words)}`,
        ),
      });
    }
  }
  const schemaNames: V1WireName[] = [];
  for (const name of Object.keys(spec.components.schemas)) {
    const words = boundaryWords(registry, coreText, name);
    if (words.length === 0) continue;
    schemaNames.push({
      name,
      meaning: cleanMeaning(`The v1 schema ${name}, kept as written on the wire. ${reads(words)}`),
    });
  }
  const byName = (a: V1WireName, b: V1WireName) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  return { operationIds: operationIds.sort(byName), schemaNames: schemaNames.sort(byName) };
}

/** The YAML of the generated lists, in the order and form of wire-allowlist.yaml. */
export function renderGeneratedLists(lists: {
  domainEventCodes: GeneratedCode[];
  refusalRuleCodes: GeneratedCode[];
  technicalEventKeys: TechnicalEventKey[];
  v1OperationIds: V1WireName[];
  v1SchemaNames: V1WireName[];
}): string {
  const q = (s: string) => stringify(s, { lineWidth: 0 }).trimEnd();
  const codes = (name: string, list: GeneratedCode[]) =>
    list.length === 0
      ? `${name}: []\n`
      : `${name}:\n${list
          .map(
            (c) => `  - code: ${q(c.code)}\n    owner: ${c.owner}\n    meaning: ${q(c.meaning)}\n`,
          )
          .join("")}`;
  const keys =
    lists.technicalEventKeys.length === 0
      ? "technical_event_keys: []\n"
      : `technical_event_keys:\n${lists.technicalEventKeys
          .map(
            (k) => `  - file: ${q(k.file)}\n    key: ${q(k.key)}\n    meaning: ${q(k.meaning)}\n`,
          )
          .join("")}`;
  const names = (name: string, list: V1WireName[]) =>
    list.length === 0
      ? `${name}: []\n`
      : `${name}:\n${list
          .map((n) => `  - name: ${q(n.name)}\n    meaning: ${q(n.meaning)}\n`)
          .join("")}`;
  return [
    codes("domain_event_codes", lists.domainEventCodes),
    codes("refusal_rule_codes", lists.refusalRuleCodes),
    keys,
    names("v1_operation_ids", lists.v1OperationIds),
    names("v1_schema_names", lists.v1SchemaNames),
  ].join("\n");
}

const GENERATED_SECTION = /^domain_event_codes:[\s\S]*?(?=^aurora_request_pack_strings:)/m;

/** wire-allowlist.yaml with its generated lists replaced. */
export function replaceGeneratedLists(allowlist: string, rendered: string): string {
  if (!GENERATED_SECTION.test(allowlist)) {
    throw new Error(
      "wire-allowlist.yaml: no domain_event_codes section before aurora_request_pack_strings.",
    );
  }
  return allowlist.replace(GENERATED_SECTION, `${rendered}\n`);
}
