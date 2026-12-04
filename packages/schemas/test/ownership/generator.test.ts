import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { Catalog, isCatalogPath, KINDS, type SourceFiles } from "../../src/ownership/catalog.ts";
import { classify, type Entry, type G36Audit, type Seed } from "../../src/ownership/classify.ts";
import { countEntries, renderOwnership, scalar } from "../../src/ownership/render.ts";
import {
  balanced,
  literals,
  parseMigration,
  splitTopLevel,
  stripComments,
} from "../../src/ownership/sql.ts";
import {
  parseHelp,
  parseI18n,
  parseOpenApi,
  parseSitemap,
  routeOfFile,
} from "../../src/ownership/surfaces.ts";
import {
  isOccasion,
  MIXED_TERM_CODES,
  nameTerms,
  termLexicon,
  textTerms,
  valueTerms,
} from "../../src/ownership/terms.ts";

/** G1 generator test: the scan registers every catalog object exactly once, and its rules classify as documented. */

const file = (path: string, text: string) => ({ path, text: () => text });

const MAIN_SQL = `
-- industry-pack: core
create type app.project_day_type as enum ('Travel', 'Load In', 'Show', 'Off');
create type app.task_state as enum ('Open', 'Done');
create type app.cost_center_kind as enum ('Department', 'Event');
create type private.row_pair as (left_id uuid, right_id uuid);
create table app.projects (
  id uuid primary key,
  name text not null,
  event_scale text,
  constraint projects_name check (name <> '')
);
create table if not exists app.tasks (
  id uuid primary key,
  state app.task_state not null default 'Open'
);
create table app.riders (id uuid primary key, notes text);
create table app.venues (id uuid primary key);
create table app.days (id uuid primary key, kind app.project_day_type);
create table xpms.dim_department (code text primary key, label text);
insert into xpms.dim_department (code, label) values ('HOS', 'Hospitality'), ('FIN', 'Finance');
create table xpms.dim_urn_namespace (code text primary key);
insert into xpms.dim_urn_namespace (code) values ('org');
comment on table app.tasks is 'A show of hands; not a value.';
create or replace function app.list_tasks(p_project uuid) returns setof app.tasks
language sql stable as $$ select * from app.tasks where state = 'Open' $$;
create or replace function app.task_guard() returns trigger language plpgsql as $fn$
begin
  -- 'Show' in a comment is not a literal
  perform private.refuse('advance_packet_sent');
  return new;
end $fn$;
create function private.old_helper(p_x int) returns int language sql as $$ select p_x $$;
`;

const LATER_SQL = `
alter table app.tasks add column if not exists venue_id uuid, add column note text default 'none';
alter type app.task_state add value if not exists 'Blocked';
create or replace function app.list_tasks(p_project uuid, p_limit int) returns setof app.tasks
language sql stable as $$ select * from app.tasks limit p_limit $$;
drop function if exists private.old_helper(int);
`;

const BRANCH_A_SQL = `
-- industry-pack: core
alter table app.tasks add column crew_size int;
create type app.wave_state as enum ('Draft', 'Sent');
create table app.offer_waves (id uuid primary key, state app.wave_state);
create function app.send_wave(p_event_scale text) returns void language sql as $$ select 1 $$;
`;

const BRANCH_B_SQL = `
-- industry-pack: events
create type app.wave_state as enum ('Draft', 'Sent');
create table app.sponsor_offers (id uuid primary key);
`;

const SITEMAP = `
schemaVersion: 1
nodes:
  - id: group.production
    kind: group
    label: nav.atlas.groups.production
    children:
      - id: show
        kind: item
        module: show
        route: /{org}/show
        children:
          - id: show.cues
            kind: item
            route: /{org}/show/cues
      - id: tasks
        kind: item
        route: /{org}/tasks
      - id: places.venues
        kind: item
        route: /{org}/venues
`;

const COMPASS_SITEMAP = `
schemaVersion: 1
contentBlocks:
  - id: guest-list
    label: nav.compass.content.guestList
nodes:
  - id: sponsor-hub
    kind: item
    route: /sponsor-hub
    visibility: { sponsor: full }
`;

const OPENAPI = JSON.stringify({
  paths: {
    "/tasks": { get: { operationId: "tasks.list", tags: ["Work"] }, parameters: [] },
    "/advance-packets": { post: { operationId: "advance_packets.create", tags: ["Advancing"] } },
    "/venues": { get: { operationId: "venues.list", tags: ["Places"] } },
    "/crew/shifts": { get: { tags: ["Crew"] } },
  },
});

const HELP_EN = `---
title: Tasks
nodes: [tasks]
---
Create tasks for your team.
`;
const HELP_SHOW = `---
title: Show
nodes: [show, show.cues]
---
Call cues during the show.
`;
const HELP_MIXED = `---
title: Places
nodes: [places.venues]
---
Add the venue and its load-in times.
`;

const mainSource: SourceFiles = {
  source: "main",
  files: [
    file("supabase/migrations/0100_base.sql", MAIN_SQL),
    file("supabase/migrations/0200_later.sql", LATER_SQL),
    file("apps/atlas/ia/sitemap.yaml", SITEMAP),
    file("apps/compass/ia/sitemap.yaml", COMPASS_SITEMAP),
    file("apps/atlas/app/(shell)/[org]/tasks/page.tsx", ""),
    file("apps/atlas/app/(shell)/[org]/show/page.tsx", ""),
    file("apps/atlas/app/(shell)/[org]/riders/[riderId]/page.tsx", ""),
    file("apps/compass/app/(tabs)/today.tsx", ""),
    file("apps/compass/app/_layout.tsx", ""),
    file(
      "packages/i18n/messages/en-US/work.json",
      JSON.stringify({ a: "Tasks", b: { c: "Book in advance" } }),
    ),
    file("packages/i18n/messages/es-US/work.json", JSON.stringify({ a: "Tareas" })),
    file("packages/i18n/messages/en-US/show.json", JSON.stringify({ a: "Run of show" })),
    file(
      "packages/i18n/messages/en-US/places.json",
      JSON.stringify({ a: "Venue", b: "Show more" }),
    ),
    file("packages/i18n/messages/es-US/places.json", JSON.stringify({ a: "Recinto" })),
    file("apps/atlas/help/articles/en-US/tasks.md", HELP_EN),
    file("apps/atlas/help/articles/es-US/tasks.md", "---\nnodes: [tasks]\n---\nTareas.\n"),
    file("apps/atlas/help/articles/en-US/show.md", HELP_SHOW),
    file("apps/atlas/help/articles/en-US/places.md", HELP_MIXED),
    file("packages/api/openapi/v1.json", OPENAPI),
  ],
};

const branchA: SourceFiles = {
  source: "pl-1-waves",
  files: [
    file("supabase/migrations/905000101_waves.sql", BRANCH_A_SQL),
    file("apps/atlas/app/(shell)/[org]/waves/page.tsx", ""),
    file("apps/atlas/app/(shell)/[org]/tasks/page.tsx", ""),
  ],
};
const branchB: SourceFiles = {
  source: "pl-2-sponsors",
  files: [file("supabase/migrations/905000201_sponsors.sql", BRANCH_B_SQL)],
};

const seed: Seed = {
  version: 1,
  items: [
    {
      id: "M04",
      item: "project_days",
      split: { core: "Core day table.", events: "Day types become lookups." },
      mixed: { tables: ["app.days"], types: ["app.project_day_type"] },
    },
    {
      id: "M01",
      item: "projects",
      split: { core: "Core project.", events: "Event columns to a profile." },
      mixed: { tables: ["app.projects"] },
    },
  ],
  overrides: [{ kind: "table", id: "app.venues", class: "core", reason: "fixture" }],
};
const g36: G36Audit = {
  types: [
    { name: "app.wave_state", branch: "pl-1-waves", class: "core", action: "keep_enum" },
    { name: "app.wave_state", branch: "pl-9-attempt-x", class: "events", action: "keep_enum" },
  ],
};

function build(): { catalog: Catalog; entries: Entry[] } {
  const catalog = new Catalog();
  catalog.add(mainSource);
  catalog.add(branchA);
  catalog.add(branchB);
  return { catalog, entries: classify({ catalog, seed, g36 }) };
}

const entryOf = (entries: Entry[], kind: Entry["kind"], id: string): Entry => {
  const found = entries.filter((e) => e.kind === kind && e.id === id);
  expect(found).toHaveLength(1);
  return found[0] as Entry;
};

describe("ownership generator", () => {
  it("registers every catalog object exactly once", () => {
    const { catalog, entries } = build();
    const keys = entries.map((e) => `${e.kind} ${e.id}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.sort()).toEqual(
      catalog
        .list()
        .map((o) => `${o.kind} ${o.id}`)
        .sort(),
    );
    const counts = countEntries(entries);
    expect(counts.total).toBe(catalog.objects.size);
    for (const kind of KINDS) expect(counts.by_kind[kind].total).toBeGreaterThan(0);
  });

  it("keeps main as the only source of a main object a branch alters, and joins branches that both create one", () => {
    const { entries } = build();
    expect(entryOf(entries, "table", "app.tasks").sources).toEqual(["main"]);
    expect(entryOf(entries, "route", "atlas:/{org}/tasks").sources).toEqual(["main"]);
    expect(entryOf(entries, "type", "app.wave_state").sources).toEqual([
      "pl-1-waves",
      "pl-2-sponsors",
    ]);
    expect(entryOf(entries, "route", "atlas:/{org}/waves").sources).toEqual(["pl-1-waves"]);
  });

  it("merges re-created functions and flags dropped ones", () => {
    const { catalog, entries } = build();
    expect(catalog.list("function").filter((f) => f.id === "app.list_tasks")).toHaveLength(1);
    expect(entryOf(entries, "function", "private.old_helper").dropped).toBe(true);
    expect(entryOf(entries, "function", "app.list_tasks").dropped).toBeUndefined();
  });

  it("applies the seed, overrides and the G36 audit before the term rules", () => {
    const { entries } = build();
    expect(entryOf(entries, "table", "app.days")).toMatchObject({
      class: "mixed",
      basis: "seed:M04",
    });
    expect(entryOf(entries, "type", "app.project_day_type").split?.events).toBe(
      "Day types become lookups.",
    );
    expect(entryOf(entries, "table", "app.venues")).toMatchObject({
      class: "core",
      basis: "override",
    });
    expect(entryOf(entries, "type", "app.wave_state")).toMatchObject({
      class: "core",
      basis: "g36:keep_enum",
    });
  });

  it("classifies database objects by name, values, columns, seed rows and bodies", () => {
    const { entries } = build();
    expect(entryOf(entries, "table", "app.riders")).toMatchObject({
      class: "events",
      basis: "name",
    });
    expect(entryOf(entries, "table", "app.sponsor_offers").class).toBe("events");
    expect(entryOf(entries, "type", "app.task_state")).toMatchObject({
      class: "core",
      basis: "values",
    });
    const tasks = entryOf(entries, "table", "app.tasks");
    expect(tasks).toMatchObject({ class: "mixed", basis: "columns" });
    expect(tasks.split?.columns).toEqual(["venue_id", "crew_size"]);
    expect(entryOf(entries, "table", "xpms.dim_department")).toMatchObject({
      class: "mixed",
      basis: "seed-rows",
    });
    expect(entryOf(entries, "table", "xpms.dim_urn_namespace")).toMatchObject({
      class: "core",
      basis: "seed-rows",
    });
    expect(entryOf(entries, "function", "app.task_guard")).toMatchObject({
      class: "mixed",
      basis: "body",
    });
    expect(entryOf(entries, "function", "app.task_guard").split?.literals).toEqual([
      "advance_packet_sent",
    ]);
    expect(entryOf(entries, "function", "app.list_tasks")).toMatchObject({ class: "core" });
    expect(entryOf(entries, "function", "app.send_wave")).toMatchObject({
      class: "mixed",
      basis: "params",
    });
    expect(entryOf(entries, "type", "private.row_pair")).toMatchObject({
      class: "core",
      type_kind: "composite",
    });
  });

  it("classifies surfaces by module, parent, audience, node, twin and tag", () => {
    const { entries } = build();
    expect(entryOf(entries, "sitemap_node", "atlas:show")).toMatchObject({
      class: "events",
      basis: "module:show",
    });
    expect(entryOf(entries, "sitemap_node", "atlas:show.cues").class).toBe("events");
    expect(entryOf(entries, "sitemap_node", "atlas:places.venues").class).toBe("mixed");
    expect(entryOf(entries, "sitemap_node", "atlas:tasks").class).toBe("core");
    expect(entryOf(entries, "sitemap_node", "compass:sponsor-hub")).toMatchObject({
      basis: "audience",
    });
    expect(entryOf(entries, "sitemap_node", "compass:block:guest-list").class).toBe("events");
    expect(entryOf(entries, "route", "atlas:/{org}/show")).toMatchObject({
      class: "events",
      basis: "node:atlas:show",
    });
    expect(entryOf(entries, "route", "atlas:/{org}/riders/{riderId}")).toMatchObject({
      class: "events",
      basis: "path",
    });
    expect(entryOf(entries, "route", "compass:/today").class).toBe("core");
    expect(entryOf(entries, "i18n_file", "messages/en-US/work.json").class).toBe("core");
    expect(entryOf(entries, "i18n_file", "messages/en-US/show.json").basis).toBe("event-catalog");
    expect(entryOf(entries, "i18n_file", "messages/en-US/places.json").split?.events).toMatch(
      /^1 strings/,
    );
    expect(entryOf(entries, "i18n_file", "messages/es-US/places.json")).toMatchObject({
      class: "mixed",
      basis: "twin:messages/en-US/places.json",
    });
    expect(entryOf(entries, "help_article", "atlas:en-US/tasks.md").class).toBe("core");
    expect(entryOf(entries, "help_article", "atlas:es-US/tasks.md").basis).toBe(
      "twin:atlas:en-US/tasks.md",
    );
    expect(entryOf(entries, "help_article", "atlas:en-US/show.md")).toMatchObject({
      class: "events",
      basis: "nodes",
    });
    expect(entryOf(entries, "help_article", "atlas:en-US/places.md").class).toBe("mixed");
    expect(entryOf(entries, "api_operation", "advance_packets.create")).toMatchObject({
      class: "events",
      basis: "tag",
    });
    expect(entryOf(entries, "api_operation", "venues.list")).toMatchObject({
      class: "mixed",
      basis: "name",
    });
    expect(entryOf(entries, "api_operation", "GET /crew/shifts").class).toBe("mixed");
    expect(entryOf(entries, "api_operation", "tasks.list").class).toBe("core");
  });

  it("renders a register that parses back with each object once and counts that match", () => {
    const { entries } = build();
    const text = renderOwnership(
      entries,
      {
        origin_main: "abc",
        main: "tree",
        branches: { "pl-1-waves": "123" },
        excluded_branches: { x: "why" },
      },
      "2026-12-04",
    );
    const doc = parse(text) as {
      counts: { total: number };
      objects: Record<string, { id: string }[]>;
    };
    const ids = Object.entries(doc.objects).flatMap(([kind, list]) =>
      list.map((e) => `${kind} ${e.id}`),
    );
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(entries.length);
    expect(doc.counts.total).toBe(entries.length);
    expect(
      renderOwnership(
        [],
        { origin_main: "a", main: "b", branches: {}, excluded_branches: {} },
        "d",
      ),
    ).toContain("table: []");
  });

  it("refuses a seed that names a missing object or a mixed override without a split", () => {
    const catalog = new Catalog();
    catalog.add(mainSource);
    const missing: Seed = {
      version: 1,
      items: [
        {
          id: "M99",
          item: "x",
          split: { core: "a", events: "b" },
          events: { functions: ["app.nope"] },
        },
      ],
    };
    expect(() => classify({ catalog, seed: missing, g36: { types: [] } })).toThrow(
      /M99 names function app.nope/,
    );
    const bad: Seed = {
      version: 1,
      items: [],
      overrides: [{ kind: "table", id: "app.tasks", class: "mixed", reason: "x" }],
    };
    expect(() => classify({ catalog, seed: bad, g36: { types: [] } })).toThrow(/has no split/);
    const gone: Seed = {
      version: 1,
      items: [],
      overrides: [{ kind: "table", id: "app.gone", class: "core", reason: "x" }],
    };
    expect(() => classify({ catalog, seed: gone, g36: { types: [] } })).toThrow(/app.gone/);
  });
});

describe("ownership readers", () => {
  it("reads SQL statements without comments and with quoted text intact", () => {
    expect(stripComments("select 'a--b' -- gone\n/* gone */x")).toBe("select 'a--b' \nx");
    expect(literals("values ('it''s', 'b')")).toEqual(["it's", "b"]);
    expect(balanced("f(a, (b), ')')", 1)).toBe("a, (b), ')'");
    expect(balanced("f(a", 1)).toBe("a");
    expect(splitTopLevel("a int, b numeric(4, 2), c text default ','")).toEqual([
      "a int",
      "b numeric(4, 2)",
      "c text default ','",
    ]);
    const facts = parseMigration(MAIN_SQL);
    expect(facts.tables.map((t) => t.id)).toContain("app.projects");
    expect(facts.tables.find((t) => t.id === "app.projects")?.columns.map((c) => c.name)).toEqual([
      "id",
      "name",
      "event_scale",
    ]);
    expect(facts.functions.find((f) => f.id === "app.task_guard")?.literals).toEqual([
      "advance_packet_sent",
    ]);
    expect(facts.inserts.map((i) => i.table)).toEqual([
      "xpms.dim_department",
      "xpms.dim_urn_namespace",
    ]);
    expect(
      parseMigration("create function app.f() returns int language sql begin atomic select 1; end;")
        .functions,
    ).toHaveLength(1);
    expect(
      parseMigration("create function app.g() returns int language sql return 1;").functions[0]
        ?.literals,
    ).toEqual([]);
    expect(parseMigration("drop table if exists app.a, app.b;").order.map((o) => o.id)).toEqual([
      "app.a",
      "app.b",
    ]);
  });

  it("reads routes, sitemaps, help, i18n and v1", () => {
    expect(routeOfFile("apps/gateway/app/page.tsx")?.route).toBe("/");
    expect(routeOfFile("apps/atlas/app/[org]/[[...slug]]/page.tsx")?.route).toBe(
      "/{org}/{...slug}",
    );
    expect(routeOfFile("apps/compass/app/(tabs)/index.tsx")?.route).toBe("/");
    expect(routeOfFile("apps/compass/app/+native-intent.tsx")).toBeNull();
    expect(routeOfFile("apps/compass/app/screen.ts")).toBeNull();
    expect(routeOfFile("apps/atlas/app/layout.tsx")).toBeNull();
    expect(routeOfFile("apps/docs/app/page.tsx")).toBeNull();
    expect(parseSitemap("console", "nodes: [{ kind: item }]")).toEqual([]);
    expect(parseHelp("apps/atlas/help/articles/en-US/a.md", "no frontmatter")?.nodes).toEqual([]);
    expect(parseHelp("apps/atlas/help/a.md", "")).toBeNull();
    expect(parseI18n("packages/i18n/other/en-US/a.json", "{}")).toBeNull();
    expect(parseOpenApi("{}")).toEqual([]);
    expect(isCatalogPath("packages/api/openapi/v1.json")).toBe(true);
    expect(isCatalogPath("packages/api/src/index.ts")).toBe(false);
  });

  it("reads its terms from the G5 registry, with context excludes and the occasion rule", () => {
    const { registry } = termLexicon();
    const codes = new Set(registry.terms.map((t) => t.code));
    for (const code of MIXED_TERM_CODES) expect(codes.has(code), code).toBe(true);
    expect(nameTerms("app.run_of_show").map((t) => t.term)).toEqual(["run_of_show"]);
    expect(nameTerms("runsOfShow").map((t) => t.term)).toEqual(["run_of_show"]);
    expect(nameTerms("shift_no_shows")).toEqual([]);
    expect(nameTerms("credential_kind", "integration_connections")).toEqual([]);
    expect(nameTerms("credential_kind")).toEqual([
      { term: "credential", strength: "mixed", core: "access badge" },
    ]);
    expect(nameTerms("rider_items")[0]?.strength).toBe("events");
    expect(valueTerms("Book in advance")).toEqual([]);
    expect(textTerms("Book in advance")).toEqual([]);
    expect(valueTerms("Load In").map((t) => t.term)).toEqual(["load_in"]);
    expect(valueTerms("Show").map((t) => t.term)).toEqual(["show"]);
    expect(textTerms("Show more")).toEqual([]);
    expect(nameTerms("categories")).toEqual([]);
    expect(isOccasion("event_scale")).toBe(true);
    expect(isOccasion("p_event_audience")).toBe(true);
    expect(isOccasion("domain_event_type")).toBe(false);
    expect(isOccasion("event_type")).toBe(false);
    expect(isOccasion("event_types", "app.event_types")).toBe(true);
    expect(isOccasion("event_type_id", "app.days.event_type_id", "app.event_types")).toBe(true);
    expect(isOccasion("event_type_id", "app.days.event_type_id")).toBe(false);
    expect(scalar("app.x")).toBe("app.x");
    expect(scalar("yes")).toBe('"yes"');
    expect(scalar("a b")).toBe('"a b"');
    expect(scalar(3)).toBe("3");
  });
});
