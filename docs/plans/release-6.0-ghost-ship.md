# Release 6.0: the 5.0 Packages and the Ghost Ship Platform, Shipped Together

- Status: Proposed, for the owner's approval
- Date: 2026-12-04
- Decision record: [ADR 0170](../adr/0170-industry-neutral-core-and-industry-packs.md) (Proposed)
- Measured map: [core-and-packs-map.md](../architecture/core-and-packs-map.md)
- Linear: RRR-243 (this plan); the 5.0 build stays under RRR-245
- Basis: origin/main at 796061564 (tag v4.20.0), the 40 local `pl-*` branches, and five layer maps (database, surfaces, vocabulary, configuration, API) read on 2026-12-04. Every count marked "measured" was read from the tree; every count marked "estimate" was classified by name, comment or seed and is firmed up by work package G1. Every size is an estimate.

## 1. Goal

The owner, 2026-12-04:

> "Let's just do this correctly. Create a comprehensive plan now so that we can ship 5.0 and the ghost ship model as 6.0 together so 5.0 and prior is already 6.0 compliant."

This plan reads that goal as three commitments:

1. **One release.** There is no 5.0 tag. Release 6.0 contains every post-launch package (PL1 to PL68) and the ghost ship platform, and it ships through one release train.
2. **The ghost ship platform.** XOS becomes an industry-neutral platform: one web app (Atlas), one field app (Compass), one external portal (Gateway), one operator console (Console) and one data model. Live events is industry pack one. Later packs (conferences, touring, film and TV, venue operations, construction, facilities) add a manifest, seed rows and pack tables, and reuse everything else.
3. **"5.0 and prior is already 6.0 compliant."** At the 6.0 tag, every event concept in the tree, from 4.x and from every PL package, is owned by the events pack. Nothing event-specific is left in core code, core tables, core navigation or core wording without being registered to the events pack. This is proven by automated checks that block the merge (section 4), not by review.

## 2. What 6.0 contains

| Part                   | Contents                                                                                                                                                                                                                                                                                                                    |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The 5.0 packages       | All 68 post-launch packages that pass review, each conforming to the boundary. As of 2026-12-04, 11 are approved (PL9, PL12, PL16, PL22, PL23, PL24, PL25, PL26, PL28, PL32, PL35); the rest are review-blocked, mid-implementation or not started. 40 local `pl-*` branches exist for 39 package numbers (measured).       |
| The platform core      | A pack registry, per-org pack installation, project types, phase sets, lookup domains in place of event-valued enums, record-kind schemas, an ownership register, navigation merged from pack manifests, a vocabulary term layer over i18n, pack-gated row-level security, and a Console page that installs packs.          |
| The events pack        | `packs/events`: the manifest, nav fragments for Atlas, Gateway and Compass, the moved catalogs (advancing, show, hospitality), term values (Venue, Crew, Show, Advance), the canon seed (9 phases, 35 criteria, departments, disciplines, roles, tiers), help articles, and pack UI registered through `packages/pack-kit`. |
| The proof              | Boundary gates at zero, a core-only build that runs with no pack, a test-only fixture pack that adds a second industry with zero core edits, and an events-org regression snapshot that shows an events org sees exactly what it saw in 4.20.                                                                               |
| The commercial surface | A pack picker at sign-up, packs in `plans.yaml` and the offering, a new marketing lockstep subject, a neutral Compass store listing, help articles tagged by pack, and the Pack definition in the AI-drafted Terms.                                                                                                         |

Not in 6.0: a second shipped industry pack, API v2, renamed wire names (section 13).

## 3. Target architecture

### 3.1 Repository shape

```
apps/
  atlas/     one web app. Core routes under app/[org]/...; events routes in the (pack-events) route group
  gateway/   one external portal. Pack tabs in the (pack-events) route group
  compass/   one field app and one store binary; pack screens in (pack-events); gating at runtime
  console/   adds tenants/[orgId]/packs (install, suspend, version, audited)
  docs/
packages/
  pack-kit/  NEW. Manifest zod schema, loader, merger, validator, and every contribution registry:
             nav icons, create menu, peek, inbox describers, dashboard tiles, Today blocks,
             Gateway tab components, Compass screens; ownership register types
  ia/        loadSitemap(core, fragments[]); closed enums become base lists a manifest extends
  i18n/      core catalogs plus the term layer (terms/core/<locale>.json)
  schemas/   plans.yaml gains packs; ownership.yaml is the single list of owners;
             pack-boundary/terms.yaml and wire-allowlist.yaml feed the gates
  api/       v1 frozen; catalog/packs.ts maps each operation to its pack outside the digest
  (every other package stays core and must not import packs/*)
packs/
  events/    NEW workspace @xos/pack-events
    pack.yaml                          the manifest (3.2)
    sitemap/atlas.yaml gateway.yaml compass.yaml
    messages/<locale>/{advancing,show,hospitality,...}.json   moved from packages/i18n
    terms/<locale>.json                Site -> Venue, Workforce -> Crew, Prepare -> Advance, ...
    canon/                             seed source: phase set, criteria, departments, roles, tiers
    help/                              pack help articles moved from packages/help
    web/ gateway/ native/              pack UI, reached only through pack-kit registries
  _fixture-construction/               test-only second pack; never published or deployed
supabase/
  migrations/  one directory; every migration above 904190999 carries `-- pack: core|events`
  tests/       pgTAP, including pack_boundary and pack-gated RLS
```

Import rule: core packages and core route folders never import `packs/*` or `@xos/pack-*`. Apps reach a pack only through the registries in `packages/pack-kit`, wired in `apps/*/packs.config.ts`. A pack may import core. The Next.js and Expo Router file routers need routes inside the app, so route groups are the boundary and the import rule is a path rule.

### 3.2 The pack manifest

`packs/<code>/pack.yaml`, validated by the `packages/pack-kit` zod schema and compiled at build time into `packs.generated.ts` for each app, the same way the sitemaps compile today:

```yaml
code: events # ^[a-z][a-z0-9-]{1,30}$, a row in app.packs
version: 1.0.0
requires_core: ">=6.0.0 <7"
label_key: packs.events.name
modules: # owns these capability_modules rows (and every new PL event module)
  - { code: show, permissions_prefix: show }
  - { code: advancing, permissions_prefix: advancing }
  - { code: hospitality, permissions_prefix: hospitality }
  - { code: credentials-events, extends: credentials } # core credential engine, event presets
plan_features: [advancing, upl_export]
phase_sets: [events.xpms] # 9 phases and 35 criteria, the rows already in xpms
record_kinds: [Rehearsal, Strike, Event]
lookups: # values for the former enums, by core lookup domain
  project_day_type: [Load In, Show, Load Out, Rehearsal]
  scope_kind: [Standing Venue, Show]
  external_role_type: [Artist, Artist Representative, Sponsor]
  space_booking_purpose: [Green Room, Dressing Room, Production Office, Hospitality Suite]
  # every one of the about 35 domains (G19)
canon:
  {
    departments: canon/departments.yaml,
    disciplines: canon/disciplines.yaml,
    roles: canon/roles.yaml,
  }
terms: terms/
nav: { atlas: sitemap/atlas.yaml, gateway: sitemap/gateway.yaml, compass: sitemap/compass.yaml }
personas: [producer, production-coordinator]
external_role_types: [artist, artist-representative, sponsor]
compass_audiences: [artist, artist-representative, sponsor]
conditions: [offered-guest-list, offered-hospitality]
contributions:
  dashboard_tiles: [today:doors, showDay]
  create_menu: [runOfShow, advancePacket]
  today_blocks:
    [
      day-sheet,
      run-of-show,
      set-time,
      hospitality,
      guest-list,
      show-day-schedule,
      activation-schedule,
      entitlement-checklist,
      load-in-and-load-out-windows,
    ]
  gateway_tabs:
    [
      run-of-show,
      rider,
      set-times,
      hospitality,
      guest-list,
      activation-schedule,
      proof-of-performance,
      entitlements,
      asset-approvals,
      settlement,
      advance,
    ]
api_tags: [Advancing, Show] # ownership only; the v1 wire format does not change
help: help/
```

Every pack is in every build. Which org has which pack is runtime data (`app.org_packs`), so switching a pack for an org needs no deploy. This extends the module pattern that already exists in Atlas (`NavContext.disabledModules`, and `requireModuleNode` returning 404).

### 3.3 Database extension points

| Need             | Today (measured)                                                                                              | 6.0 shape                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pack identity    | No pack, industry or vertical concept in any schema (0 hits)                                                  | `app.packs(code, version)`, `app.org_packs(org_id, pack_code, installed_at, suspended_at)`, `app.capability_modules.pack_code`, `app.org_has_pack(org, code)`                                                                                                                                                                                                                                   |
| Ownership        | Implicit                                                                                                      | `private.object_owners(kind, schema, name, pack_code)`, generated from the `-- pack:` migration headers plus `private.register_pack_object()` calls; pgTAP requires an owner for every table, type, function and lookup row                                                                                                                                                                     |
| Canon            | 97 xpms tables, global (no `org_id`), seeded with live-events content; 243 foreign-key clauses reference xpms | `pack_code` (default `core`) on dim_phase, dim_act, dim_gate_criterion, dim_department, dim_discipline, dim_team, dim_tier, dim_touchpoint, dim_record_kind, dim_record_subtype, role, elements, operational_domain, emergency_protocol and the std and production_template tables. Event rows are tagged `events`; no canon text is edited. Readers filter through `xpms.visible_for_org(org)` |
| Phases and gates | 9 global phases, 35 criteria, checked as data by `app.gate_evidence` and `app.pass_gate`                      | `xpms.phase_set(code, pack_code)`, `phase_set_id` on dim_phase and dim_gate_criterion, `app.projects.phase_set_id` (existing rows get `events.xpms`). Core ships a minimal neutral phase set (decision D8)                                                                                                                                                                                      |
| Project typing   | `app.event_types`; `app.projects.event_type_id`, `event_scale`, `event_audience`                              | `app.project_types(pack_code)`; `app.projects.project_type_id`; `app.event_project_profiles(project_id, event_scale, event_audience)` owned by events; `event_type_id` served to v1 through a compatibility view                                                                                                                                                                                |
| Typed vocabulary | 35 of 328 enums carry event values                                                                            | `app.lookup_values(domain, code, pack_code, label_key)` with a trigger-checked text foreign key; each event-valued enum column is swapped in 906 (expand, backfill, contract inside 6.0). Machine-state enums with no domain words stay enums                                                                                                                                                   |
| Record kinds     | 26 global kinds with 1:1 extension tables; 4 hard-coded Build and Strike comparisons and 1 on phase OPR       | `pack_code` on kinds and subtypes; `is_build` and `is_teardown` flags replace the comparisons; `app.record_kind_schemas(kind, json_schema)` and `app.records.attributes jsonb` validated by trigger, so later packs add no 1:1 tables                                                                                                                                                           |
| Places           | `venues`, `venue_id`, `place_specs` with rigging, dock and house power                                        | Table and column names stay (v1 wire). Core wording becomes Site; the events term maps Site to Venue. Rigging, dock and power move to `app.place_event_specs` (events)                                                                                                                                                                                                                          |
| Permissions      | `advancing.*` 7, `credentials.*` 7, `show.*` 5, `hospitality.*` 5 codes                                       | Codes kept. `private.permission_prefix_owner(prefix, pack_code)`; pack role seeds run only for orgs with the pack                                                                                                                                                                                                                                                                               |
| Custom fields    | 13 target tables; no kind or type scoping                                                                     | `project_type_id` and `record_kind` scoping columns, plus reference types (vendor, place, asset)                                                                                                                                                                                                                                                                                                |
| Access           | `app.org_module_states` turns modules off, but every table, enum and RPC exists for every org                 | Pack-gated helper `private.require_pack(code)`; about 98 pack RPCs (estimate) call it; pack tables' policies read `app.org_has_pack`. An org without the pack reads no pack rows and calls no pack RPC                                                                                                                                                                                          |

### 3.4 Vocabulary layer over i18n

- **Term tokens.** Core catalogs use `{term:site}`, `{term:workforce}`, `{term:partner}`, `{term:prepare}` and a closed list of about 40 terms (estimate). Neutral values live in `packages/i18n/terms/core/<locale>.json`; pack values in `packs/events/terms/<locale>.json`; an org override in `app.org_term_overrides`, extending the `verbiage_terms` pattern.
- **Resolution order.** Org override, then the org's primary pack, then core. The resolver sits inside the existing message loader for Atlas, Gateway, Compass and email. Compass resolves at runtime, not as a build constant.
- **Catalog moves.** `advancing.json` (923 strings), `show.json` (488) and `hospitality.json` (353) move to `packs/events/messages`. About 1,136 event strings in core files (estimate) are rewritten with tokens or moved under pack keys.
- **Canon labels** already come from data (`xpms.canon_labels` through `apps/atlas/lib/canon/labels.ts`) and gain `pack_code`.
- **What never changes.** API wire names, table and column names, permission codes, phase codes such as `ADV`, and URL slugs. Display words change freely; wire words do not.

### 3.5 Frozen API (v1)

- v1 stays byte-identical against `packages/api/src/catalog/frozen-v1.digest.json` (1,307 frozen operations). The digest hashes each whole operation object, so even a tag or summary edit on a frozen operation fails gate 20. The plan expects zero entries in `catalog/corrections.ts`.
- Where the database moves, v1 handlers read through compatibility views: `Project.event_type_id` is served from `project_type_id`; `event_scale` and `event_audience` are joined from `app.event_project_profiles`. Contract snapshot tests on fixtures prove every touched operation returns the same bytes before and after.
- `catalog/packs.ts` maps each operationId to core or events, outside the digest. The 193 event-shaped operations (measured) are owned by events.
- A v1 call to a pack operation for an org without the pack returns the existing module-disabled error. No new error code.
- No v2 and no neutral aliases in 6.0. A v2 with neutral names is a later release with its own ADR.

### 3.6 Navigation from manifests

1. `packages/ia`: `parseSitemap` becomes `loadSitemap(core, fragments[])`; it merges by group, project tab, engagement tab set, content block and persona, then runs `validateSitemap` on the merged tree.
2. ATLAS_PERSONAS, EXTERNAL_ROLE_TYPES, COMPASS_AUDIENCES, ENGAGEMENT_TAB_SET_KEYS and CONDITIONS (`packages/ia/src/schema.ts`) become base lists plus manifest additions; the checks in `packages/ia/src/validate.ts` compare against the merged lists.
3. Every node carries `module`; the module-to-pack map comes from the manifests. Gateway and Compass sitemaps get module keys (0 today, measured).
4. Atlas shell hard-codes move to pack-kit registries: `apps/atlas/lib/shell/nav-model.ts` (NAV_ICONS), `apps/atlas/lib/shell/create-menu.ts` (CREATE_KINDS), peek, inbox describers, `apps/atlas/lib/dashboard/layout.ts` (today:doors, showDay) and Home > Today.
5. Gateway role switches (`engagement-state.ts`, the artist tab, sponsor forms, engagement offerings, roster member) move into the tab registry; marketplace application modes `artist` and `slate` are registered by the pack.
6. Compass: the 3 literal role checks become manifest audiences; EXTERNAL_PAGES in `apps/compass/src/domain/external.ts` is generated from the merged sitemap; the workforce screens in `apps/compass/src/workforce/routes.ts` come under the sitemap; a `pack:<code>` and `module:<code>` runtime condition is evaluated on device from the org payload.

### 3.7 Compass builds

One store binary with every pack, gated at runtime by `app.org_packs` (decision D10). `withTenant` in `apps/compass/app.config.ts` gains an optional `packs: [...]`; the default is every pack. Native modules stay core; pack UI ships in the binary and can change over the air.

## 4. Compliance: the definition and the proof

### 4.1 Definition

1. **Ownership, not erasure.** Every table, column, enum value, lookup row, function, permission code, nav node, route, i18n string file, help article, email string, API operation and canon row that expresses a live-events concept is registered to the `events` pack. Core objects carry no event terms.
2. **Wire allowlist.** Names frozen in v1 stay, each with a documented neutral meaning in `packages/schemas/pack-boundary/wire-allowlist.yaml`: `venue_id`, `home_venue_id`, `/venues`, `production_state`, phase code `ADV`, the Crew API tag, the permission codes `advancing.*`, `show.*`, `hospitality.*`, `credentials.*`, module codes, and enum values already published in v1 schemas.
3. **Core stands alone.** With no pack installed, every core surface in Atlas, Gateway, Compass and Console works and shows no event word.
4. **One mechanism for every pack.** A second pack needs a manifest, seed rows and pack tables, and no core edit. The test-only fixture pack proves it.
5. **Events orgs see no change.** An events org on 6.0 sees the same navigation, labels and data as on 4.20.

### 4.2 Gates

| Gate                                   | What it proves                                                                                                                                                                                                         | Built in | Mode                                                                 |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------------------------------------------------------------------- |
| B1 `pnpm lint:pack-boundary`           | No term from `pack-boundary/terms.yaml` in core source, core catalogs, help, email or sitemaps outside the allowlist                                                                                                   | G6       | Report with a ratchet from 4.21; blocking at zero for the 6.0 tag    |
| B2 pgTAP `pack_boundary.test.sql`      | Every app, private and xpms object has an owner; core identifiers, enum values, comments and check constraints (multi-line included) match no term; every canon row has `pack_code`; every module has a pack           | G15      | Report with a ratchet table; blocking at zero for the 6.0 tag        |
| B3 Import boundary                     | Core never imports `packs/*` or `@xos/pack-*`                                                                                                                                                                          | G7       | Blocking once `packages/pack-kit` lands                              |
| B4 IA validation, merged and core-only | Manifests are valid; no core node links to a pack-only route; the tree validates with and without each pack                                                                                                            | G16      | Blocking                                                             |
| B5 Core-only build and e2e smoke       | Atlas, Gateway and Compass build and run with `packs: []`; no event word renders; pack routes return 404                                                                                                               | G41      | Blocking at the 6.0 tag                                              |
| B6 Fixture pack e2e and pgTAP          | A second pack (phase set, record kinds, lookups, nav, terms, Today block, Gateway tab) works with zero core edits                                                                                                      | G39      | Blocking at the 6.0 tag                                              |
| B7 Pack-gated access pgTAP             | An org without the pack reads no pack rows and calls no pack RPC; a v1 pack operation returns the module-disabled error                                                                                                | G24      | Blocking                                                             |
| B8 v1 freeze (gate 20, existing)       | The frozen digest is unchanged; pack ownership sits in the `catalog/packs.ts` sidecar                                                                                                                                  | existing | Blocking, unchanged                                                  |
| B9 Migration numbers (extended)        | 905 and 906 bands valid for 6.0; block 00 of 905 reserved for the foundation; no four-digit numbers; every migration above 904190999 has a `-- pack:` header; **no released migration changed** (hash against v4.20.0) | G8       | Hash check blocking from 4.21; the rest blocking from the foundation |
| B10 Events-org regression snapshot     | An events org sees identical nav, labels and data to 4.20 in Atlas, Gateway and Compass                                                                                                                                | G40      | Blocking at the 6.0 tag                                              |
| B11 i18n parity                        | en-US and es-US match in core catalogs, pack catalogs and term files; no missing key                                                                                                                                   | existing | Extended to `packs/*`                                                |
| B12 Contract snapshots                 | Every v1 operation touched by a 906 migration returns identical bytes on fixtures before and after                                                                                                                     | G26      | Blocking                                                             |
| B13 Restore drill                      | Production 4.20 data runs through every 905 and 906 migration; backfills complete; enum values preserved                                                                                                               | G43      | Release step                                                         |

The ratchet: `packages/schemas/pack-boundary/baseline.json` (B1) and `private.pack_boundary_baseline` (B2) hold today's violation counts per rule. A change may lower a count and never raise it. The baseline is regenerated only by G1 when it classifies objects it had not classified before, and that regeneration is reviewed.

## 5. Work packages

Sizes are in conductor units (1 unit is about one conductor package: build, review, one repair). All sizes are estimates. "Block" is the migration block (section 8).

### Wave 0: decide (docs only)

| Id  | Work                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Files or areas                                                    | Depends  | Block | Tests                                             | Size |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | -------- | ----- | ------------------------------------------------- | ---- |
| G1  | Ownership inventory: generate `packages/schemas/ownership.yaml` from origin/main and every `pl-*` branch. Classify every table (951 on main), enum (328 on main, 128 `CREATE TYPE` lines on the pl branches), function (3,107), route, sitemap node, i18n file, help article and API operation as core, events or mixed; give every mixed item its split (the 17 mixed items in the map are the seed). Close the about 17 unclassified xpms tables, multi-line check constraints and RPC bodies | `packages/schemas/ownership.yaml`, `orch-tools/ownership-scan.ts` | none     | none  | Generator test: every catalog object appears once | 2.5  |
| G2  | Core term list (about 40 terms) and events term values, en-US and es-US; glossary update (venue to recinto, settlement to liquidacion re-keyed to terms)                                                                                                                                                                                                                                                                                                                                        | `packages/i18n/terms/`, `docs/i18n/`                              | D5       | none  | Term file parity                                  | 0.5  |
| G3  | Classify all 68 PL packages by boundary exposure from their specs and branches (pack-heavy, mixed, generic, spine); confirm the hold list                                                                                                                                                                                                                                                                                                                                                       | `orch-tools/pl-boundary-classes.json`                             | G1       | none  | none                                              | 0.5  |
| G4  | Draft ADRs 0171 to 0181 and the ADR 0022 amendment (section 11); owner approval round                                                                                                                                                                                                                                                                                                                                                                                                           | `docs/adr/`                                                       | G1 to G3 | none  | Format check                                      | 1.5  |

### Wave 1: gates in report mode (main, ships with the next 4.x train as tooling; no schema)

| Id  | Work                                                                                                                                                                                                                                              | Files or areas                                                                | Depends    | Block | Tests                                                   | Size |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------- | ----- | ------------------------------------------------------- | ---- |
| G5  | Term registry (regexes for show, advance, rider, venue, crew, artist, sponsor, guest list, BEO, load-in, load-out, settlement, run of show, day sheet, catering, stage, showcaller and the rest of the measured top terms) and the wire allowlist | `packages/schemas/pack-boundary/terms.yaml`, `wire-allowlist.yaml`            | G2         | none  | Schema test                                             | 0.5  |
| G6  | `pnpm lint:pack-boundary`: scans i18n catalogs, help, email, sitemaps, Atlas, Gateway, Compass and Console source and new migrations; ratchet file                                                                                                | `packages/config/src/pack-boundary*.ts`, root `package.json`, `baseline.json` | G5         | none  | Unit tests on fixtures; ratchet test                    | 1    |
| G7  | Import boundary rule (eslint boundaries or dependency-cruiser)                                                                                                                                                                                    | `packages/config/eslint`, `.dependency-cruiser.cjs`                           | G5         | none  | Rule test                                               | 0.5  |
| G8  | Extend `infra/db/test/migration-numbers.test.ts`: hash every migration released at v4.20.0 and fail on any change (blocking now); accept 905 and 906 for 6.0; reserve 905 block 00; require `-- pack:` above 904190999 (report until G11)         | `infra/db/test/`, `infra/db/released-migrations.sha256`                       | none       | none  | The test itself; it must fail on the pl-16 branch today | 0.5  |
| G9  | Conductor rules addendum (section 6.3), hold list, boundary review item, and relaunch script changes                                                                                                                                              | `orch-tools/conductor-pl-*.js`, review checklist                              | G3, G6, G8 | none  | Dry run on one approved branch                          | 0.5  |

### Wave 2: foundation (local `train-6.0` branch, migrations in 905 block 00)

| Id  | Work                                                                                                                                                                                                                                                                          | Files or areas                                       | Depends  | Block        | Tests                                                                                   | Size |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | -------- | ------------ | --------------------------------------------------------------------------------------- | ---- |
| G10 | `packages/pack-kit`: manifest zod schema, loader, merger, validator, all contribution registries, `packs.generated.ts` generator, `apps/*/packs.config.ts`                                                                                                                    | `packages/pack-kit/`, apps config                    | G4       | none         | Unit tests; registry snapshot                                                           | 1.5  |
| G11 | Pack registry: `app.packs`, `app.org_packs` (every existing org gets `events`), `capability_modules.pack_code`, `app.org_has_pack`, `private.require_pack`, `private.object_owners` (built from headers), `private.register_pack_object()`, `private.permission_prefix_owner` | `supabase/migrations/9050000001` to `9050000005`     | G4       | 905 block 00 | pgTAP: registry, backfill, owner completeness on a fixture                              | 1    |
| G12 | Lookup domains: `app.lookup_values`, the trigger-checked foreign-key helper, `private.lookup_code_valid()`                                                                                                                                                                    | `9050000006` to `9050000008`                         | G11      | 905 block 00 | pgTAP: insert, reject, pack filter                                                      | 0.5  |
| G13 | Project types and phase sets: `app.project_types` backed from `app.event_types`, `projects.project_type_id` and `phase_set_id` backfilled, `xpms.phase_set`, `pack_code` on every canon dimension (rows tagged `events`, text untouched)                                      | `9050000009` to `9050000020`                         | G11      | 905 block 00 | pgTAP: backfill complete, no canon text changed (hash of text columns)                  | 1.5  |
| G14 | `packs/events` workspace skeleton and `pack.yaml` listing the current modules, plan features, phase set, record kinds and contributions                                                                                                                                       | `packs/events/`, `pnpm-workspace.yaml`, `turbo.json` | G10, G11 | none         | Manifest validates                                                                      | 0.5  |
| G15 | pgTAP `supabase/tests/pack_boundary.test.sql` in report mode, with the ratchet table                                                                                                                                                                                          | `supabase/tests/`, `9050000021`                      | G11, G5  | 905 block 00 | The test, on main's catalog plus the foundation                                         | 1.5  |
| G16 | `packages/ia` manifest merge: `loadSitemap`, extendable enums, merged validation, module-to-pack map, label tokens; generators for Atlas (`routes.config.ts`, 22 stubs), Gateway and Compass (`scripts/navigation.ts`)                                                        | `packages/ia/src/`, app generators                   | G10      | none         | Validator tests merged and core-only; generated output identical for the events-on tree | 1.5  |
| G17 | Term layer: token resolver in the message loader for web, Gateway, Compass and email; `app.org_term_overrides`; with the events terms active, output is identical to today                                                                                                    | `packages/i18n/src/`, `9050000022`                   | G2, G10  | 905 block 00 | Resolver unit tests; catalog snapshot identical                                         | 1    |
| G18 | Record kinds and attributes: `is_build` and `is_teardown` flags, `app.record_kind_schemas`, `app.records.attributes`, kind- and type-scoped custom fields, reference types                                                                                                    | `9050000023` to `9050000030`                         | G13      | 905 block 00 | pgTAP: the flags give the same results as the 4 comparisons; attribute validation       | 1    |

### Wave 3: core-ization of 4.x (train-6.0, 906 band)

| Id  | Work                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Files or areas                                        | Depends  | Block             | Tests                                                                                       | Size |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | -------- | ----------------- | ------------------------------------------------------------------------------------------- | ---- |
| G19 | The about 35 event-valued enums become text plus a lookup foreign key: project_day_type, scope_kind, external_role_type, cost_center_kind, advance_window_kind, space_booking_purpose, sign_type, group_kind, pool_kind, local_contact_role, offering_kind, fulfillment_kind, engagement_document_kind, representation_scope, day_template_item_kind, debrief_area, workforce_event_kind, calendar_sync_kind and the rest from G1. Expand and backfill here; drop the types in block 09 after every reader moves. `api_public` signatures are kept; generated types regenerated | `906000BBSS` block 01 and 09                          | G12      | 906 blocks 01, 09 | pgTAP per column; B12 snapshots                                                             | 3    |
| G20 | Project spine: `app.event_project_profiles` (events, 1:1), the v1 compatibility view for projects, `current_phase_code` default per phase set, `tier_code` pack-owned                                                                                                                                                                                                                                                                                                                                                                                                           | block 02                                              | G13, G19 | 906 block 02      | pgTAP; B12 on every projects operation; list performance check                              | 1.5  |
| G21 | Canon readers: `xpms.visible_for_org(org)` and filtering in every reader of the tagged dimensions (estimate: 150 to 250 functions and views among 1,070 app functions); gate engine reads by phase set; neutral core phase set inserted as new rows                                                                                                                                                                                                                                                                                                                             | block 03                                              | G13      | 906 block 03      | pgTAP that fails when a reader skips the filter; golden gate evidence for existing projects | 3    |
| G22 | Record kinds: Rehearsal, Strike and Event and their extension tables registered to events; the 4 Build and Strike comparisons and the OPR comparison replaced by flags and pack-seeded rules                                                                                                                                                                                                                                                                                                                                                                                    | block 04                                              | G18      | 906 block 04      | pgTAP: same results                                                                         | 1    |
| G23 | Mixed-domain splits: places (`place_event_specs`), engagements (role and document-kind lookups; representations neutral), fulfilment (Catering and Guest List to events), daily documents (item kinds), operations safety (event protocols and radio plans as events seed), cost center `Event` (D9), groups, pools, local contacts, debrief areas, capability documents and the rigging gates                                                                                                                                                                                  | block 05                                              | G19      | 906 block 05      | pgTAP per split                                                                             | 2    |
| G24 | Modules, permissions, plans and access: every one of the 29 capability_modules gets a pack; `plan_feature_code` and `nav_group` values become lookups; `private.product_funnels` check; permission prefixes owned; pack role seeds conditional; `private.require_pack` in the about 98 pack RPCs (estimate) and pack-table policies                                                                                                                                                                                                                                             | blocks 06, 07                                         | G11, G19 | 906 blocks 06, 07 | B7                                                                                          | 2    |
| G25 | Register every 4.x events object: about 65 app tables, 8 private, about 45 xpms (estimates), about 98 RPCs, the cue, showcaller, guest, advance and credential families. Credentials split into a core access-badge engine and event presets                                                                                                                                                                                                                                                                                                                                    | block 10                                              | G11, G1  | 906 block 10      | B2 count falls to the 4.x residue                                                           | 1.5  |
| G26 | API: `catalog/packs.ts` ownership for 1,882 operations (193 events); contract snapshot fixtures for every operation G19 to G24 touch; the pack-off error path through the module-disabled code; docs and SDK reference grouped by pack                                                                                                                                                                                                                                                                                                                                          | `packages/api/src/catalog/`, `apps/docs`              | G20, G23 | none              | B8, B12                                                                                     | 1.5  |
| G27 | Atlas: core-only nav; pack routes (about 31 pack pages and the pack part of about 73 mixed pages) into `(pack-events)`; shell registries; act names from the phase set; doors tile and showDay as pack tiles; credentials, places, site-ops and logistics split per the map                                                                                                                                                                                                                                                                                                     | `apps/atlas/`                                         | G16, G10 | none              | B4, B5, B10 for Atlas                                                                       | 2.5  |
| G28 | Gateway: module and pack gating server-side; artist, artist-representative and sponsor tab sets and 11 pack tabs into `(pack-events)`; `(public)/advance` to the pack; marketplace modes registered                                                                                                                                                                                                                                                                                                                                                                             | `apps/gateway/`                                       | G16      | none              | B4, B5, B10 for Gateway                                                                     | 2    |
| G29 | Compass: runtime pack and module conditions with the org's packs in the session payload; Today block registry (9 pack blocks); 6 pack More screens; audiences from manifests; EXTERNAL_PAGES generated; workforce routes in the sitemap; `withTenant` packs option                                                                                                                                                                                                                                                                                                              | `apps/compass/`                                       | G16      | none              | B5, B10 in the iOS Simulator for crew, artist and sponsor audiences                         | 2.5  |
| G30 | Console: `tenants/[orgId]/packs` installs, suspends and versions packs, writing `app.org_packs` with audit events                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `apps/console/`                                       | G11      | none              | e2e; audit row                                                                              | 0.5  |
| G31 | Vocabulary: move advancing, show and hospitality (1,764 strings) to `packs/events/messages`; rewrite or move the about 1,136 core event strings; trash labels; es-US in lockstep                                                                                                                                                                                                                                                                                                                                                                                                | `packages/i18n/`, `packs/events/messages/`            | G17      | none              | B1 core catalogs at zero; B11                                                               | 3    |
| G32 | Help, email and canon copy: about 17 of 187 help articles to the pack, `pack:` frontmatter on all 187; about 20 of 326 email strings; canon labels `pack_code`; shell landing copy and `atlas.tagline` neutral                                                                                                                                                                                                                                                                                                                                                                  | `packages/help/`, `packages/email/`, `packages/i18n/` | G17      | none              | B1 help and email at zero                                                                   | 1    |
| G33 | Generated types and SDK regeneration (`packages/schemas`, `sdk-ts`, `sdk-python`) with the v1 surface unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `packages/sdk-*`                                      | G26      | none              | SDK diff shows metadata only                                                                | 0.5  |

### Wave 4: fold in the 5.0 packages (section 6)

| Id  | Work                                                                                                                                                                                                           | Files or areas     | Depends        | Block                       | Tests                                        | Size                                     |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | -------------- | --------------------------- | -------------------------------------------- | ---------------------------------------- |
| G34 | Retrofit pass for each of the 11 approved packages (one RF package each; section 6.2), including the PL16 repair                                                                                               | each `pl-*` branch | G11 to G18     | the package's own 905 block | B1, B2, B3, B9 on the branch                 | 0.3 to 1.0 each; about 6 in total        |
| G35 | Relaunch the conductor with the rules addendum; the hold list releases as G13, G20, G23 and G17 land                                                                                                           | `orch-tools/`      | G9, G11 to G18 | none                        | Each package passes the boundary review item | 0.5 (plus the build itself)              |
| G36 | PL enum and literal audit: classify the 128 `CREATE TYPE` lines on the pl branches and the 17 quoted event literals (pl-14 4, pl-47 4, pl-28 3, pl-43 2, pl-45 2, pl-12 1, pl-15 1); feed G1 and the RF passes | `orch-tools/`      | G1             | none                        | none                                         | 0.5                                      |
| G37 | Retrofit pass for each review-blocked or in-flight package that started before the relaunch, run once the package is approved                                                                                  | each `pl-*` branch | G35            | own 905 block               | B1, B2, B3, B9                               | 0.3 to 1.0 each; about 25 to 30 in total |

### Wave 5: commercial surfaces

| Id  | Work                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Files or areas                                                  | Depends       | Block          | Tests                        | Size |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- | ------------- | -------------- | ---------------------------- | ---- |
| G38 | Plans and sign-up: a `packs:` section and `offering.packs` in `packages/schemas/plans.yaml` with validator rules (every pack-owned feature names a pack; every offered pack owns a module; the offering lists every pack); `offering.json` schema bump; `?pack=` at sign-up with a fallback to the picker; the picker on `/auth/organization` (Live Events only at launch); `docs/sign-up-links.md`; Settings > Packs and modules (`apps/atlas/components/settings/contributions/a30.tsx`) | as named                                                        | G11, D11, D12 | none           | Validator tests; sign-up e2e | 1.5  |
| G39 | Fixture pack `packs/_fixture-construction`: its own phase set, 2 record kinds with attribute schemas, 2 lookup values, 1 Atlas section, 1 Gateway tab, 1 Compass Today block and terms, added with zero core edits; CI only                                                                                                                                                                                                                                                                | `packs/_fixture-construction/`                                  | G16, G18, G21 | test seed only | B6                           | 1    |
| G40 | Events-org regression snapshot: nav trees, labels and data for an events org captured on 4.20 and compared on train-6.0 for Atlas, Gateway and Compass                                                                                                                                                                                                                                                                                                                                     | `apps/*/e2e/`                                                   | G27 to G29    | none           | B10                          | 1    |
| G41 | Core-only build and e2e (`packs: []`) for Atlas, Gateway and Compass                                                                                                                                                                                                                                                                                                                                                                                                                       | CI config, e2e                                                  | G27 to G29    | none           | B5                           | 1    |
| G42 | Marketing, store and legal (section 10): lockstep issues, neutral Compass store listing, Terms Pack definition                                                                                                                                                                                                                                                                                                                                                                             | `design/MARKETING_LOCKSTEP.md`, `apps/compass/store/`, `legal/` | D13           | none           | Lockstep checklist           | 1    |

### Wave 6: integrate and release

| Id  | Work                                                                                                                                                | Files or areas | Depends   | Block                   | Tests                         | Size |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | --------- | ----------------------- | ----------------------------- | ---- |
| G43 | Integrate: merge every approved PL branch and every G package into `train-6.0`; cross-package fixes; ratchets to zero; B1 and B2 switch to blocking | `train-6.0`    | all above | 906 blocks 20 to 29, 99 | All gates                     | 3    |
| G44 | Release train 6.0 (section 9): CI budget, one CI run, restore drill, staging, crawl with pack on and off, production, SDK publish                   | release        | G43       | none                    | B13 and the release checklist | 1.5  |
| G45 | Docs: ADR index, `docs/BUILD_REPORT.md`, `docs/release-checklist.md` gains the pack gates, Linear issues per G id under RRR-243                     | `docs/`        | parallel  | none                    | Format check                  | 0.5  |

**Totals (estimate).** Ghost ship work G1 to G33 and G38 to G45: about 60 units. Retrofit work G34 and G37: about 31 to 36 units. Both are on top of finishing the 5.0 packages. The first re-estimate is due when G1 completes.

## 6. How the 68 packages of 5.0 fold in

### 6.1 Rules for every package

- PL migrations keep their 905 block numbers (PLn is `90500nn01` to `90500nn99`). They have never been released, so they may be edited in place; ADR 0022 is amended to say the 5.0 band ships in 6.0 under its 905 numbers.
- The foundation takes 905 block 00 (`9050000001` to `9050000099`), which sorts before PL1 (`905000101`). No pl branch uses block 00 (measured: 0 of 213 added migration files).
- Conversions of 4.x objects run last, in the 906 band, so they also see every PL object.
- ADRs for PL packages keep 0200 + 2(n-1) (the branches use 0200 to 0322, plus amendments to 0031, 0046, 0049, 0054 and 0146; measured). The ghost ship ADRs take 0170 to 0181.
- Branches stay local and are never pushed. Bundle every `pl-*` branch to a local backup before each rebase and after each retrofit wave.

### 6.2 Approved packages: a scoped retrofit

The 11 approved packages keep their approval. Each gets one retrofit package (RF-PLn), reviewed only against the boundary, so earlier reviews are not reopened:

1. Rebase onto the `train-6.0` foundation (G11 to G18).
2. Add `-- pack: core` or `-- pack: events` to every migration of the package.
3. Edit the package's own 905 migrations in place: replace event-valued enums with lookup domains, move event-named columns on core tables into a pack extension table, call `private.register_pack_object('events', ...)` for pack objects.
4. Move strings to pack catalogs or term tokens; tag nav nodes with `module`; replace literal role checks.
5. Pass B1, B2, B3 and B9 on the branch with no ratchet regression.

Expected weight by package (name-based; G3 confirms):

| Class       | Approved packages                                                                                                                          | Retrofit weight (estimate) |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------- |
| Pack-heavy  | PL22 stage-plots, PL23 power-and-co2, PL24 effects-register, PL25 crew-catering, PL26 service-rounds-and-runners, PL28 sponsors-and-offers | 0.7 to 1.0 each            |
| Mixed       | PL9 fleet-and-load-plans                                                                                                                   | 0.5                        |
| Generic     | PL12 finance-history-and-evaluator, PL16 public-roadmap-and-dutch, PL32 w9-contact-intake                                                  | 0.3 each                   |
| Spine (org) | PL35 multi-org-rail: `org_packs` awareness only                                                                                            | 0.3                        |

**PL16 repair (measured).** Branch `pl-16-public-roadmap-and-dutch` modifies the released migration `supabase/migrations/0150_xpms_canon_seed.sql`. Released migrations are never edited. RF-PL16 reverts that file to its v4.20.0 bytes and carries the change as a forward migration in block 16 of 905. G8's hash check fails on that branch until the repair lands, and it must be in place before the conductor relaunches.

### 6.3 In-flight packages: the rules at the next relaunch

The current 5.0 conductor run is not resumed as it stands. At its next relaunch, after G9 lands (and G11 to G18 for the hold list), it is relaunched from the same arguments with the approved list and resume files rebuilt from its journal, as on 2026-12-01, plus this addendum in the implementer and reviewer prompts. The exact text:

> **Industry-neutral core rules (ADR 0170).** XOS is an industry-neutral core with live events as pack one. Apply these rules to every file you add or change.
>
> 1. No live-events term (show, advance, rider, venue, crew, artist, sponsor, guest list, BEO, load-in, load-out, settlement, run of show, day sheet, catering, stage, showcaller and the rest of `packages/schemas/pack-boundary/terms.yaml`) in a core table, column, enum value, comment, check constraint, function name, nav node, core i18n file, help article or email, unless the name is in `wire-allowlist.yaml`. `pnpm lint:pack-boundary` and `supabase/tests/pack_boundary.test.sql` must not raise any ratchet count on your branch.
> 2. A new live-events concept belongs to the events pack. In the same migration call `private.register_pack_object('events', ...)`. Add domain values as rows of `app.lookup_values` with `pack_code = 'events'`; never create a Postgres enum whose values are industry words, roles, purposes or kinds. Put strings in `packs/events/messages/<locale>/`. Give every nav node a `module` that a pack manifest owns. Gateway and Compass pages use manifest audiences, never `roleType === "artist"` or similar literal checks.
> 3. A new generic capability belongs to core, in neutral words (site, workforce, partner, closeout). Industry presets are seed rows owned by a pack.
> 4. Never edit canon text in place. Add rows under a `pack_code` or a phase set.
> 5. Never change a frozen v1 operation. New endpoints go in `catalog/additions.ts` and are tagged in `catalog/packs.ts`.
> 6. Every migration starts with `-- pack: core` or `-- pack: events`. Migrations stay in the package's own 905 block. Do not use 905 block 00 or the 906 band. Never edit a released migration (any number at or below 904190999); change released objects with a new migration in your block.
> 7. The reviewer checks a "boundary review" item: the package is not approved while any boundary gate regresses on the branch.

**Hold list** (G3 confirms). These wait for the named work before continuing:

| Package                | Waits for     | Why                                                   |
| ---------------------- | ------------- | ----------------------------------------------------- |
| PL34 project-structure | G13, G20, G21 | It changes projects, scope kinds and phases           |
| PL51 area-workspaces   | G23           | It changes places and scope nodes                     |
| PL55 approval-engine   | G13           | Core engine; it must sit on the neutral project spine |
| PL7 labels             | G17           | Labels and terms must share one resolver              |

Packages not yet started (29 package numbers have no `pl-*` branch in this checkout, measured) are classified from their specs by G3 and built under the rules from their first commit. Packages already review-blocked or mid-implementation get the rules on their next repair round and a retrofit package (G37) for anything built before the relaunch.

## 7. Waves and order

1. **Wave 0** (G1 to G4). Gate: the owner approves ADR 0170, the follow-on ADRs and decisions D1 to D15.
2. **Wave 1** (G5 to G9) lands on main with the next 4.x train as tooling. G8's released-migration hash check is blocking from that train. No schema change reaches production before 6.0.
3. **Wave 2** (G10 to G18) lands on a local `train-6.0` branch cut from main, in 905 block 00. Every `pl-*` branch rebases onto it. It stays editable until the fixture pack proves it (G39).
4. **Conductor relaunch** (G35) after G9 and G11. Hold-list packages resume as their dependencies land.
5. **Wave 3** (G19 to G33) runs on `train-6.0` in parallel with the remaining 5.0 build. G19, G20 and G21 go first because PL34 and PL51 wait on them.
6. **Wave 4** (G34, G36, G37): the 11 approved packages right after Wave 2; the others as each is approved.
7. **Wave 5** (G38 to G42) runs in parallel once G16 and G11 exist.
8. **Wave 6** (G43 to G45): integration, ratchets to zero, release.

Critical path: G1, G4, G11, G13, G19 and G21, G20, PL34 and PL51 resume, G27 to G29, G43, G40 and G41, G44.

`train-6.0` is rebased onto main after every 4.x release so production fixes stay in it.

## 8. Migration numbering and API strategy

### 8.1 Numbering

| Range                    | Use                                                                             |
| ------------------------ | ------------------------------------------------------------------------------- |
| up to 904190999          | Released (production holds 4.20). Never edited; guarded by the hash check in B9 |
| 90421BBSS and later 4.x  | Ordinary 4.x releases before 6.0. No ghost ship schema                          |
| 9050000001 to 9050000099 | 905 block 00: the 6.0 foundation (G11 to G18). About 30 slots needed (estimate) |
| 90500nn01 to 90500nn99   | PLn, unchanged                                                                  |
| 906000BBSS               | Ghost ship conversions, after every PL block                                    |

906 blocks: 00 release-train fixes; 01 enum to lookup (expand and backfill); 02 project spine; 03 canon readers and phase sets; 04 record kinds; 05 places, engagements and mixed splits; 06 modules, permissions and plans; 07 pack-gated access; 09 contract (drop the old enum types and columns once no reader uses them); 10 to 19 events-pack registration and seeds; 20 to 29 cross-package fixes found at integration; 99 integration seed (`906009901`).

Expand then contract, inside 6.0: add the new column, backfill, switch readers, constrain, then drop in block 09. Production data is small today, so every backfill is small now and grows with each customer; the conversion is done in 6.0 and not deferred. Each 906 block is idempotent and re-runnable after a partial failure.

### 8.2 API

- v1 paths, operationIds, schemas, properties and enum values do not change. `api_public` keeps emitting every v1 property through compatibility views (G20, G26).
- No v2 in 6.0. Pack grouping lives in `catalog/packs.ts` and in the docs.
- A neutral alias is added only on a non-frozen operation through `catalog/additions.ts`, and none is planned for 6.0.
- SDKs keep v1 names; the 6.0 SDK publish needs decision D7.

## 9. Release and rollout

One train, one CI run (standing rule: no per-PR and no docs-only CI; gate locally first).

1. All gates B1 to B12 green locally on `train-6.0`.
2. Raise the CI budget if the dry run needs it. pgTAP already needs 75 minutes; the train adds 213 or more PL migrations and about 100 conversion migrations (estimate).
3. Bundle every `pl-*` branch and `train-6.0` to a local backup.
4. Merge `train-6.0` into main and run CI once.
5. Restore drill (B13): production 4.20 snapshot restored into staging; every 905 and 906 migration applied; checks that every project has `project_type_id` and `phase_set_id`, every converted enum value survives as a lookup code, and every existing org has `events` installed.
6. Staging deploy. The staging observation window is skipped (standing owner rule). A surface crawl runs for every role and persona on an events org and on a core-only org, and Compass runs in the iOS Simulator for the crew, artist and sponsor audiences.
7. Marketing lockstep issues filed in ghxstship/atlas-marketing (section 10).
8. Owner approves the ADRs and the release.
9. Production migrate and deploy; tag v6.0.0. Rollback is the existing restore from the pre-release backup, because block 09 drops types.
10. SDK publish under decision D7.
11. Compass store builds, once Apple enrollment and Play verification clear.
12. Every commit carries its Linear trailer. Session gate controls stay off throughout.
13. After release: remind the owner about the auth custom domain (`auth.ghxstship.tech`).

## 10. Marketing, store, legal and help

| Surface    | Change                                                                                                                                                                                                                                                                                                                                                                                                |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Marketing  | New lockstep subject "Industry packs and their status", read from `offering.packs`; the `offering.json` schema gains `packs`; `docs/sign-up-links.md` gains `pack`; positioning moves from live production to a neutral platform headline with a Live Events pack page. The site never presents a pack as available unless its status is `offered`. One lockstep issue per subject before the 6.0 tag |
| Store      | The listing says "Field app for live event crews" (en-US) and "App de campo para eventos" (es-MX), measured. Compass is not in either store yet, so the listing is rewritten neutral now (`store.config.json`, `google-play/listing.json`, es-MX and es-US copy, review notes that need an events org). Screenshot 05-show stays as an events example or is replaced (D14)                            |
| Legal      | Claude Legal (no attorney involved) defines "Pack" in the Terms, states which pack is offered, decides whether the change is material and needs the 30-day notice, and bumps versions in `legal/index.yaml`. Documents stay AI-drafted and are stated as such                                                                                                                                         |
| Help       | `pack:` frontmatter on all 187 articles (Atlas 37, Gateway 86, Compass 64); about 17 move to `packs/events/help`; a docs page "Packs" explains the model                                                                                                                                                                                                                                              |
| In product | Settings > Packs and modules; Console tenant Packs panel; sign-up pack picker with Live Events only at launch                                                                                                                                                                                                                                                                                         |

Second-industry candidates, ranked by how much the code already supports them (cheapest first, estimate): touring, conferences, venue and facility operations, film and TV, construction. The ranking is input for a later owner decision; the fixture pack is shaped like construction because it is the strongest proof of neutrality.

## 11. ADRs

| ADR            | Subject                                                                                                                     |
| -------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 0170           | Industry-neutral core and industry packs; the compliance definition; 6.0 ships the split with 5.0 (this commit, Proposed)   |
| 0171           | Pack manifest format and the pack-kit registries                                                                            |
| 0172           | Repository layout: `packs/` workspaces, route groups, import rules                                                          |
| 0173           | Pack registry, ownership register and the boundary gates with ratchets                                                      |
| 0174           | Lookup domains replace event-valued enums                                                                                   |
| 0175           | Canon `pack_code` and phase sets; canon rows are tagged, never edited                                                       |
| 0176           | Project types and pack extension tables in place of event columns on core tables                                            |
| 0177           | Record kind schemas and the attributes column                                                                               |
| 0178           | The vocabulary term layer; wire names versus display words                                                                  |
| 0179           | API v1 under packs: compatibility views, ownership sidecar, no v2 in 6.0                                                    |
| 0180           | Navigation from merged manifests; runtime pack gating in Gateway and Compass; one Compass binary                            |
| 0181           | Release 6.0 folds in 5.0: no 5.0 tag, one train, one CI run                                                                 |
| 0022 amendment | The 905 band ships in 6.0; 905 block 00 is the foundation; the 906 band; released migrations are immutable and hash-checked |

Updates also go to ADR 0014 (frozen v1: the sidecar map) and ADR 0020 (plan packaging: packs in plans).

## 12. Owner decisions

| #   | Question                              | Recommendation                                                                                                                                                                                                                                 |
| --- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Where the foundation lives before 6.0 | On a local `train-6.0` branch in 905 block 00. Not shipped dark on main as 4.21: that would make it released and immutable before the fixture pack proves it, and 5.0 work ships whole                                                         |
| D2  | Migration numbering                   | Keep the 905 blocks, use 905 block 00 for the foundation, add the 906 band; no re-blocking                                                                                                                                                     |
| D3  | The compliance definition             | Pack ownership plus a documented v1 wire allowlist, proven by gates B1 to B13, rather than deleting every event word                                                                                                                           |
| D4  | Release numbering                     | One release, v6.0.0, no 5.0 tag. Earlier decisions that name 5.0 (no key rotation until 5.0; the attestation key rotation) read as 6.0                                                                                                         |
| D5  | Core display terms                    | Venue to Site, Crew to Workforce (Team in short labels), the Production nav group to Projects, the Advance phase label to Prepare (code ADV kept), act Show to Operate in core, Settlement to Closeout in core. Events orgs keep today's words |
| D6  | Permission and module codes           | Keep `advancing.*`, `show.*`, `hospitality.*`, `credentials.*` and the module codes, owned by the pack; no rename                                                                                                                              |
| D7  | SDK version and publish               | Publish 6.0.0 for npm and PyPI to match the release (the current approval covers 4.9.0 to 5.x), with the v1 surface unchanged                                                                                                                  |
| D8  | Core phase set                        | Ship a minimal neutral core set (Plan, Prepare, Deliver, Close) beside the events XPMS set                                                                                                                                                     |
| D9  | Cost center kind `Event`              | A lookup with a neutral `Project` value; `Event` stays as the events code                                                                                                                                                                      |
| D10 | Compass builds                        | One store binary with every pack, gated at runtime                                                                                                                                                                                             |
| D11 | Default pack for orgs                 | Every existing org and every new sign-up gets `events` until a second pack is offered; the picker shows Live Events only                                                                                                                       |
| D12 | Packs and pricing                     | Every plan includes one pack in 6.0; packs are listed in `plans.yaml` with no separate price; pack pricing is deferred                                                                                                                         |
| D13 | Public positioning and legal copy     | An industry-neutral platform with live events first; Claude Legal makes the material-change call                                                                                                                                               |
| D14 | Store listing                         | Rewrite neutral before the first store submission; keep the run-of-show screenshot as a labeled events example                                                                                                                                 |
| D15 | Conductor relaunch and hold list      | Relaunch after G9 and G11 with the rules addendum; hold PL34, PL51, PL55 and PL7; approved packages get scoped retrofits, not re-reviews                                                                                                       |

Plus approval of ADRs 0170 to 0181 and the ADR 0022 amendment.

## 13. Risks and mitigations

| Risk                                                                                                                                                           | Mitigation                                                                                                 |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Canon reader rewrite (G21): 243 foreign-key clauses reference xpms and readers sit among about 1,070 app functions; one missed filter leaks or hides pack rows | pgTAP that fails when a reader skips `visible_for_org`; golden gate evidence for existing projects         |
| Spine collisions: PL34, PL51 and PL55 touch projects, scope kinds and places, the objects G13, G19, G20 and G23 change                                         | Hold list; those packages resume only on the foundation                                                    |
| PL code that references retyped 4.x columns breaks at run time, because plpgsql bodies are not checked on rename                                               | The merged train's pgTAP calls every changed function; B12 snapshots                                       |
| Enum conversion drifts the frozen v1 output or generated types; gate 20 fails on any change to a frozen operation object                                       | Compatibility views; pack ownership in a sidecar; B12 on fixtures                                          |
| A released migration is edited (measured today on pl-16)                                                                                                       | Hash check blocking from the next 4.x train; PL16 repaired by a forward migration                          |
| Compass gating is compiled navigation today; a wrong runtime condition hides crew screens; store enrollment is still pending                                   | Simulator crawl per audience; one binary; over-the-air updates for pack UI                                 |
| Vocabulary scale: about 2,900 event strings (1,764 in pack files, about 1,136 in core files) with es-US parity; canon es-US has 178 of 930                     | Parity and missing-key gates; strings move by file before rewording                                        |
| CI and drill time for about 213 or more PL migrations plus about 100 conversion migrations                                                                     | CI budget raised from a dry run before the train                                                           |
| Data migration risk grows with every org that signs up before 6.0 (sign-ups are open)                                                                          | Conversions are idempotent and drilled on a production snapshot; the drill is rerun right before the train |
| Classification uncertainty: the maps classify by name, comment and seed                                                                                        | G1 runs first; the ratchet baseline is regenerated once and reviewed                                       |
| Compatibility views add a join on the projects list                                                                                                            | Benchmark the list operations in G20                                                                       |

## 14. Out of scope for 6.0

- A second shipped industry pack. The fixture pack is test-only.
- API v2, neutral aliases in v1, and renaming any table, column, URL slug, phase code, permission code or module code.
- A separate Postgres schema per pack. Ownership is by registry.
- Lifecycle, schedule or approvals for custom objects beyond kind-scoped fields and reference types.
- Third-party or marketplace packs; pack versions and upgrades beyond version 1 of the registry.
- Per-pack pricing (unless D12 changes).
- Per-tenant or per-pack Compass store listings; the Compass PWA and kiosk lockdown (separate revisit).
- Raising canon es-US coverage beyond 178 of 930.
- The auth custom domain, and key rotation outside the existing plan.

## 15. Checklist for the orchestrator

Dates after 2026-12-04 are targets, not commitments.

- [ ] **2026-12-04** Commit this plan, ADR 0170 (Proposed), the measured map and the AGENTS.md rules on branch `r421-industry-packs`. Do not push. Bring D1 to D15 to the owner.
- [ ] **2026-12-04** Bundle every `pl-*` branch to a local backup. Keep the 5.0 conductor stopped until the relaunch below.
- [ ] **by 2026-12-07** Owner decisions recorded in memory and in ADR 0170. G1, G2 and G3 complete; G36 complete.
- [ ] **by 2026-12-09** G4: ADRs 0171 to 0181 and the ADR 0022 amendment drafted; owner approval round.
- [ ] **by 2026-12-11** Wave 1 (G5 to G9) gated locally and merged to main with the next 4.x train, one CI run. The hash check fails on `pl-16` as expected.
- [ ] **by 2026-12-11** Cut `train-6.0` from main. RF-PL16 repair on its branch.
- [ ] **by 2026-12-18** Wave 2 (G10 to G18) on `train-6.0`. Rebase every `pl-*` branch onto it after a bundle.
- [ ] **by 2026-12-18** Relaunch the conductor with the section 6.3 addendum and the hold list (G35). Start G34 for the 11 approved packages.
- [ ] **2026-12-18 to 2027-01-15** Wave 3 (G19 to G33) on `train-6.0`; G19 to G21 first; release PL34, PL51, PL55 and PL7 as their dependencies land. Wave 5 (G38 to G42) in parallel. Rebase `train-6.0` after every 4.x release.
- [ ] **as each package is approved** G37 retrofit; bundle after each retrofit wave.
- [ ] **when all 68 packages are approved** G43 integration; ratchets to zero; B1 and B2 blocking.
- [ ] **after G43** G39 to G41 green; CI budget dry run; restore drill; marketing lockstep issues; owner approval; G44 release; G45 docs.
- [ ] **after release** Remind the owner about `auth.ghxstship.tech`; plan the second-industry decision from section 10.
