/**
 * The event term lexicon G1 classifies with (release 6.0 plan, work package G1). It is a working list for the
 * ownership scan, not the term registry: G5 writes `industry-pack-boundary/terms.yaml`, and the gates use that.
 *
 * A term is a word sequence matched against the words of an identifier, a value or a string.
 * - `events` terms name a live-events concept outright (rider, run of show). An object named with one is owned by
 *   the events pack.
 * - `mixed` terms also have a neutral meaning (venue is a site, crew is a workforce). An object named with one is
 *   a core mechanism carrying event words, so it needs a split.
 * `unless` lists words that turn a hit off when they appear in the same name (an integration credential is not an
 * event credential; a no-show is not a show).
 */
export type TermStrength = "events" | "mixed";
export type Term = {
  term: string;
  words: string[];
  strength: TermStrength;
  unless?: string[][];
  /** Core meaning, used in the split of a mixed object. */
  core?: string;
};

const t = (term: string, strength: TermStrength, extra: Partial<Term> = {}): Term => ({
  term,
  words: term.split(" "),
  strength,
  ...extra,
});

export const TERMS: readonly Term[] = [
  t("advance", "events", { unless: [["cash"], ["salary"], ["pay"], ["in", "advance"]] }),
  t("advancing", "events"),
  t("rider", "events"),
  t("showcaller", "events"),
  t("showcall", "events"),
  t("run of show", "events"),
  t("guest list", "events"),
  t("guestlist", "events"),
  t("beo", "events"),
  t("catering", "events"),
  t("hospitality", "events"),
  t("soundcheck", "events"),
  t("set time", "events"),
  t("setlist", "events"),
  t("backline", "events"),
  t("rigging", "events"),
  t("stage plot", "events"),
  t("artist", "events"),
  t("sponsor", "events"),
  t("sponsorship", "events"),
  t("tour book", "events"),
  t("touring", "events"),
  t("green room", "events"),
  t("dressing room", "events"),
  t("load in", "events"),
  t("load out", "events"),
  t("loadin", "events"),
  t("loadout", "events"),
  t("rehearsal", "events"),
  t("prompter", "events"),
  t("accreditation", "events"),
  t("wristband", "events"),
  t("ticketing", "events"),
  t("festival", "events"),
  t("concert", "events"),
  t("performer", "events"),
  t("headliner", "events"),
  t("changeover", "events"),
  t("show day", "events"),
  t("show channel", "events"),
  t("show stop", "events"),
  t("show reader", "events"),
  t("day of show", "events"),
  t("cue", "events", { unless: [["queue"]] }),
  t("venue", "mixed", { core: "site" }),
  t("crew", "mixed", { core: "workforce" }),
  t("credential", "mixed", {
    core: "access badge",
    unless: [
      ["integration"],
      ["warehouse"],
      ["webauthn"],
      ["oauth"],
      ["passkey"],
      ["connector"],
      ["secret"],
      ["vault"],
      ["api"],
      ["provider"],
    ],
  }),
  t("show", "mixed", {
    core: "operate",
    unless: [
      ["no", "show"],
      ["should"],
      ["show", "in"],
      ["show", "on"],
      ["show", "all"],
      ["show", "hidden"],
    ],
  }),
  t("settlement", "mixed", { core: "closeout" }),
  t("strike", "mixed", { core: "teardown" }),
  t("stage", "mixed", {
    core: "area",
    unless: [
      ["funnel"],
      ["pipeline"],
      ["deal"],
      ["workflow"],
      ["approval"],
      ["lifecycle"],
      ["release"],
      ["visa"],
      ["queue"],
      ["legal"],
    ],
  }),
  t("guest", "mixed", { core: "visitor" }),
  t("dock", "mixed", { core: "delivery bay" }),
  t("talent", "mixed", { core: "pool" }),
  t("day sheet", "mixed", { core: "daily brief" }),
  t("call sheet", "mixed", { core: "daily call" }),
  t("speaker", "mixed", { core: "presenter" }),
];

/** Occasion uses of "event" (plan G5): named objects and the anchored pattern for new identifiers. */
export const OCCASION_OBJECTS: readonly string[] = [
  "app.event_types",
  "app.event_project_profiles",
  "app.record_event",
  "app.projects.event_type_id",
  "app.projects.event_scale",
  "app.projects.event_audience",
];
export const OCCASION_PATTERN = /^(p_|v_|new_|old_)?event_(scale|audience|day|date|venue)s?(_|$)/;

/** Splits a name or value into lower-case singular words: snake, kebab, camel, dots and spaces all break words. */
export function words(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map(singular);
}

function singular(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss") && !word.endsWith("us")) {
    return word.slice(0, -1);
  }
  return word;
}

function indexOfRun(haystack: string[], needle: string[]): number {
  outer: for (let i = 0; i + needle.length <= haystack.length; i++) {
    for (let j = 0; j < needle.length; j++) if (haystack[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}

/**
 * The terms a name, value or string carries, longest first, each once. `context` (for example the table a column
 * sits in) is read only for the `unless` words: a credential column on an integration table is not an event term.
 */
export function findTerms(text: string, context = ""): Term[] {
  const w = words(text);
  const around = context ? [...w, ...words(context)] : w;
  const hits: Term[] = [];
  const covered = new Set<number>();
  const byLength = [...TERMS].sort((a, b) => b.words.length - a.words.length);
  for (const term of byLength) {
    const at = indexOfRun(w, term.words);
    if (at < 0) continue;
    if (term.unless?.some((u) => indexOfRun(around, u) >= 0)) continue;
    const span = term.words.map((_, k) => at + k);
    if (span.some((k) => covered.has(k))) continue;
    for (const k of span) covered.add(k);
    hits.push(term);
  }
  return hits;
}

/** The strongest strength among the hits, or null when there is none. */
export function strongest(hits: Term[]): TermStrength | null {
  if (hits.length === 0) return null;
  return hits.some((h) => h.strength === "events") ? "events" : "mixed";
}

/** True when an identifier (no schema) is an occasion use of "event" under the G5 rule. */
export function isOccasion(name: string, qualified?: string): boolean {
  if (qualified !== undefined && OCCASION_OBJECTS.includes(qualified)) return true;
  return OCCASION_PATTERN.test(name) || name === "event_type_id";
}
