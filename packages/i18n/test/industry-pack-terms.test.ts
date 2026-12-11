/**
 * Term files (ADR 0170, release 6.0 plan section 3.4, work package G2): the core words and the events
 * industry pack words that core text will name with term tokens such as `{term:site}`. Nothing reads them
 * yet; these checks hold the files in parity until the resolver lands. docs/i18n/terms.md lists the terms.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseGlossary } from "../src/translation/config.ts";
import { launchLocales } from "../src/locales.ts";
import { flatten, type Catalog } from "./icu.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const pkg = join(root, "packages/i18n");
const OWNERS = ["core", "events"] as const;
const BASE_FORMS = ["label", "labelPlural", "text", "textPlural"] as const;
const SHORT_FORMS = ["short", "shortPlural", "shortText", "shortTextPlural"] as const;
const GENDERS = ["masculine", "feminine"];

type Term = Readonly<Record<string, string>>;
type TermFile = Readonly<Record<string, Term>>;

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

const files = new Map<string, TermFile>();
for (const owner of OWNERS) {
  for (const locale of launchLocales) {
    const path = join(pkg, "terms", owner, `${locale}.json`);
    if (existsSync(path)) files.set(`${owner}/${locale}`, readJson<TermFile>(path));
  }
}
const file = (owner: string, locale: string): TermFile => files.get(`${owner}/${locale}`) ?? {};
const coreEn = file("core", "en-US");
const keys = Object.keys(coreEn);

function catalog(locale: string, namespace: string): Map<string, string> {
  return flatten(readJson<Catalog>(join(pkg, "messages", locale, `${namespace}.json`)));
}

describe("term files", () => {
  it("hold core and events in every launch locale, and nothing else", () => {
    expect(readdirSync(join(pkg, "terms")).sort()).toEqual([...OWNERS]);
    for (const owner of OWNERS) {
      expect(readdirSync(join(pkg, "terms", owner)).sort()).toEqual(
        launchLocales.map((l) => `${l}.json`).sort(),
      );
    }
    expect(files.size).toBe(OWNERS.length * launchLocales.length);
  });

  it("list about 40 camelCase terms", () => {
    expect(keys.length).toBeGreaterThanOrEqual(30);
    expect(keys.length).toBeLessThanOrEqual(50);
    for (const key of keys) expect(key).toMatch(/^[a-z][A-Za-z]*$/);
  });

  it("have the same terms in core and events and in every locale", () => {
    for (const [name, terms] of files)
      expect(Object.keys(terms).sort(), name).toEqual([...keys].sort());
  });

  it("give each term the same forms in every file, plus a gender in es-US only", () => {
    for (const key of keys) {
      const forms = Object.keys(coreEn[key] ?? {}).sort();
      expect(forms, key).toEqual(expect.arrayContaining([...BASE_FORMS]));
      const short = SHORT_FORMS.filter((f) => forms.includes(f));
      expect(short.length === 0 || short.length === SHORT_FORMS.length, key).toBe(true);
      expect(
        forms.filter((f) => ![...BASE_FORMS, ...SHORT_FORMS].includes(f as never)),
        key,
      ).toEqual([]);
      for (const [name, terms] of files) {
        const term = terms[key] ?? {};
        const own = Object.keys(term)
          .filter((f) => f !== "gender")
          .sort();
        expect(own, `${name} ${key}`).toEqual(forms);
        if (name.endsWith("/es-US")) expect(GENDERS, `${name} ${key}`).toContain(term["gender"]);
        else expect(term["gender"], `${name} ${key}`).toBeUndefined();
      }
    }
  });

  it("carry plain, trimmed words: no ICU syntax, no em dash", () => {
    for (const [name, terms] of files) {
      for (const [key, term] of Object.entries(terms)) {
        for (const [form, value] of Object.entries(term)) {
          const at = `${name} ${key}.${form}`;
          expect(typeof value, at).toBe("string");
          expect(value.trim(), at).toBe(value);
          expect(value.length, at).toBeGreaterThan(0);
          expect(value, at).not.toMatch(/[{}#<>\u2014]/u);
        }
      }
    }
  });

  it("start labels with a capital and keep text in sentence form", () => {
    for (const [name, terms] of files) {
      for (const [key, term] of Object.entries(terms)) {
        for (const form of ["label", "labelPlural", "short", "shortPlural"]) {
          const value = term[form];
          if (value !== undefined) expect(value, `${name} ${key}.${form}`).toMatch(/^\p{Lu}/u);
        }
        for (const [text, label] of [
          ["text", "label"],
          ["textPlural", "labelPlural"],
          ["shortText", "short"],
          ["shortTextPlural", "shortPlural"],
        ] as const) {
          const value = term[text];
          if (value === undefined) continue;
          expect(value.toLocaleLowerCase(), `${name} ${key}.${text}`).toBe(
            (term[label] ?? "").toLocaleLowerCase(),
          );
        }
      }
    }
  });
});

describe("owner decision D5", () => {
  const decided: ReadonlyArray<[string, string, string]> = [
    ["site", "Site", "Venue"],
    ["workforce", "Workforce", "Crew"],
    ["projectsGroup", "Projects", "Production"],
    ["prepare", "Prepare", "Advance"],
    ["operate", "Operate", "Show"],
    ["closeout", "Closeout", "Settlement"],
  ];

  it.each(decided)("%s reads %s in core and %s for events", (key, core, events) => {
    expect(coreEn[key]?.["label"]).toBe(core);
    expect(file("events", "en-US")[key]?.["label"]).toBe(events);
  });

  it("uses Team in short labels for the core workforce", () => {
    expect(coreEn["workforce"]?.["short"]).toBe("Team");
    expect(file("events", "en-US")["workforce"]?.["short"]).toBe("Crew");
  });
});

describe("events words are today's words", () => {
  // Catalog keys (namespace and dotted path) that show a term's events word today, per launch locale.
  const shown: ReadonlyArray<[string, string, string, string]> = [
    ["projectsGroup", "label", "nav", "atlas.groups.production"],
    ["operate", "label", "nav", "atlas.acts.show"],
    ["site", "labelPlural", "nav", "atlas.pages.places.venues"],
    ["closeout", "label", "nav", "gateway.engagementTabs.settlement"],
    ["workforce", "label", "nav", "compass.tabs.crew"],
    ["workforce", "short", "nav", "gateway.engagementTabs.crew"],
    ["preparation", "label", "nav", "gateway.engagementTabs.advance"],
  ];

  it.each(launchLocales)("match the %s catalogs", (locale) => {
    const events = file("events", locale);
    for (const [key, form, namespace, path] of shown) {
      expect(events[key]?.[form], `${key}.${form}`).toBe(catalog(locale, namespace).get(path));
    }
  });

  it.each(launchLocales)("match the %s canon label of phase ADV", (locale) => {
    const phases = readJson<Record<string, string>>(join(pkg, "canon", locale, "phase.json"));
    expect(file("events", locale)["prepare"]?.["label"]).toBe(phases["ADV"]);
  });
});

describe("core words", () => {
  const EVENT_TERMS: Record<string, RegExp> = {
    "en-US":
      /\b(venues?|crews?|shows?|advanc\w*|settlements?|riders?|sponsor\w*|artists?|guests?|stages?|catering|hospitality|beos?|load-?(in|out)s?|credentials?|events?|production|promoters?|rehearsals?|soundchecks?|showcall\w*|strikes?|doors|green rooms?|dressing rooms?|day sheets?|call sheets?|run of show)\b/i,
    "es-US":
      /(recinto|liquidaci|\bshow|avance|patrocin|artista|invitad|escenario|catering|hospitalidad|\bbeo\b|evento|producci|promotor|ensayo|camerino|escaleta|\brider)/i,
  };

  it.each(launchLocales)("carry no live-events term in %s", (locale) => {
    const pattern = EVENT_TERMS[locale] ?? /$^/;
    const hits = Object.entries(file("core", locale)).flatMap(([key, term]) =>
      Object.entries(term)
        .filter(([form, value]) => form !== "gender" && pattern.test(value))
        .map(([form, value]) => `${key}.${form}: ${value}`),
    );
    expect(hits).toEqual([]);
  });

  it("differ from the events words in en-US", () => {
    const events = file("events", "en-US");
    const same = keys.filter((key) => coreEn[key]?.["label"] === events[key]?.["label"]);
    expect(same).toEqual([]);
  });
});

describe("docs and glossary", () => {
  it("docs/i18n/terms.md lists every term key with the labels of the term files", () => {
    const doc = readFileSync(join(root, "docs/i18n/terms.md"), "utf8");
    const rows = [...doc.matchAll(/^\| `([A-Za-z]+)` (.*)$/gm)];
    expect(rows.map((m) => m[1]).sort()).toEqual([...keys].sort());
    const shown = (term: Term | undefined) =>
      `${term?.["label"] ?? ""}${term?.["short"] ? ` (short: ${term["short"]})` : ""}`;
    for (const [, key = "", rest = ""] of rows) {
      const cells = rest.split("|").map((cell) => cell.trim());
      expect(cells.slice(1, 5), key).toEqual([
        shown(file("core", "en-US")[key]),
        shown(file("events", "en-US")[key]),
        shown(file("core", "es-US")[key]),
        shown(file("events", "es-US")[key]),
      ]);
    }
  });

  it("keys the glossary rows for venue, settlement, site, closeout and workforce to their terms", () => {
    const glossary = parseGlossary(
      readFileSync(join(pkg, "translation/glossary.csv"), "utf8"),
    ).rows;
    const row = (en: string) => glossary.find((r) => r["en"] === en);
    const coreEs = file("core", "es-US");
    const eventsEs = file("events", "es-US");
    for (const [en, key, owner] of [
      ["venue", "site", "events"],
      ["settlement", "closeout", "events"],
      ["site", "site", "core"],
      ["closeout", "closeout", "core"],
      ["workforce", "workforce", "core"],
    ] as const) {
      const r = row(en);
      expect(r, en).toBeDefined();
      expect(r?.["es-US"], en).toBe((owner === "core" ? coreEs : eventsEs)[key]?.["text"]);
      expect(r?.["description"], en).toContain(`terms key ${key}`);
    }
  });
});
