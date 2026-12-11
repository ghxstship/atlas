/**
 * The industry pack boundary model (ADR 0170, release 6.0 plan sections 3.0 and 4.1, work package G5):
 * the term registry, the occasion rule for "event", the naming rule for "pack" and the wire allowlist,
 * with the pure functions gates B1 (G6) and B2 (G15) use to match names and text against them.
 */

/** Where a pattern runs: on the snake form of a name, or on text as written. */
export type MatchKind = "identifier" | "text";

export interface Term {
  /** snake_case id of the term. */
  readonly code: string;
  readonly words: readonly string[];
  /** The packages/i18n/terms key (G2) whose core value replaces the word, or null. */
  readonly termKey: string | null;
  readonly identifier: RegExp;
  readonly identifierExclude: readonly RegExp[];
  readonly text: RegExp;
  readonly textExclude: readonly RegExp[];
}

export interface OccasionEnumValue {
  readonly enum: string;
  readonly value: string;
}

export interface OccasionRule {
  readonly termKey: string;
  readonly tables: readonly string[];
  readonly columns: readonly string[];
  readonly foreignKeyTargets: readonly string[];
  readonly recordKinds: readonly string[];
  readonly enumValues: readonly OccasionEnumValue[];
  readonly identifier: RegExp;
  readonly text: RegExp;
  readonly textScope: readonly string[];
  /** The text rule in other locales (`es-US`: evento, eventos), each with its own scope. */
  readonly localeText: readonly OccasionLocaleText[];
}

export interface OccasionLocaleText {
  /** BCP 47 tag of the locale, as the catalog folders name it (`es-US`). */
  readonly locale: string;
  readonly text: RegExp;
  readonly textScope: readonly string[];
}

/** Where a text is read: its text scope and the locale of its file (null when the file has none). */
export interface TextPlace {
  readonly scope?: string | null;
  readonly locale?: string | null;
}

export interface NamingRule {
  readonly code: string;
  readonly identifier: RegExp;
  readonly identifierAllowed: readonly RegExp[];
  readonly text: RegExp;
  readonly textAllowed: readonly RegExp[];
  readonly fileNames: readonly string[];
  /** Stakeholder pack names in use before 6.0, counted under their own code. */
  readonly legacy: LegacyPackNames;
}

export interface LegacyPackNames {
  /** The rule code legacy names count under (`industry_pack_naming_legacy`). */
  readonly code: string;
  /** Snake forms of whole names, or of parts of dotted or slashed names. */
  readonly names: ReadonlySet<string>;
  /** Routes; the route and every path under it. */
  readonly routes: readonly string[];
}

export interface TermRegistry {
  readonly terms: readonly Term[];
  /** G2 term keys no term names, with the reason. */
  readonly unregisteredTermKeys: Readonly<Record<string, string>>;
  readonly occasion: OccasionRule;
  readonly naming: NamingRule;
}

/** One hit of a pattern in a name or a text. */
export interface Hit {
  /** The term code, `occasion` or the naming rule code. */
  readonly rule: string;
  readonly match: string;
  /** Offset in the snake form (identifier) or in the text as given (text). */
  readonly index: number;
}

export const OCCASION_RULE = "occasion";

/**
 * The snake form of a name: camelCase and PascalCase split at each capital, every run of other
 * characters becomes `_`, lower case, no leading or trailing `_`. `runOfShow`, `run-of-show` and
 * `app.run_of_show` all read `run_of_show`; `BEOList` reads `beo_list`.
 */
export function toSnakeName(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
}

function globalOf(pattern: RegExp): RegExp {
  return pattern.global ? pattern : new RegExp(pattern.source, `${pattern.flags}g`);
}

function spans(patterns: readonly RegExp[], subject: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const p of patterns) {
    for (const m of subject.matchAll(globalOf(p))) out.push([m.index, m.index + m[0].length]);
  }
  return out;
}

/**
 * Every match of `pattern` in `subject` that lies outside each match of `exclude`. Patterns that
 * capture a leading `(^|_)` report the word itself, without the separator.
 */
function hitsOf(rule: string, pattern: RegExp, exclude: readonly RegExp[], subject: string): Hit[] {
  const excluded = spans(exclude, subject);
  const hits: Hit[] = [];
  for (const m of subject.matchAll(globalOf(pattern))) {
    let start = m.index;
    let text = m[0];
    while (text.startsWith("_")) {
      start += 1;
      text = text.slice(1);
    }
    while (text.endsWith("_")) text = text.slice(0, -1);
    const end = start + text.length;
    if (excluded.some(([a, b]) => a <= start && end <= b)) continue;
    hits.push({ rule, match: text, index: start });
  }
  return hits;
}

/** The term hits in a name (on its snake form) or in a text. */
export function termHits(registry: TermRegistry, input: string, kind: MatchKind): Hit[] {
  const subject = kind === "identifier" ? toSnakeName(input) : input;
  return registry.terms.flatMap((t) =>
    kind === "identifier"
      ? hitsOf(t.code, t.identifier, t.identifierExclude, subject)
      : hitsOf(t.code, t.text, t.textExclude, subject),
  );
}

export interface OccasionContext {
  /** The qualified table a column references through a foreign key, when the name is a column. */
  readonly references?: string;
}

/**
 * Whether a name names the occasion. A qualified name (`app.projects.event_type_id`) is checked
 * against the named objects; a column whose foreign key references an occasion table names it too;
 * any name whose last part matches the anchored pattern names it. Technical names
 * (`domain_event_types`, `trigger_event_type`, `p_event_type`) match none of these.
 */
export function isOccasionName(
  registry: TermRegistry,
  name: string,
  context: OccasionContext = {},
): boolean {
  const rule = registry.occasion;
  const lowered = name.toLowerCase();
  if (rule.tables.includes(lowered) || rule.columns.includes(lowered)) return true;
  if (context.references && rule.foreignKeyTargets.includes(context.references.toLowerCase())) {
    return true;
  }
  const last = name.split(".").at(-1) ?? name;
  return new RegExp(rule.identifier.source, rule.identifier.flags.replace("g", "")).test(
    toSnakeName(last),
  );
}

/** Whether a record kind or an enum value is a named occasion object. */
export function isOccasionValue(registry: TermRegistry, value: string, enumName?: string): boolean {
  const rule = registry.occasion;
  if (enumName === undefined) return rule.recordKinds.includes(value);
  return rule.enumValues.some((v) => v.enum === enumName.toLowerCase() && v.value === value);
}

/**
 * Every occasion word in a core catalog, help or email text: "event" or "events", and the words of each
 * locale pattern ("evento", "eventos" in es-US). With a place, a pattern runs only in its text scope,
 * and a locale pattern only in a file of its locale or of no locale. Without one, every pattern runs.
 */
export function occasionTextHits(
  registry: TermRegistry,
  text: string,
  place: TextPlace = {},
): Hit[] {
  const rule = registry.occasion;
  const inScope = (scopes: readonly string[]) =>
    place.scope === undefined || (place.scope !== null && scopes.includes(place.scope));
  const hits = inScope(rule.textScope) ? hitsOf(OCCASION_RULE, rule.text, [], text) : [];
  for (const l of rule.localeText) {
    const inLocale =
      place.locale === undefined || place.locale === null || place.locale === l.locale;
    if (inLocale && inScope(l.textScope)) hits.push(...hitsOf(OCCASION_RULE, l.text, [], text));
  }
  return hits.sort((a, b) => a.index - b.index);
}

/** The locale of a repository path, from its locale folder (`es-US/`, `es.lproj/`), or null. */
export function localeOfPath(path: string): string | null {
  const folder = /(?:^|\/)([a-z]{2}-[A-Z]{2})\//.exec(path);
  if (folder) return folder[1] ?? null;
  const lproj = /(?:^|\/)([a-z]{2})\.lproj\//.exec(path);
  return lproj ? `${lproj[1]}-US` : null;
}

/**
 * Naming rule hits: `pack` or `packs` as a word outside the allowed forms. A listed base name
 * (`pack.yaml`) is allowed; the directories before it are still checked.
 */
export function namingHits(registry: TermRegistry, input: string, kind: MatchKind): Hit[] {
  const rule = registry.naming;
  if (kind === "identifier") {
    // A listed file name (`pack.yaml`) is allowed as the base name; the directories before it are
    // still checked, so `packs/pack.yaml` fails on `packs`.
    const slash = input.lastIndexOf("/");
    const base = input.slice(slash + 1);
    const subject = rule.fileNames.includes(base) ? input.slice(0, Math.max(slash, 0)) : input;
    return hitsOf(rule.code, rule.identifier, rule.identifierAllowed, toSnakeName(subject));
  }
  return hitsOf(rule.code, rule.text, rule.textAllowed, input);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Whether a name with a naming rule hit is a stakeholder pack name in use before 6.0: its snake form
 * is listed, or every part of it (split at `/`, `.`, `?`, `=`, `&`, `#` and `:`) that breaks the rule
 * is listed, once each legacy route is read as the folder above it (`/share/pack/x` reads `/share/x`).
 */
export function isLegacyPackName(registry: TermRegistry, value: string): boolean {
  const legacy = registry.naming.legacy;
  if (legacy.names.has(toSnakeName(value))) return true;
  let rest = value;
  for (const route of legacy.routes) {
    const parent = route.slice(0, route.lastIndexOf("/"));
    rest = rest.replace(new RegExp(`${escapeRegExp(route)}(?=[/?#]|$)`, "g"), parent);
  }
  return rest
    .split(/[/.?=&#:]+/)
    .filter((part) => namingHits(registry, part, "identifier").length > 0)
    .every((part) => legacy.names.has(toSnakeName(part)));
}

/** A name frozen in API v1, with its neutral meaning. */
export interface WireName {
  readonly name: string;
  readonly meaning: string;
}

export interface PermissionCode extends WireName {
  readonly module: string;
}

export interface AuroraRequestPackString {
  readonly file: string;
  readonly key: string;
  readonly text: string;
  readonly meaning: string;
}

export interface TechnicalEventKey {
  readonly file: string;
  readonly key: string;
  readonly meaning: string;
}

export interface GeneratedCode {
  readonly code: string;
  readonly owner: string;
  readonly meaning: string;
}

export interface WireAllowlist {
  readonly properties: readonly WireName[];
  readonly paths: readonly WireName[];
  readonly phaseCodes: readonly WireName[];
  readonly apiTags: readonly WireName[];
  readonly moduleCodes: readonly WireName[];
  readonly permissionCodes: readonly PermissionCode[];
  readonly v1EnumValues: readonly (WireName & { readonly schemas: readonly string[] })[];
  readonly domainEventCodes: readonly GeneratedCode[];
  readonly refusalRuleCodes: readonly GeneratedCode[];
  readonly technicalEventKeys: readonly TechnicalEventKey[];
  /** v1 operationIds (`runsOfShow.list`) that carry a term, the occasion or a bare pack. */
  readonly v1OperationIds: readonly WireName[];
  /** v1 schema names (`RunOfShow`, `VenuePage`) that carry a term, the occasion or a bare pack. */
  readonly v1SchemaNames: readonly WireName[];
  readonly auroraRequestPackStrings: readonly AuroraRequestPackString[];
}

function pascalCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * The names the generated SDKs and the API contract derive from a v1 operationId: the id itself
 * (`runsOfShow.list`), its resource (`runsOfShow`, the SDK accessor) and the SDK resource class
 * (`RunsOfShowResource`).
 */
export function operationIdForms(operationId: string): string[] {
  const resource = operationId.split(".")[0] ?? operationId;
  return [operationId, resource, `${pascalCase(resource)}Resource`];
}

/**
 * Whether a v1 enum value or tag is written as a code (`advance_packet`, `show`) rather than as a
 * display word (`Guest List`, `Crew`).
 */
export function isCodeForm(value: string): boolean {
  return /^[a-z0-9_.:/-]+$/.test(value);
}

/**
 * The allowlisted wire names a name or a string may carry anywhere outside a text scope: the codes,
 * keys, paths, operationIds and schema names of v1, and the v1 enum values and tags written as codes.
 * The display-form values of v1 are in {@link wireValues} instead.
 */
export function wireNames(allowlist: WireAllowlist): Set<string> {
  return new Set([
    ...allowlist.properties.map((n) => n.name),
    ...allowlist.paths.map((n) => n.name),
    ...allowlist.phaseCodes.map((n) => n.name),
    ...allowlist.apiTags.map((n) => n.name).filter(isCodeForm),
    ...allowlist.moduleCodes.map((n) => n.name),
    ...allowlist.permissionCodes.map((n) => n.name),
    ...allowlist.v1EnumValues.map((n) => n.name).filter(isCodeForm),
    ...allowlist.domainEventCodes.map((n) => n.code),
    ...allowlist.refusalRuleCodes.map((n) => n.code),
    ...allowlist.v1OperationIds.flatMap((n) => operationIdForms(n.name)),
    ...allowlist.v1SchemaNames.map((n) => n.name),
  ]);
}

/**
 * The v1 enum values and tags written as display words (`Crew`, `Guest List`, `Load In`). They read
 * exactly like display text, so gate B1 accepts them only as a whole name or string in the code and
 * data of the v1 surface (packages/api and the SDKs), never as text (JSX, catalogs, help, email) and
 * never in UI markup files (TSX, JSX, Markdown, HTML).
 */
export function wireValues(allowlist: WireAllowlist): Set<string> {
  return new Set(
    [...allowlist.apiTags.map((n) => n.name), ...allowlist.v1EnumValues.map((n) => n.name)].filter(
      (v) => !isCodeForm(v),
    ),
  );
}

/** Whether a text is an allowlisted Aurora request pack string of the given message file and key. */
export function isAuroraRequestPackString(
  allowlist: WireAllowlist,
  file: string,
  key: string,
): boolean {
  return allowlist.auroraRequestPackStrings.some((s) => s.file === file && s.key === key);
}
