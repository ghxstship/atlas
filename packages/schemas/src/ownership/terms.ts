import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  isOccasionName,
  loadTermRegistry,
  termHits,
  toSnakeName,
  type Term as RegistryTerm,
  type TermRegistry,
} from "../industry-pack-boundary/index.ts";

/**
 * The terms G1 classifies with. They come from the term registry of G5
 * (`industry-pack-boundary/terms.yaml`), the one the gates use, so the scan and gates B1 and B2 flag the same
 * words. This module only adds what classification needs on top of a hit:
 * - a strength. `events` terms name a live-events concept outright (rider, run of show), so an object named
 *   with one is owned by the events pack. `mixed` terms also have a neutral meaning (venue is a site, crew is a
 *   workforce), so an object named with one is a core mechanism carrying event words and needs a split.
 * - the core meaning of a mixed term, read from the core value of its G2 term key (packages/i18n/terms).
 */
export type TermStrength = "events" | "mixed";
export type Term = {
  /** The registry code of the term. */
  term: string;
  strength: TermStrength;
  /** Core meaning, used in the split of a mixed object. */
  core?: string;
};

/** Registry codes whose word also has a neutral meaning. Every other registry term is an events term. */
export const MIXED_TERM_CODES: ReadonlySet<string> = new Set([
  "show",
  "venue",
  "crew",
  "stage",
  "settlement",
  "credential",
  "production",
  "doors",
  "day_sheet",
  "call_sheet",
]);

const CORE_TERMS_URL = new URL("../../../i18n/terms/core/en-US.json", import.meta.url);

type Lexicon = { registry: TermRegistry; byCode: Map<string, Term>; source: RegistryTerm[] };
let lexicon: Lexicon | undefined;

/** The registry and the classified terms, read once. */
export function termLexicon(): Lexicon {
  if (lexicon) return lexicon;
  const registry = loadTermRegistry();
  const core = JSON.parse(readFileSync(fileURLToPath(CORE_TERMS_URL), "utf8")) as Record<
    string,
    { text?: string }
  >;
  const byCode = new Map<string, Term>();
  for (const t of registry.terms) {
    const strength: TermStrength = MIXED_TERM_CODES.has(t.code) ? "mixed" : "events";
    const meaning = t.termKey ? core[t.termKey]?.text : undefined;
    byCode.set(t.code, {
      term: t.code,
      strength,
      ...(strength === "mixed" && meaning ? { core: meaning } : {}),
    });
  }
  lexicon = { registry, byCode, source: [...registry.terms] };
  return lexicon;
}

function unique(codes: Iterable<string>): Term[] {
  const { byCode } = termLexicon();
  return [...new Set(codes)].sort().map((c) => byCode.get(c) as Term);
}

/**
 * The terms a name carries, on its snake form (`runOfShow`, `run-of-show` and `app.run_of_show` all read
 * `run_of_show`). `context` (for example the table a column sits in, or the function a parameter belongs to)
 * turns a hit off when one of its words, put in front of the name, makes the hit fall inside an exclude of the
 * registry: a credential column on an integration table reads `integration_credential`, which is the sign-in
 * sense.
 */
export function nameTerms(name: string, context = ""): Term[] {
  const { registry } = termLexicon();
  const snake = toSnakeName(name);
  let hits = termHits(registry, snake, "identifier");
  if (context && hits.length) {
    for (const word of new Set(toSnakeName(context).split("_").filter(Boolean))) {
      const offset = word.length + 1;
      const kept = termHits(registry, `${word}_${snake}`, "identifier");
      hits = hits.filter((h) =>
        kept.some((k) => k.rule === h.rule && k.index - offset === h.index),
      );
    }
  }
  return unique(hits.map((h) => h.rule));
}

/** The terms a text carries (a catalog string, a help body, a label), on the text patterns of the registry. */
export function textTerms(text: string): Term[] {
  const { registry } = termLexicon();
  return unique(termHits(registry, text, "text").map((h) => h.rule));
}

/**
 * The terms a value carries: an enum label, a check or default literal, a seed value. A value is read both as a
 * name (`Load In` reads `load_in`) and as text (`Show` alone is the noun). A name hit is dropped when a text
 * exclude of its term covers the value, so a verb use (`Book in advance`) is not the term.
 */
export function valueTerms(value: string): Term[] {
  const { registry, source } = termLexicon();
  const asText = termHits(registry, value, "text").map((h) => h.rule);
  const asName = termHits(registry, toSnakeName(value), "identifier")
    .map((h) => h.rule)
    .filter((code) => {
      const term = source.find((t) => t.code === code);
      return !term?.textExclude.some((p) =>
        new RegExp(p.source, p.flags.replace("g", "")).test(value),
      );
    });
  return unique([...asText, ...asName]);
}

/** The strongest strength among the hits, or null when there is none. */
export function strongest(hits: Term[]): TermStrength | null {
  if (hits.length === 0) return null;
  return hits.some((h) => h.strength === "events") ? "events" : "mixed";
}

/**
 * True when a name is an occasion use of "event" under the occasion rule of the registry. `qualified` is the
 * schema-qualified name (`app.projects.event_type_id`); `references` is the table a column's foreign key names.
 */
export function isOccasion(name: string, qualified?: string, references?: string): boolean {
  const { registry } = termLexicon();
  return isOccasionName(registry, qualified ?? name, references ? { references } : {});
}
