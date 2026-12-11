import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  isLegacyPackName,
  isOccasionName,
  isOccasionValue,
  loadTermRegistry,
  localeOfPath,
  namingHits,
  occasionTextHits,
  parseTermRegistry,
  termHits,
  toSnakeName,
  type TermRegistry,
} from "../../src/industry-pack-boundary/index.ts";

const registry = loadTermRegistry();
const termsText = readFileSync(
  fileURLToPath(new URL("../../industry-pack-boundary/terms.yaml", import.meta.url)),
  "utf8",
);

type TermForms = Record<string, Record<string, string>>;
function termFile(pack: "core" | "events", locale: "en-US" | "es-US"): TermForms {
  const url = new URL(`../../../i18n/terms/${pack}/${locale}.json`, import.meta.url);
  return JSON.parse(readFileSync(fileURLToPath(url), "utf8")) as TermForms;
}
const FORMS = ["label", "labelPlural", "text", "textPlural"] as const;

function rules(r: TermRegistry, input: string, kind: "identifier" | "text"): string[] {
  return [...new Set(termHits(r, input, kind).map((h) => h.rule))].sort();
}

describe("term registry", () => {
  it("covers the terms the plan names and the measured top terms", () => {
    const codes = new Set(registry.terms.map((t) => t.code));
    for (const code of [
      "show",
      "advance",
      "rider",
      "venue",
      "crew",
      "artist",
      "sponsor",
      "guest_list",
      "beo",
      "load_in",
      "load_out",
      "settlement",
      "run_of_show",
      "day_sheet",
      "catering",
      "stage",
      "showcaller",
      "credential",
      "production",
      "hospitality",
      "show_day",
      "call_sheet",
    ]) {
      expect(codes.has(code), code).toBe(true);
    }
  });

  it("names every G2 term key once, by a term, the occasion rule or the unregistered list", () => {
    const keys = Object.keys(termFile("core", "en-US")).sort();
    const named = new Set<string>([registry.occasion.termKey]);
    for (const t of registry.terms) if (t.termKey !== null) named.add(t.termKey);
    for (const key of named) expect(keys, key).toContain(key);
    for (const key of Object.keys(registry.unregisteredTermKeys)) {
      expect(keys, key).toContain(key);
      expect(named.has(key), key).toBe(false);
    }
    const covered = new Set([...named, ...Object.keys(registry.unregisteredTermKeys)]);
    expect([...covered].sort()).toEqual(keys);
  });

  it("catches an events word of every term key it names", () => {
    const events = termFile("events", "en-US");
    for (const t of registry.terms) {
      if (t.termKey === null) continue;
      const forms = FORMS.map((f) => events[t.termKey as string]?.[f] ?? "");
      const caught = forms.some((w) =>
        termHits(registry, w, "text").some((h) => h.rule === t.code),
      );
      expect(caught, `${t.code} and ${forms.join(", ")}`).toBe(true);
    }
    const occasion = FORMS.map((f) => events[registry.occasion.termKey]?.[f] ?? "");
    expect(occasion.every((w) => occasionTextHits(registry, w).length > 0)).toBe(true);
  });

  it("catches no core word of G2", () => {
    const core = termFile("core", "en-US");
    for (const [key, forms] of Object.entries(core)) {
      for (const word of Object.values(forms)) {
        expect(termHits(registry, word, "text"), `${key}: ${word}`).toEqual([]);
        expect(termHits(registry, word, "identifier"), `${key}: ${word}`).toEqual([]);
        expect(occasionTextHits(registry, word), `${key}: ${word}`).toEqual([]);
        expect(namingHits(registry, word, "text"), `${key}: ${word}`).toEqual([]);
      }
    }
  });

  it("puts names in snake form", () => {
    expect(toSnakeName("runOfShow")).toBe("run_of_show");
    expect(toSnakeName("run-of-show")).toBe("run_of_show");
    expect(toSnakeName("app.run_of_show")).toBe("app_run_of_show");
    expect(toSnakeName("BEOList")).toBe("beo_list");
    expect(toSnakeName("/venues/{id}")).toBe("venues_id");
    expect(toSnakeName("@xos/industry-pack-events")).toBe("xos_industry_pack_events");
  });

  it("flags event identifiers and leaves generic ones", () => {
    const flagged: Record<string, string[]> = {
      run_of_show_id: ["run_of_show"],
      runOfShow: ["run_of_show"],
      "run-of-show": ["run_of_show"],
      showcaller_links: ["showcaller"],
      show_date: ["show"],
      v_show: ["show"],
      shows: ["show"],
      showDay: ["show_day"],
      advance_packets: ["advance"],
      ADV: ["advance"],
      riders: ["rider"],
      home_venue_id: ["venue"],
      crew_registrations: ["crew"],
      stagehands: ["stage"],
      artist_person_id: ["artist"],
      sponsor_assets: ["sponsor"],
      guestList: ["guest_list"],
      beo_id: ["beo"],
      loadIn: ["load_in"],
      load_out_at: ["load_out"],
      settlement_lines: ["settlement"],
      daySheet: ["day_sheet"],
      call_sheet_id: ["call_sheet"],
      catering_counts: ["catering"],
      credential_category_id: ["credential"],
      production_template: ["production"],
      hospitality_record_key: ["hospitality"],
      set_times: ["set_time"],
      xos_send_advance_reminders: ["advance"],
      xos_prune_showcaller_link_tokens: ["showcaller"],
    };
    for (const [name, expected] of Object.entries(flagged)) {
      expect(rules(registry, name, "identifier"), name).toEqual(expected);
    }
    for (const name of [
      "showModal",
      "setShowDetails",
      "show",
      "shift_no_shows",
      "mark_shift_no_show",
      "show_if",
      "advanced_filters",
      "cash_advance",
      "release_stage",
      "product_funnel_stages",
      "staged_upload_bucket",
      "artistry",
      "loadInput",
      "setTime",
      "setList",
      "api_credentials",
      "oauthCredentials",
      "is_production_env",
      "production_url",
      "domain_event_types",
      "stakeholder_pack_events",
    ]) {
      expect(rules(registry, name, "identifier"), name).toEqual([]);
    }
  });

  it("flags event words in text and leaves generic ones", () => {
    const flagged: Record<string, string[]> = {
      "Upcoming shows": ["show"],
      Show: ["show"],
      "Tonight's show starts at eight.": ["show"],
      "Edit the run of show": ["run_of_show"],
      "Send the advance": ["advance"],
      "Upload a rider": ["rider"],
      "Choose a venue": ["venue"],
      "Crew members": ["crew"],
      "Main stage": ["stage"],
      Stage: ["stage"],
      "Add an artist": ["artist"],
      "Sponsor assets": ["sponsor"],
      "Guest list": ["guest_list"],
      "Approve the BEO": ["beo"],
      "Load-in starts at 6": ["load_in"],
      "Load out": ["load_out"],
      "Show settlement": ["settlement", "show"],
      "Day sheet": ["day_sheet"],
      "Call sheet": ["call_sheet"],
      Catering: ["catering"],
      Showcaller: ["showcaller"],
      "Issue a credential": ["credential"],
      Production: ["production"],
      Hospitality: ["hospitality"],
      "Show day": ["show_day"],
      "Upload a tech pack": ["tech_pack"],
    };
    for (const [text, expected] of Object.entries(flagged)) {
      expect(rules(registry, text, "text"), text).toEqual(expected);
    }
    for (const text of [
      "Show more",
      "Show archived items",
      "This page shows the list of shifts.",
      "Mark as a no-show",
      "Pay in advance",
      "Advanced settings",
      "Advance to the next step",
      "Cash advances",
      "Pipeline stage",
      "At this stage of the review",
      "Artistic direction",
      "Load in the background",
      "Set time zone",
      "Invalid credentials",
      "API credentials",
      "Deploy to production",
      "Production environment",
      "production",
      "Payment settlement",
      "Project type",
    ]) {
      expect(rules(registry, text, "text"), text).toEqual([]);
    }
  });

  it("reports each hit with its word and its place", () => {
    expect(termHits(registry, "app.run_of_show_items", "identifier")).toEqual([
      { rule: "run_of_show", match: "run_of_show", index: 4 },
    ]);
    expect(termHits(registry, "Pick a venue.", "text")).toEqual([
      { rule: "venue", match: "venue", index: 7 },
    ]);
  });
});

describe("occasion rule", () => {
  it("flags the occasion names of the plan", () => {
    expect(isOccasionName(registry, "app.projects.event_type_id")).toBe(true);
    expect(isOccasionName(registry, "event_scale")).toBe(true);
    expect(isOccasionName(registry, "p_event_scale")).toBe(true);
    expect(isOccasionName(registry, "event_day_type")).toBe(true);
    expect(isOccasionName(registry, "app.projects.event_audience")).toBe(true);
    expect(isOccasionName(registry, "app.event_types")).toBe(true);
    expect(isOccasionName(registry, "app.event_project_profiles")).toBe(true);
    expect(isOccasionName(registry, "app.record_event")).toBe(true);
    expect(isOccasionName(registry, "eventVenue")).toBe(true);
    expect(isOccasionName(registry, "old_event_dates")).toBe(true);
  });

  it("leaves technical event names", () => {
    expect(isOccasionName(registry, "domain_event_types")).toBe(false);
    expect(isOccasionName(registry, "private.domain_event_types")).toBe(false);
    expect(isOccasionName(registry, "trigger_event_type")).toBe(false);
    expect(isOccasionName(registry, "webhook_event_type")).toBe(false);
    expect(isOccasionName(registry, "p_event_type")).toBe(false);
    expect(isOccasionName(registry, "app.webhook_endpoint_events.event_type")).toBe(false);
    expect(isOccasionName(registry, "event_type")).toBe(false);
    expect(isOccasionName(registry, "workforce_event_kind")).toBe(false);
    expect(isOccasionName(registry, "stakeholder_pack_events")).toBe(false);
    expect(isOccasionName(registry, "domain_event_scale")).toBe(false);
  });

  it("flags a column by the table its foreign key references", () => {
    expect(
      isOccasionName(registry, "app.offers.event_type_id", { references: "app.event_types" }),
    ).toBe(true);
    expect(
      isOccasionName(registry, "app.webhook_endpoint_events.event_type", {
        references: "private.domain_event_types",
      }),
    ).toBe(false);
  });

  it("flags the Event record kind and the Event cost center kind", () => {
    expect(isOccasionValue(registry, "Event")).toBe(true);
    expect(isOccasionValue(registry, "Task")).toBe(false);
    expect(isOccasionValue(registry, "Event", "app.cost_center_kind")).toBe(true);
    expect(isOccasionValue(registry, "Overhead", "app.cost_center_kind")).toBe(false);
    expect(isOccasionValue(registry, "Event", "app.view_type")).toBe(false);
  });

  it("flags every event word in core text", () => {
    expect(
      occasionTextHits(registry, "Events this week. Add an event.").map((h) => h.match),
    ).toEqual(["Events", "event"]);
    expect(occasionTextHits(registry, "Eventually")).toEqual([]);
    expect(registry.occasion.textScope).toEqual(["core_catalogs", "help", "email"]);
  });

  it("flags evento and eventos in es-US catalogs and help", () => {
    const es = { scope: "core_catalogs", locale: "es-US" };
    expect(
      occasionTextHits(registry, "Eventos de hoy. Agrega un evento.", es).map((h) => h.match),
    ).toEqual(["Eventos", "evento"]);
    expect(occasionTextHits(registry, "Eventualmente", es)).toEqual([]);
    expect(
      occasionTextHits(registry, "Un evento", { scope: "help", locale: "es-US" }),
    ).toHaveLength(1);
    expect(occasionTextHits(registry, "Un evento", { scope: "help", locale: null })).toHaveLength(
      1,
    );
    expect(occasionTextHits(registry, "Un evento", { scope: "email", locale: "es-US" })).toEqual(
      [],
    );
    expect(occasionTextHits(registry, "Un evento", { scope: "help", locale: "en-US" })).toEqual([]);
    expect(occasionTextHits(registry, "Un evento", { scope: null, locale: "es-US" })).toEqual([]);
    // The English word stays flagged in es-US files, where it appears untranslated.
    expect(occasionTextHits(registry, "Webhook events", es)).toHaveLength(1);
    const events = termFile("events", "es-US")[registry.occasion.termKey] ?? {};
    for (const f of FORMS)
      expect(occasionTextHits(registry, events[f] ?? "", es), f).toHaveLength(1);
    const core = termFile("core", "es-US");
    for (const [key, forms] of Object.entries(core)) {
      for (const word of Object.values(forms)) {
        expect(occasionTextHits(registry, word, es), `${key}: ${word}`).toEqual([]);
      }
    }
  });

  it("reads the locale of a path from its locale folder", () => {
    expect(localeOfPath("packages/i18n/messages/es-US/projects.json")).toBe("es-US");
    expect(localeOfPath("apps/gateway/help/articles/en-US/a.md")).toBe("en-US");
    expect(localeOfPath("apps/compass/targets/es.lproj/Localizable.strings")).toBe("es-US");
    expect(localeOfPath("apps/compass/src/help/content.generated.ts")).toBeNull();
  });
});

describe("naming rule", () => {
  it("passes the allowed pack names", () => {
    for (const name of [
      "stakeholder_pack",
      "app.stakeholder_packs",
      "stakeholder_pack_items",
      "industry_pack_code",
      "app.org_industry_packs",
      "industryPack",
      "industry-packs/events/pack.yaml",
      "@xos/industry-pack-events",
      "pack.yaml",
      "package_id",
      "packet_id",
      "backpack",
    ]) {
      expect(namingHits(registry, name, "identifier"), name).toEqual([]);
    }
    for (const text of [
      "Industry packs",
      "New stakeholder pack",
      "Packaging",
      "Advance packet",
      "-- industry-pack: core",
      "-- industry-pack: events",
      "industry-pack: events",
      "import { loadManifest } from '@xos/industry-pack-kit'",
      "@xos/industry-pack-events",
      "industry-packs/events/web",
      "industry-packs/events/pack.yaml",
      "app/[org]/(industry-pack-events)/page.tsx",
      "stakeholder-pack",
      "stakeholder-packs/links",
      "Read pack.yaml first.",
    ]) {
      expect(namingHits(registry, text, "text"), text).toEqual([]);
    }
  });

  it("fails a bare pack name", () => {
    expect(namingHits(registry, "packs", "identifier")).toEqual([
      { rule: "industry_pack_naming", match: "packs", index: 0 },
    ]);
    for (const name of [
      "app.projects.packs",
      "pack_code",
      "packId",
      "xos_queue_due_pack_schedules",
      "manifest/pack.json",
      "packs/pack.yaml",
      "industry-packs/events/packs/pack.yaml",
    ]) {
      expect(namingHits(registry, name, "identifier").length, name).toBe(1);
    }
    expect(namingHits(registry, "packs/pack.yaml", "identifier")).toEqual([
      { rule: "industry_pack_naming", match: "packs", index: 0 },
    ]);
    for (const text of ["packs/pack.yaml", "Open the pack", "pack-events", "@xos/pack-kit"]) {
      expect(namingHits(registry, text, "text").length, text).toBe(1);
    }
    expect(namingHits(registry, "Manage packs", "text").map((h) => h.match)).toEqual(["packs"]);
    expect(namingHits(registry, "Pack", "text").length).toBe(1);
  });

  it("knows the stakeholder pack names in use before 6.0", () => {
    const legacy = registry.naming.legacy;
    expect(legacy.code).toBe("industry_pack_naming_legacy");
    expect(legacy.routes).toEqual(["/share/pack"]);
    expect(legacy.names.has("pack_id")).toBe(true);
    // Bare words stay under the naming rule: a new local name `pack` is not told apart from an old one.
    expect(legacy.names.has("pack")).toBe(false);
    expect(legacy.names.has("packs")).toBe(false);
    for (const name of [
      "packId",
      "pack_id",
      "PackItemKind",
      "app.queue_due_pack_schedules",
      "/share/pack",
      "/share/pack?x=1",
      "Path=/share/pack",
      "?reason=pack_grant",
    ]) {
      expect(isLegacyPackName(registry, name), name).toBe(true);
    }
    for (const name of [
      "packIdList",
      "pack",
      "/share/packs",
      "/share/package/pack",
      "auroraPack.buy",
    ]) {
      expect(isLegacyPackName(registry, name), name).toBe(false);
    }
  });
});

describe("parseTermRegistry", () => {
  it("lists every problem", () => {
    const broken = termsText
      .replace("  - code: rider\n", "  - code: venue\n")
      .replace(
        /identifier: ["']\(\^\|_\)hospitality\(_\|\$\)["']/,
        "identifier: '(^|_)(hospitality'",
      )
      .replace(/identifier: ["']\(\^\|_\)backlines\?\(_\|\$\)["']/, "identifier: '(x)?'")
      .replace("term_key: closeout", "term_key: visitor");
    expect(() => parseTermRegistry(broken)).toThrow(
      /Term venue is listed twice\.[\s\S]*Term key visitor is named by term settlement and listed as unregistered\.[\s\S]*hospitality\.identifier: Invalid regular expression[\s\S]*Term backline: the identifier pattern matches the empty string\./,
    );
  });

  it("reads case-sensitive excludes", () => {
    const production = registry.terms.find((t) => t.code === "production");
    expect(production?.textExclude.at(-1)?.flags).toBe("");
    expect(production?.text.flags).toBe("i");
  });

  it("checks the legacy pack names", () => {
    const twice = termsText.replace("      - pack_id\n", "      - pack_id\n      - pack_id\n");
    expect(() => parseTermRegistry(twice)).toThrow(/pack_id is listed twice/);
    const clean = termsText.replace(
      "      - pack_id\n",
      "      - pack_identity_card\n      - share_link\n",
    );
    expect(() => parseTermRegistry(clean)).toThrow(/share_link breaks no naming rule/);
    const own = termsText.replace(
      "code: industry_pack_naming_legacy",
      "code: industry_pack_naming",
    );
    expect(() => parseTermRegistry(own)).toThrow(/the code is the rule's own/);
  });

  it("rejects an unknown field and a bad occasion pattern", () => {
    expect(() =>
      parseTermRegistry(termsText.replace("version: 1", "version: 1\nextra: true")),
    ).toThrow();
    expect(() =>
      parseTermRegistry(termsText.replace(/identifier: (["'])\^\(p_/, "identifier: $1(p_")),
    ).toThrow();
  });
});
