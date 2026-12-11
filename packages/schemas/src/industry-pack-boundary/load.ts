import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { z } from "zod";
import { namingHits, type TermRegistry, type WireAllowlist } from "./model.ts";

/** Path of packages/schemas/industry-pack-boundary/terms.yaml. */
export const TERMS_PATH = fileURLToPath(
  new URL("../../industry-pack-boundary/terms.yaml", import.meta.url),
);
/** Path of packages/schemas/industry-pack-boundary/wire-allowlist.yaml. */
export const WIRE_ALLOWLIST_PATH = fileURLToPath(
  new URL("../../industry-pack-boundary/wire-allowlist.yaml", import.meta.url),
);

const CODE = /^[a-z][a-z0-9_]*$/;
const TERM_KEY = /^[a-z][A-Za-z0-9]*$/;
const QUALIFIED = /^[a-z_]+\.[a-z_]+(\.[a-z_]+)?$/;
const MEANING = z.string().trim().min(10).max(400);

const exclude = z.union([
  z.string().min(1),
  z.strictObject({ pattern: z.string().min(1), case: z.literal("sensitive") }),
]);

const TEXT_SCOPE = z.enum(["core_catalogs", "help", "email"]);

const termsFileSchema = z.strictObject({
  version: z.literal(1),
  terms: z
    .array(
      z.strictObject({
        code: z.string().regex(CODE),
        words: z.array(z.string().min(1)).min(1),
        term_key: z.string().regex(TERM_KEY).nullable(),
        identifier: z.string().min(1),
        identifier_exclude: z.array(exclude).optional(),
        text: z.string().min(1),
        text_exclude: z.array(exclude).optional(),
      }),
    )
    .min(1),
  unregistered_term_keys: z.record(z.string().regex(TERM_KEY), MEANING),
  occasion_rule: z.strictObject({
    term_key: z.string().regex(TERM_KEY),
    named_objects: z.strictObject({
      tables: z.array(z.string().regex(QUALIFIED)).min(1),
      columns: z.array(z.string().regex(QUALIFIED)).min(1),
      foreign_key_targets: z.array(z.string().regex(QUALIFIED)).min(1),
      record_kinds: z.array(z.string().min(1)),
      enum_values: z.array(
        z.strictObject({ enum: z.string().regex(QUALIFIED), value: z.string().min(1) }),
      ),
    }),
    identifier: z.string().startsWith("^"),
    text: z.string().min(1),
    text_scope: z.array(TEXT_SCOPE).min(1),
    locale_text: z
      .array(
        z.strictObject({
          locale: z.string().regex(/^[a-z]{2}-[A-Z]{2}$/),
          text: z.string().min(1),
          text_scope: z.array(TEXT_SCOPE).min(1),
        }),
      )
      .optional(),
  }),
  naming_rule: z.strictObject({
    code: z.string().regex(CODE),
    identifier: z.string().min(1),
    identifier_allowed: z.array(z.string().min(1)).min(1),
    text: z.string().min(1),
    text_allowed: z.array(z.string().min(1)).min(1),
    file_names: z.array(z.string().min(1)),
    legacy: z
      .strictObject({
        code: z.string().regex(CODE),
        names: z.array(z.string().regex(CODE)),
        routes: z.array(z.string().regex(/^\/[a-z0-9/_-]*[a-z0-9]$/)),
      })
      .optional(),
  }),
});

function compile(source: string, flags: string, where: string, problems: string[]): RegExp {
  try {
    return new RegExp(source, flags);
  } catch (error) {
    problems.push(`${where}: ${(error as Error).message}`);
    return /(?!)/;
  }
}

function compileExclude(
  entry: z.infer<typeof exclude>,
  insensitive: boolean,
  where: string,
  problems: string[],
): RegExp {
  if (typeof entry === "string") return compile(entry, insensitive ? "i" : "", where, problems);
  return compile(entry.pattern, "", where, problems);
}

/**
 * Parses and checks a term registry document: unique term codes, patterns that compile and match no
 * empty string, and term keys named once at most between the terms and the unregistered list.
 * Identifier patterns run on the lower-case snake form; text patterns run case-insensitively. Throws
 * with every problem listed.
 */
export function parseTermRegistry(text: string): TermRegistry {
  const file = termsFileSchema.parse(parse(text));
  const problems: string[] = [];
  const codes = new Set<string>();
  for (const t of file.terms) {
    if (codes.has(t.code)) problems.push(`Term ${t.code} is listed twice.`);
    codes.add(t.code);
    if (t.term_key !== null && t.term_key in file.unregistered_term_keys) {
      problems.push(
        `Term key ${t.term_key} is named by term ${t.code} and listed as unregistered.`,
      );
    }
  }
  const terms = file.terms.map((t) => {
    const term = {
      code: t.code,
      words: t.words,
      termKey: t.term_key,
      identifier: compile(t.identifier, "", `${t.code}.identifier`, problems),
      identifierExclude: (t.identifier_exclude ?? []).map((e, i) =>
        compileExclude(e, false, `${t.code}.identifier_exclude[${i}]`, problems),
      ),
      text: compile(t.text, "i", `${t.code}.text`, problems),
      textExclude: (t.text_exclude ?? []).map((e, i) =>
        compileExclude(e, true, `${t.code}.text_exclude[${i}]`, problems),
      ),
    };
    for (const [kind, pattern] of [
      ["identifier", term.identifier],
      ["text", term.text],
    ] as const) {
      if (pattern.test(""))
        problems.push(`Term ${t.code}: the ${kind} pattern matches the empty string.`);
    }
    return term;
  });
  const o = file.occasion_rule;
  const n = file.naming_rule;
  const registry: TermRegistry = {
    terms,
    unregisteredTermKeys: file.unregistered_term_keys,
    occasion: {
      termKey: o.term_key,
      tables: o.named_objects.tables,
      columns: o.named_objects.columns,
      foreignKeyTargets: o.named_objects.foreign_key_targets,
      recordKinds: o.named_objects.record_kinds,
      enumValues: o.named_objects.enum_values,
      identifier: compile(o.identifier, "", "occasion_rule.identifier", problems),
      text: compile(o.text, "i", "occasion_rule.text", problems),
      textScope: o.text_scope,
      localeText: (o.locale_text ?? []).map((l, i) => ({
        locale: l.locale,
        text: compile(l.text, "i", `occasion_rule.locale_text[${i}].text`, problems),
        textScope: l.text_scope,
      })),
    },
    naming: {
      code: n.code,
      identifier: compile(n.identifier, "", "naming_rule.identifier", problems),
      identifierAllowed: n.identifier_allowed.map((p, i) =>
        compile(p, "", `naming_rule.identifier_allowed[${i}]`, problems),
      ),
      text: compile(n.text, "i", "naming_rule.text", problems),
      textAllowed: n.text_allowed.map((p, i) =>
        compile(p, "i", `naming_rule.text_allowed[${i}]`, problems),
      ),
      fileNames: n.file_names,
      legacy: {
        code: n.legacy?.code ?? `${n.code}_legacy`,
        names: new Set(n.legacy?.names ?? []),
        routes: n.legacy?.routes ?? [],
      },
    },
  };
  const legacy = n.legacy;
  if (legacy) {
    if (legacy.code === n.code) problems.push("naming_rule.legacy: the code is the rule's own.");
    const seen = new Set<string>();
    for (const name of legacy.names) {
      if (seen.has(name)) problems.push(`naming_rule.legacy: ${name} is listed twice.`);
      seen.add(name);
      if (namingHits(registry, name, "identifier").length === 0) {
        problems.push(`naming_rule.legacy: ${name} breaks no naming rule.`);
      }
    }
  }
  if (problems.length > 0) throw new Error(problems.join("\n"));
  return registry;
}

/** Reads packages/schemas/industry-pack-boundary/terms.yaml. */
export function loadTermRegistry(path: string = TERMS_PATH): TermRegistry {
  return parseTermRegistry(readFileSync(path, "utf8"));
}

const wireName = z.strictObject({ name: z.string().min(1), meaning: MEANING });
const generatedCode = z.strictObject({
  code: z.string().min(1),
  owner: z.enum(["core", "events"]),
  meaning: MEANING,
});

const allowlistFileSchema = z.strictObject({
  version: z.literal(1),
  properties: z.array(wireName),
  paths: z.array(z.strictObject({ name: z.string().startsWith("/"), meaning: MEANING })),
  phase_codes: z.array(z.strictObject({ name: z.string().regex(/^[A-Z]{3}$/), meaning: MEANING })),
  api_tags: z.array(wireName),
  module_codes: z.array(z.strictObject({ name: z.string().regex(CODE), meaning: MEANING })),
  permission_codes: z.array(
    z.strictObject({ name: z.string().regex(/^[a-z_]+(\.[a-z_]+)+$/), meaning: MEANING }),
  ),
  v1_enum_values: z.array(
    z.strictObject({
      name: z.string().min(1),
      schemas: z.array(z.string().min(1)).min(1),
      meaning: MEANING,
    }),
  ),
  domain_event_codes: z.array(generatedCode),
  refusal_rule_codes: z.array(generatedCode),
  technical_event_keys: z.array(
    z.strictObject({ file: z.string().min(1), key: z.string().min(1), meaning: MEANING }),
  ),
  v1_operation_ids: z.array(
    z.strictObject({
      name: z.string().regex(/^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)+$/),
      meaning: MEANING,
    }),
  ),
  v1_schema_names: z.array(
    z.strictObject({ name: z.string().regex(/^[A-Z][A-Za-z0-9]*$/), meaning: MEANING }),
  ),
  aurora_request_pack_strings: z.array(
    z.strictObject({
      file: z.string().min(1),
      key: z.string().min(1),
      text: z.string().min(1),
      meaning: MEANING,
    }),
  ),
});

/**
 * Parses and checks a wire allowlist document: every entry has a neutral meaning, no name is listed
 * twice in one list, and every permission code belongs to a listed module code. Throws with every
 * problem listed.
 */
export function parseWireAllowlist(text: string): WireAllowlist {
  const file = allowlistFileSchema.parse(parse(text));
  const problems: string[] = [];
  const lists: Array<
    [string, readonly { name?: string; code?: string; file?: string; key?: string }[]]
  > = [
    ["properties", file.properties],
    ["paths", file.paths],
    ["phase_codes", file.phase_codes],
    ["api_tags", file.api_tags],
    ["module_codes", file.module_codes],
    ["permission_codes", file.permission_codes],
    ["v1_enum_values", file.v1_enum_values],
    ["domain_event_codes", file.domain_event_codes],
    ["refusal_rule_codes", file.refusal_rule_codes],
    ["technical_event_keys", file.technical_event_keys],
    ["v1_operation_ids", file.v1_operation_ids],
    ["v1_schema_names", file.v1_schema_names],
    ["aurora_request_pack_strings", file.aurora_request_pack_strings],
  ];
  for (const [list, entries] of lists) {
    const seen = new Set<string>();
    for (const e of entries) {
      // A message key is unique within its file: the same key in two locales is two entries.
      const id = e.name ?? e.code ?? (e.file ? `${e.file} ${e.key ?? ""}` : (e.key ?? ""));
      if (seen.has(id)) problems.push(`${list}: ${id} is listed twice.`);
      seen.add(id);
    }
  }
  const modules = new Set(file.module_codes.map((m) => m.name));
  const permissionCodes = file.permission_codes.map((p) => {
    const module = p.name.split(".")[0] as string;
    if (!modules.has(module)) {
      problems.push(`Permission code ${p.name} belongs to no listed module code.`);
    }
    return { ...p, module };
  });
  if (problems.length > 0) throw new Error(problems.join("\n"));
  return {
    properties: file.properties,
    paths: file.paths,
    phaseCodes: file.phase_codes,
    apiTags: file.api_tags,
    moduleCodes: file.module_codes,
    permissionCodes,
    v1EnumValues: file.v1_enum_values,
    domainEventCodes: file.domain_event_codes,
    refusalRuleCodes: file.refusal_rule_codes,
    technicalEventKeys: file.technical_event_keys,
    v1OperationIds: file.v1_operation_ids,
    v1SchemaNames: file.v1_schema_names,
    auroraRequestPackStrings: file.aurora_request_pack_strings,
  };
}

/** Reads packages/schemas/industry-pack-boundary/wire-allowlist.yaml. */
export function loadWireAllowlist(path: string = WIRE_ALLOWLIST_PATH): WireAllowlist {
  return parseWireAllowlist(readFileSync(path, "utf8"));
}
