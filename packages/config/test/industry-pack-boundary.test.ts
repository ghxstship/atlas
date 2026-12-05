import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import {
  loadTermRegistry,
  loadWireAllowlist,
} from "../../schemas/src/industry-pack-boundary/index.ts";
import {
  areaOf,
  countByArea,
  countByRule,
  createContext,
  inScope,
  isScanned,
  isV1Surface,
  acceptsWireValues,
  isWireName,
  ruleCodes,
  scanFile,
  scanFiles,
  textScopeOf,
  tokenize,
  tokenizeSql,
  tokenizeYaml,
  tokenRules,
  wireRest,
  WIRE_REFERENCE_RULE,
  ZERO_TARGET_EXCLUDED,
  type BoundaryContext,
  type Finding,
  type TextScope,
  type TokenKind,
} from "../src/industry-pack-boundary.ts";

// Fixtures are stored as `<repository path>.fx`, so the repository's own formatters and lints leave
// them as written.
const FIXTURES = fileURLToPath(new URL("./industry-pack-boundary/fixtures/", import.meta.url));
const fixturePaths = (readdirSync(FIXTURES, { recursive: true }) as string[])
  .map((p) => p.split("\\").join("/"))
  .filter((p) => p.endsWith(".fx"))
  .map((p) => p.slice(0, -".fx".length));
const readFixture = (path: string) => readFileSync(`${FIXTURES}${path}.fx`, "utf8");

let ctx: BoundaryContext;
beforeAll(() => {
  ctx = createContext(loadTermRegistry(), loadWireAllowlist());
});

const rulesOf = (kind: TokenKind, value: string, scope: TextScope | null = null) =>
  tokenRules(ctx, { kind, value }, scope).map(([rule]) => rule);

const brief = (findings: readonly Finding[]) =>
  findings.map((f) => `${f.file}:${f.line} ${f.rule} ${f.match}`);

describe("scope of gate B1", () => {
  it("covers every packages workspace, the four apps and the supabase core folders", () => {
    for (const path of [
      "packages/ui/src/button.tsx",
      "packages/schemas/capabilities.yaml",
      "packages/i18n/messages/en-US/shell.json",
      "apps/atlas/app/page.tsx",
      "apps/gateway/ia/sitemap.yaml",
      "apps/compass/app/index.tsx",
      "apps/console/app/page.tsx",
      "canon/import/src/index.ts",
      "supabase/functions/_vendor/chunks/data.js",
      "supabase/functions/api-token/index.ts",
      "supabase/seeds/demo.sql",
      "supabase/templates/invite.html",
      "supabase/migrations/904200001_new.sql",
    ]) {
      expect(inScope(path), path).toBe(true);
    }
  });

  it("leaves out the docs app, released migrations, canon source, the boundary itself and build output", () => {
    for (const path of [
      "apps/docs/app/page.tsx",
      "supabase/migrations/904190999_notification_kind_seed.sql",
      "supabase/migrations/0150_xpms_canon_seed.sql",
      "supabase/tests/0001.test.sql",
      "canon/source/phases.csv",
      "docs/plans/release-6.0-ghost-ship.md",
      "packages/schemas/industry-pack-boundary/terms.yaml",
      "packages/schemas/industry-pack-boundary/baseline.json",
      "packages/schemas/industry-pack-boundary/pl-enum-audit.yaml",
      "packages/schemas/industry-pack-boundary/ownership-seed.yaml",
      "packages/schemas/test/industry-pack-boundary/pl-enum-audit.test.ts",
      "packages/schemas/ownership.yaml",
      "packages/schemas/src/industry-pack-boundary/model.ts",
      "packages/config/src/industry-pack-boundary.ts",
      "packages/config/test/industry-pack-boundary/fixtures/apps/atlas/x.tsx.fx",
      "packages/i18n/terms/events/en-US.json",
      "packages/i18n/test/industry-pack-terms.test.ts",
      "apps/atlas/.next/server/page.js",
      "packages/ui/node_modules/x/index.js",
    ]) {
      expect(inScope(path), path).toBe(false);
    }
  });

  it("reads code, data, SQL and text files and skips images and styles", () => {
    expect(isScanned("packages/ui/src/a.tsx")).toBe(true);
    expect(isScanned("packages/sdk-python/src/a.py")).toBe(true);
    expect(isScanned("apps/compass/targets/en.lproj/Localizable.strings")).toBe(true);
    expect(isScanned("packages/icons/registry/atlas.txt")).toBe(true);
    expect(isScanned("apps/atlas/public/venue.png")).toBe(false);
    expect(isScanned("packages/ui/src/styles.css")).toBe(false);
    expect(isScanned("packages/ui/Makefile")).toBe(false);
  });

  it("knows the occasion text scope of catalogs, help and email", () => {
    expect(textScopeOf("packages/i18n/messages/es-US/projects.json")).toBe("core_catalogs");
    expect(textScopeOf("apps/compass/targets/es.lproj/Localizable.strings")).toBe("core_catalogs");
    expect(textScopeOf("apps/gateway/help/articles/en-US/a.md")).toBe("help");
    expect(textScopeOf("apps/compass/src/help/content.generated.ts")).toBe("help");
    expect(textScopeOf("packages/email/src/templates/layout.tsx")).toBe("email");
    expect(textScopeOf("supabase/templates/invite.html")).toBe("email");
    expect(textScopeOf("packages/ui/src/a.tsx")).toBeNull();
  });

  it("reports by area", () => {
    expect(areaOf("packages/ui/src/a.tsx")).toBe("packages/ui");
    expect(areaOf("supabase/seeds/a.sql")).toBe("supabase/seeds");
  });
});

describe("tokenizers", () => {
  it("reads identifiers, literals and JSX text of code, and no comments", () => {
    const tokens = tokenize(
      "packages/demo/src/a.tsx",
      '// rider\nconst crewName = `x${y}tail`;\n/* venue */ const el = <b title="T">Hi there</b>;\nconst r = /stage/;',
    );
    const values = tokens.map((t) => `${t.kind}:${t.value}:${t.line}`);
    expect(values).toContain("name:crewName:2");
    expect(values).toContain("string:x:2");
    expect(values).toContain("string:tail:2");
    expect(values).toContain("string:T:3");
    expect(values).toContain("text:Hi there:3");
    expect(values.some((v) => /rider|venue|stage/.test(v))).toBe(false);
  });

  it("reads JSON keys with their key paths, and falls back to lines when JSON does not parse", () => {
    const tokens = tokenize("packages/demo/a.json", '{"a":{"b":["x","y"],"n":1}}');
    expect(tokens).toEqual([
      { kind: "name", value: "a", line: 0, key: "a" },
      { kind: "name", value: "b", line: 0, key: "a.b" },
      { kind: "string", value: "x", line: 0, key: "a.b[0]" },
      { kind: "string", value: "y", line: 0, key: "a.b[1]" },
      { kind: "name", value: "n", line: 0, key: "a.n" },
    ]);
    expect(tokenize("packages/demo/b.json", "// comment\n{ a: 1 }").map((t) => t.kind)).toEqual([
      "string",
      "string",
    ]);
  });

  it("reads YAML keys, scalars, flow lists and block scalars, and no comments", () => {
    const tokens = tokenizeYaml(
      [
        "# rider",
        "a: 'one' # venue",
        "list: [x, 'y']",
        "- item",
        "body: >-",
        "  folded text",
        "",
        "next: &anchor",
        '"quoted key": value',
      ].join("\n"),
    );
    expect(tokens.map((t) => `${t.kind}:${t.value}:${t.line}`)).toEqual([
      "name:a:2",
      "string:one:2",
      "name:list:3",
      "string:x:3",
      "string:y:3",
      "string:item:4",
      "name:body:5",
      "text:folded text:6",
      "name:next:8",
      "name:quoted key:9",
      "string:value:9",
    ]);
  });

  it("reads SQL names, escaped strings and dollar-quoted bodies, and no comments", () => {
    const tokens = tokenizeSql(
      "/* venue\n */ select \"Quoted\".col, 'it''s' -- crew\nfrom $body$ select 'x' $body$",
    );
    expect(tokens.map((t) => `${t.kind}:${t.value}:${t.line}`)).toEqual([
      "name:select:2",
      "name:Quoted.col:2",
      "string:it's:2",
      "name:from:3",
      "name:select:3",
      "string:x:3",
    ]);
  });

  it("reads Python triple-quoted strings, Swift block comments, list lines and CSV cells", () => {
    expect(
      tokenize("packages/demo/a.py", "x = '''multi\nline'''\n# venue\ny").map(
        (t) => `${t.kind}:${t.value}:${t.line}`,
      ),
    ).toEqual(["name:x:1", "string:multi\nline:1", "name:y:4"]);
    expect(
      tokenize("packages/demo/a.swift", '/* venue */ let s = "a\\"b"').map((t) => t.value),
    ).toEqual(["let", "s", 'a\\"b']);
    expect(tokenize("packages/demo/a.csv", 'a,"b"\n\nc').map((t) => t.value)).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(tokenize("packages/demo/a.txt", "one two\n").map((t) => t.value)).toEqual(["one two"]);
    expect(tokenize("packages/demo/a.png", "venue")).toEqual([]);
  });

  it("reads Markdown front matter as YAML and HTML without tags, styles or template fields", () => {
    expect(
      tokenize("apps/atlas/help/a.md", "---\ntitle: T\n---\n\nBody").map((t) => t.value),
    ).toEqual(["title", "T", "Body"]);
    expect(tokenize("apps/atlas/help/b.md", "No front matter").map((t) => t.line)).toEqual([1]);
    expect(
      tokenize(
        "supabase/templates/a.html",
        "<style>\n.venue{}\n</style><p>Hello &amp; {{ .Name }}</p>",
      ).map((t) => `${t.value}:${t.line}`),
    ).toEqual(["Hello:3"]);
  });
});

describe("rules of a token", () => {
  it("accepts the wire names of API v1", () => {
    for (const value of [
      "venue_id",
      "home_venue_id",
      "/venues",
      "/venues/",
      "/api/v1/venues/",
      "ADV",
      "advancing.packet.read",
      "advancing",
    ]) {
      expect(isWireName(ctx, value), value).toBe(true);
      expect(rulesOf("string", value), value).toEqual([]);
    }
    for (const value of ["/venues/{id}", "/v1/venues?x=1"]) {
      expect(rulesOf("string", value), value).toEqual([]);
    }
    expect(isWireName(ctx, "/venuesx")).toBe(false);
    expect(rulesOf("name", "venueId")).toEqual(["venue"]);
  });

  it("checks the part of a path after an allowlisted prefix", () => {
    expect(wireRest(ctx, "/venues/rider-upload")).toBe("/rider-upload");
    expect(rulesOf("string", "/venues/rider-upload")).toEqual(["rider"]);
    expect(rulesOf("string", "/v1/venues/foo/artists")).toEqual(["artist"]);
    expect(rulesOf("string", "/api/v1/venues/{venueId}")).toEqual(["venue"]);
  });

  it("accepts a display-form v1 value only as a whole name or string in code", () => {
    // `Catering` and `Guest List` are v1 enum values, `Crew` a v1 tag and enum value.
    for (const value of ["Catering", "Guest List", "Crew"]) {
      expect(isWireName(ctx, value), value).toBe(false);
      expect(rulesOf("string", value), value).toEqual([]);
    }
    expect(rulesOf("name", "Crew")).toEqual([]);
    // Not as text, not in a text scope and not in UI markup.
    expect(rulesOf("text", "Catering")).toEqual(["catering"]);
    expect(rulesOf("string", "Guest List", "core_catalogs")).toEqual(["guest_list"]);
    expect(
      tokenRules(ctx, { kind: "string", value: "Crew" }, null, null, false).map(([r]) => r),
    ).toEqual(["crew"]);
    expect(acceptsWireValues("packages/api/src/app.ts")).toBe(true);
    expect(acceptsWireValues("packages/sdk-ts/src/types.ts")).toBe(true);
    expect(acceptsWireValues("packages/sdk-python/src/xos/models.py")).toBe(true);
    expect(acceptsWireValues("apps/atlas/lib/labels.ts")).toBe(false);
    expect(acceptsWireValues("packages/ia/src/nav.ts")).toBe(false);
    expect(acceptsWireValues("apps/atlas/components/nav.tsx")).toBe(false);
    expect(acceptsWireValues("packages/i18n/messages/en-US/nav.json")).toBe(false);
    expect(acceptsWireValues("apps/atlas/help/crew.md")).toBe(false);
  });

  it("counts display-form v1 values in code off the v1 surface", () => {
    const code = scanFile(
      ctx,
      "apps/atlas/src/probe.ts",
      'const label = "Venue"; const r = "Rider"; const k = "Guest List";',
    );
    expect(code.map((f) => f.rule).sort()).toEqual(["guest_list", "rider", "venue"]);
    const api = scanFile(ctx, "packages/api/src/probe.ts", 'const k = "Guest List";');
    expect(api).toEqual([]);
  });

  it("counts wire words used as display text in UI files and catalogs", () => {
    const tsx = scanFile(
      ctx,
      "apps/atlas/src/probe.tsx",
      'export const P = () => <p><b>Venue</b><i>Guest List</i><u>Crew</u></p>; const l = "Rider";',
    );
    expect(tsx.map((f) => f.rule).sort()).toEqual(["crew", "guest_list", "rider", "venue"]);
    const catalog = scanFile(
      ctx,
      "packages/i18n/messages/en-US/probe.json",
      JSON.stringify({ a: "Venue", b: "Guest List", c: "Event", d: "Catering", crew: "x" }),
    );
    // The key `crew` is also the v1 module code; a catalog key is display, so it counts.
    expect(catalog.map((f) => f.rule).sort()).toEqual([
      "catering",
      "crew",
      "guest_list",
      "occasion",
      "venue",
    ]);
  });

  it("accepts v1 operationIds and schema names, and the SDK names derived from them", () => {
    for (const value of [
      "runsOfShow.list",
      "runsOfShow",
      "RunsOfShowResource",
      "RunOfShow",
      "#/components/schemas/RunOfShow",
      "AdvanceAllocation",
    ]) {
      expect(isWireName(ctx, value), value).toBe(true);
      expect(rulesOf("name", value), value).toEqual([]);
    }
    // A new name with the same words is still counted.
    expect(rulesOf("name", "RunOfShowCard")).toEqual(["run_of_show"]);
    expect(isWireName(ctx, "#/components/schemas/RunOfShowCard")).toBe(false);
  });

  it("counts wire references off the v1 surface under wire_reference, once per term", () => {
    const off = (kind: TokenKind, value: string) =>
      tokenRules(ctx, { kind, value }, null, null, false, false);
    expect(off("string", "venue_id")).toEqual([["wire_reference", "venue", "venue"]]);
    expect(off("name", "venue_id")).toEqual([["wire_reference", "venue", "venue"]]);
    expect(off("string", "/api/v1/venues/")).toEqual([["wire_reference", "venues", "venue"]]);
    expect(off("string", "advancing.packet.read").map(([r, , t]) => [r, t])).toEqual([
      ["wire_reference", "advance"],
    ]);
    expect(off("string", "#/components/schemas/RunOfShow").map(([r, , t]) => [r, t])).toEqual([
      ["wire_reference", "run_of_show"],
    ]);
    // After a wire path prefix the prefix is a wire reference and the rest is checked on its own.
    expect(off("string", "/venues/rider-upload").map(([r, , t]) => [r, t ?? r])).toEqual([
      ["rider", "rider"],
      ["wire_reference", "venue"],
    ]);
    // A bare word that is also a module code may be a local variable: it counts under its term.
    expect(off("name", "advancing")).toEqual([["advance", "advancing"]]);
    expect(off("string", "advancing").map(([r]) => r)).toEqual(["wire_reference"]);
    // On the v1 surface wire names stay exempt.
    expect(tokenRules(ctx, { kind: "string", value: "venue_id" }, null, null, true, true)).toEqual(
      [],
    );
    expect(isV1Surface("packages/api/src/app.ts")).toBe(true);
    expect(isV1Surface("packages/sdk-ts/src/index.ts")).toBe(true);
    expect(isV1Surface("packages/sdk-python/src/xos/client.py")).toBe(true);
    expect(isV1Surface("packages/data/src/database.types.ts")).toBe(true);
    expect(isV1Surface("packages/data/src/places.ts")).toBe(false);
    expect(isV1Surface("apps/atlas/src/a.ts")).toBe(false);
  });

  it("counts a v1 schema name as a wire reference only when imported from the API or an SDK", () => {
    const imported = scanFile(
      ctx,
      "apps/atlas/src/probe.ts",
      [
        'import type { RunOfShow } from "@xos/sdk-ts";',
        'import * as api from "@xos/api/contract";',
        "export const a: RunOfShow | null = null;",
        "export const b: api.Venue | null = null;",
      ].join("\n"),
    );
    expect(imported.map((f) => `${f.line} ${f.rule} ${f.term ?? ""}`)).toEqual([
      "1 wire_reference run_of_show",
      "3 wire_reference run_of_show",
      "4 wire_reference venue",
    ]);
    // A core type or variable that shares the spelling counts under its term.
    const local = scanFile(
      ctx,
      "apps/atlas/src/probe.ts",
      [
        'import type { Venue } from "@xos/data/places";',
        "export const Venue = 1;",
        "export type RunOfShow = string;",
      ].join("\n"),
    );
    expect(local.map((f) => `${f.line} ${f.rule}`)).toEqual([
      "1 venue",
      "2 venue",
      "3 run_of_show",
    ]);
    // In the API package the same import is exempt.
    expect(
      scanFile(ctx, "packages/api/src/probe.ts", 'import type { RunOfShow } from "@xos/sdk-ts";'),
    ).toEqual([]);
  });

  it("leaves wire_reference out of the 6.0 target of zero", () => {
    expect(ruleCodes(ctx.registry).at(-1)).toBe(WIRE_REFERENCE_RULE);
    expect([...ZERO_TARGET_EXCLUDED]).toEqual([WIRE_REFERENCE_RULE]);
  });

  it("applies the occasion rule to occasion names and not to technical event names", () => {
    for (const name of [
      "event_type_id",
      "eventTypeId",
      "event_types",
      "app.projects.event_type_id",
      "event_scale",
      "p_event_scale",
      "event_day_type",
      "eventAudience",
      "/projects/:id/event_scale",
    ]) {
      expect(rulesOf("name", name), name).toEqual(["occasion"]);
    }
    for (const name of [
      "domain_event_types",
      "trigger_event_type",
      "webhook_event_type",
      "p_event_type",
      "event_type",
      "recordEvent",
      "workforce_event_kind",
    ]) {
      expect(rulesOf("name", name), name).toEqual([]);
    }
    expect(rulesOf("name", "record_event")).toEqual(["occasion"]);
  });

  it("applies the occasion text rule only in catalogs, help and email", () => {
    expect(rulesOf("text", "Upcoming events")).toEqual([]);
    expect(tokenRules(ctx, { kind: "text", value: "Upcoming events" }, "help")).toEqual([
      ["occasion", "events"],
    ]);
    expect(tokenRules(ctx, { kind: "string", value: "events" }, "core_catalogs")).toEqual([
      ["occasion", "events"],
    ]);
    expect(tokenRules(ctx, { kind: "string", value: "clock.event" }, "core_catalogs")).toEqual([]);
  });

  it("applies the naming rule for pack", () => {
    expect(rulesOf("name", "stakeholder_pack_id")).toEqual([]);
    expect(rulesOf("name", "industryPackCode")).toEqual([]);
    expect(rulesOf("name", "industry-packs/events/pack.yaml")).toEqual([]);
    expect(rulesOf("name", "packs")).toEqual(["industry_pack_naming"]);
    expect(rulesOf("name", "packIdList")).toEqual(["industry_pack_naming"]);
    expect(rulesOf("text", "Manage packs")).toEqual(["industry_pack_naming"]);
    expect(rulesOf("text", "New stakeholder pack")).toEqual([]);
  });

  it("counts stakeholder pack names in use before 6.0 apart, and new ones under the naming rule", () => {
    const legacy = ["industry_pack_naming_legacy"];
    for (const name of [
      "packId",
      "p_pack_id",
      "PACK_LINK_TOKEN",
      "parsePackGrants",
      "refusals.pack_item_unavailable",
      "./pack-editor-dialog",
      "apps/atlas/app/share/pack/[token]/page.tsx",
      "/share/pack/[token]/open",
      "https://atlas.test/share/pack/",
    ]) {
      expect(rulesOf("name", name), name).toEqual(legacy);
    }
    expect(rulesOf("string", "/share/pack/unsubscribe/")).toEqual(legacy);
    for (const name of [
      "packIdList",
      "packs",
      "/share/packs",
      "projects.outsideAccess.pack",
      "PACK_DIRECTORY",
      "apps/atlas/app/share/pack/[token]/pack-grid.tsx",
    ]) {
      expect(rulesOf("name", name), name).toEqual(["industry_pack_naming"]);
    }
    // Display text takes the stakeholder pack wording, so it is never legacy.
    expect(rulesOf("text", "Revoke pack")).toEqual(["industry_pack_naming"]);
  });

  it("checks a capitalized name-like string as text too, and a lowercase verb only as a name", () => {
    // "Show" is the v1 tag of the operating-day operations, so the wire allowlist accepts it in code.
    expect(rulesOf("string", "Show")).toEqual([]);
    expect(rulesOf("string", "Show", "core_catalogs")).toEqual(["show"]);
    expect(rulesOf("string", "show")).toEqual([]);
    expect(rulesOf("string", "Headliner")).toEqual(["headliner"]);
    expect(rulesOf("string", "shows")).toEqual(["show"]);
    expect(rulesOf("string", "Show more")).toEqual([]);
    expect(rulesOf("string", "Tonight's show and the crew")).toEqual(["show", "crew"]);
    expect(rulesOf("string", "   ")).toEqual([]);
  });

  it("counts a token once per rule and caches its result", () => {
    const first = tokenRules(ctx, { kind: "text", value: "venue venue Venue" }, null);
    expect(first).toEqual([["venue", "venue"]]);
    expect(tokenRules(ctx, { kind: "text", value: "venue venue Venue" }, null)).toBe(first);
  });
});

describe("scanning files", () => {
  it("finds exactly the fixture findings", () => {
    const result = scanFiles(ctx, fixturePaths, readFixture);
    expect(result.files).toBe(13);
    expect(brief(result.findings)).toEqual([
      "apps/atlas/help/articles/en-US/sites.md:3 occasion event",
      "apps/atlas/help/articles/en-US/sites.md:8 show Tonight's show",
      "apps/atlas/help/articles/es-US/sites.md:3 occasion evento",
      "apps/compass/targets/Localizable.strings:3 occasion Event",
      // Off the v1 surface a wire code in a string counts under wire_reference, once per term.
      "packages/demo/registry/nav.yaml:3 wire_reference run_of_show",
      "packages/demo/registry/nav.yaml:4 run_of_show Run of show",
      "packages/demo/registry/nav.yaml:5 wire_reference advancing",
      "packages/demo/registry/nav.yaml:6 venue venue",
      "packages/demo/registry/nav.yaml:8 day_sheet day sheet",
      "packages/demo/registry/routes.txt:2 advance advancing",
      "packages/demo/src/client.py:2 crew crew",
      "packages/demo/src/client.py:3 festival festival",
      "packages/demo/src/site-card.tsx:4 venue venue",
      "packages/demo/src/site-card.tsx:4 wire_reference venue",
      "packages/demo/src/site-card.tsx:4 venue venue",
      "packages/demo/src/site-card.tsx:4 wire_reference venue",
      "packages/demo/src/site-card.tsx:5 occasion eventScale",
      "packages/demo/src/site-card.tsx:6 wire_reference venues",
      "packages/demo/src/site-card.tsx:6 wire_reference venue",
      "packages/demo/src/site-card.tsx:7 load_in Load-in",
      "packages/demo/src/site-card.tsx:10 crew Crew",
      "packages/demo/src/site-card.tsx:10 venue venue",
      "packages/demo/src/site-card.tsx:10 occasion eventScale",
      "packages/demo/src/site-card.tsx:16 industry_pack_naming packs",
      "packages/i18n/messages/en-US/demo.json:0 occasion events",
      "packages/i18n/messages/en-US/demo.json:0 occasion events",
      "packages/i18n/messages/en-US/demo.json:0 industry_pack_naming pack",
      "packages/i18n/messages/es-US/demo.json:0 occasion eventos",
      "packages/i18n/messages/es-US/demo.json:0 occasion evento",
      "supabase/migrations/904200001_new.sql:2 headliner headliners",
      "supabase/seeds/demo.sql:2 occasion event_type_id",
      "supabase/seeds/demo.sql:2 rehearsal Rehearsal",
      "supabase/seeds/demo.sql:3 occasion app.projects.event_scale",
      // A core seed that writes the v1 enum value `Catering` is off the v1 surface, so it counts.
      "supabase/seeds/demo.sql:4 catering catering",
      "supabase/seeds/demo.sql:4 backline backline",
      "supabase/seeds/demo.sql:5 green_room green room",
      "supabase/templates/invite.html:4 occasion event",
    ]);
    expect(result.counts["occasion"]).toBe(12);
    expect(result.counts["venue"]).toBe(4);
    expect(result.counts["setlist"]).toBe(0);
    expect(result.counts["wire_reference"]).toBe(6);
    expect(Object.keys(result.counts)).toEqual(ruleCodes(ctx.registry));
    expect(countByArea(result.findings)[0]).toEqual(["packages/demo", 20]);
  });

  it("checks the path of a file once", () => {
    const findings = scanFile(ctx, "apps/atlas/app/(app)/[org]/advancing/page.tsx", "export {};");
    expect(brief(findings)).toEqual([
      "apps/atlas/app/(app)/[org]/advancing/page.tsx:0 advance advancing",
    ]);
  });

  it("accepts a listed Aurora request pack string only in its own file", () => {
    const source = JSON.stringify({ settings: { billing: { auroraPack: { buy: "Buy a pack" } } } });
    expect(scanFile(ctx, "packages/i18n/messages/en-US/shell.json", source)).toEqual([]);
    expect(brief(scanFile(ctx, "packages/i18n/messages/en-US/other.json", source))).toEqual([
      "packages/i18n/messages/en-US/other.json:0 industry_pack_naming pack",
      "packages/i18n/messages/en-US/other.json:0 industry_pack_naming pack",
    ]);
  });

  it("accepts an occasion word under a listed technical event key", () => {
    const withKey = createContext(ctx.registry, {
      ...ctx.allowlist,
      technicalEventKeys: [
        {
          file: "packages/i18n/messages/en-US/a.json",
          key: "hooks.title",
          meaning: "Webhook events.",
        },
      ],
    });
    const source = JSON.stringify({ hooks: { title: "Webhook events", other: "Events" } });
    expect(brief(scanFile(withKey, "packages/i18n/messages/en-US/a.json", source))).toEqual([
      "packages/i18n/messages/en-US/a.json:0 occasion Events",
    ]);
  });

  it("reads evento and eventos in es-US catalogs and help, and nowhere else", () => {
    const source = JSON.stringify({ a: "Próximos eventos", b: "Eventualmente" });
    expect(brief(scanFile(ctx, "packages/i18n/messages/es-US/a.json", source))).toEqual([
      "packages/i18n/messages/es-US/a.json:0 occasion eventos",
    ]);
    expect(scanFile(ctx, "packages/i18n/messages/en-US/a.json", source)).toEqual([]);
    expect(scanFile(ctx, "packages/email/src/templates/a.tsx", "<p>Al evento</p>;")).toEqual([]);
    expect(scanFile(ctx, "packages/ui/src/a.ts", 'const a = "Al evento";')).toEqual([]);
    // A help body that holds both locales has no locale folder, so it reads every pattern.
    expect(
      brief(scanFile(ctx, "apps/compass/src/help/content.generated.ts", 'const a = "Al evento";')),
    ).toEqual(["apps/compass/src/help/content.generated.ts:1 occasion evento"]);
  });

  it("counts every rule, zero included", () => {
    const counts = countByRule(
      [{ file: "a", line: 1, rule: "venue", match: "venue", token: "venue" }],
      ["venue", "crew"],
    );
    expect(counts).toEqual({ venue: 1, crew: 0 });
  });
});
