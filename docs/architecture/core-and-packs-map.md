# Core and Packs: the Measured Map

- Date: 2026-12-04
- Source: origin/main at 796061564 (tag v4.20.0), read without changes, and the 40 local `pl-*` branches
- Used by: [ADR 0170](../adr/0170-industry-neutral-core-and-industry-packs.md) and [the 6.0 plan](../plans/release-6.0-ghost-ship.md)

Counts marked **measured** were read from the tree. Counts marked **estimate** come from classifying objects by name, comment, seed or keyword, not from a column-by-column audit. Work package G1 of the plan replaces every estimate with a generated ownership register (`packages/schemas/ownership.yaml`). "Core" means industry-neutral, "events" means owned by the live-events pack, and "mixed" means a core mechanism carrying event values that has to be split.

## 1. Database

### Counts

| Item                                                 | Count                                                                                                                                                          | Kind     |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Migration files                                      | 742                                                                                                                                                            | measured |
| Tables                                               | 951: app 690, private 164, xpms 97 (no `DROP TABLE`, so all live)                                                                                              | measured |
| Enums                                                | 328                                                                                                                                                            | measured |
| Enums with event values                              | 35                                                                                                                                                             | measured |
| Functions                                            | 3,107: app 1,070, api_public 77, private 1,926, xpms 34                                                                                                        | measured |
| Foreign-key clauses referencing xpms                 | 243 (top: xpms.role 20, xpms.jurisdiction 20, xpms.elements 20, xpms.dim_phase 16)                                                                             | measured |
| App tables by owner                                  | core about 536, events about 65, mixed about 89                                                                                                                | estimate |
| Private tables by owner                              | core about 156, events 8                                                                                                                                       | estimate |
| xpms tables                                          | machinery about 35, event-seeded taxonomy about 45, unclassified about 17                                                                                      | estimate |
| Events RPCs among 1,147 app and api_public functions | about 98: advance 23, guest 16, showcaller 15, cue 13, credential 13, settle 4, sponsor 4, radio 3, occupancy 3, BEO 2, accommodation 2 (weather 7 more, core) | estimate |
| Permission codes per module                          | advancing 7, credentials 7, show 5, hospitality 5, logistics 5, places 5; org 50, finance 25                                                                   | measured |
| Custom field target tables                           | 13                                                                                                                                                             | measured |
| Single-line check constraints with event terms       | 3 (multi-line checks not scanned)                                                                                                                              | measured |
| Hard-coded comparisons on event kinds                | 4 on record kinds (Strike 2, Build 2), 1 on phase OPR                                                                                                          | measured |
| Gate criterion ids used outside the seed             | the six G1 ids and G2.CONTRACTS, 2 times each                                                                                                                  | measured |
| Pack, industry or vertical concept                   | 0 (xpms.organization_type holds For-Profit, Nonprofit, Public Agency)                                                                                          | measured |

### Where events are locked in

1. **The xpms seed.** Global (no `org_id` on any xpms table) and written for live events: phases Scope, Engage, Advance, Procure, Build, Install, Operate, Amplify, Close; acts PLAN, BUILD, SHOW; 26 record kinds, 9 record states, 35 gate criteria, 10 departments, 114 disciplines, 6 tiers, 35 roles.
2. **About 35 typed enums with event values**, for example project_day_type (Load In, Show, Load Out, Rehearsal), scope_kind (Engagement Root, Standing Venue, Show), external_role_type (Artist, Artist Representative, Sponsor), cost_center_kind (Event), advance_window_kind (Soundcheck), space_booking_purpose (Green Room, Dressing Room).
3. **Event columns on the core spine:** `app.projects.event_type_id`, `event_scale`, `event_audience`, plus `venue_id` and `production_state`.

The structure is less locked than the words: kinds, states, phases, criteria, departments, disciplines, tiers, roles and touchpoints are rows in reference tables, and gate criteria are evaluated as data through `app.gate_evidence`.

### Mixed items and their split

| Item                                                                                        | Split                                                                                                                       |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `app.projects` (0301 and 6260 additions)                                                    | Core project with `project_type_id`, a phase set and a primary place; event_scale and event_audience to an events profile   |
| `app.scope_nodes`, enum scope_kind (0301)                                                   | Core tree; node kinds as a pack-seeded lookup                                                                               |
| `app.records`, xpms.dim_record_kind and dim_record_subtype (0310, 0311, 0150)               | Core spine and generic kinds; `pack_code` on kinds and subtypes; record_rehearsal, record_strike and record_event to events |
| `app.project_days`, enum project_day_type (6200)                                            | Core day table; pack-seeded day types                                                                                       |
| Places: venues, spaces, venue_levels, zones, place_specs, space_bookings, signs, site_plans | Core places; rigging and dock specs, booking purposes and sponsor signage to events                                         |
| Engagements, engagement_documents, representations, enum external_role_type                 | Core engagement machinery; roles and document kinds as lookups; artist wording to events                                    |
| Fulfilment, accommodation, transfers, travel, per diems, offering rules                     | Core travel and lodging; catering, guest lists and BEO links to events                                                      |
| Capability statements, documents and reconciliations                                        | Core requirement and capability engine; venue tech packs and rigging gates as events seed                                   |
| Day sheets, call sheets, day templates (day_template_item_kind includes Cue)                | Core daily documents; pack item kinds                                                                                       |
| Operations safety: radio, emergency codes, crisis alerts, medical, weather (10 tables)      | Core tables; event protocols and radio plans as events seed                                                                 |
| Cost centers (cost_center_kind Event)                                                       | Lookup with a neutral Project value; Event kept for the pack                                                                |
| Groups, pools, local contacts, workforce events                                             | Core tables; event values relabeled or moved to lookups                                                                     |
| Stakeholder packs, debriefs, measurements                                                   | Core reporting; Amplify metrics as events seed                                                                              |
| capability_modules, org_module_states, plan_feature_code, nav_group, product_funnels        | Pack registry; modules belong to packs; plan features reference pack modules                                                |
| Gates: dim_phase, dim_act, dim_gate_criterion, gate_evidence, pass_gate                     | Core engine and a pack-owned phase set                                                                                      |
| dim_department, dim_discipline, role, dim_tier, elements and price bands                    | `pack_code` on each dimension; core keeps shapes and machinery                                                              |

## 2. Surfaces

### Counts

| Shell   | Sitemap                                 | Pages or screens                                                                                       | Module keys | Kind     |
| ------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------- | -------- |
| Atlas   | 1,744 lines, 294 nodes                  | 303 pages (269 under `[org]`, 37 route folders); 22 generated stubs                                    | 20          | measured |
| Gateway | 725 lines, 101 nodes                    | 111 pages; 39 engagement tab folders; 10 tab sets; 11 public routes                                    | 0           | measured |
| Compass | 858 lines, 82 entries (19 Today blocks) | 84 screen files; 6 tabs, 27 More entries; 10 audiences; about 15 workforce screens outside the sitemap | 0           | measured |
| Console | 144 lines, 20 nodes                     | 22 pages                                                                                               | 0           | measured |

| Split (estimate) | Atlas pages                                                                                                                       | Gateway                                                                                     | Compass                                             |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Core             | about 199                                                                                                                         | 24 tabs; 5 core role tab sets; 10 public routes                                             | 16 More screens; 10 of 19 Today blocks; 7 audiences |
| Events           | about 31 (show 6, advancing 7, hospitality 7, 4 project tabs, sponsor-entitlements 1, showcaller 2)                               | 11 tabs; 3 role tab sets (artist, artist-representative, sponsor); 1 public route (advance) | 6 More screens; 9 Today blocks; 3 audiences         |
| Mixed            | about 73 (home 5, projects 5, places 6, logistics 4, site-ops 6, vendors 6, canon 11, reports 12, 17 project tabs, credentials 5) | 4 tabs                                                                                      | about 5 More screens                                |

Console is all core.

### Event identifiers in source files (files, excluding tests, generated files and help; measured)

| Identifier                                     | Atlas       | Gateway     | Compass |
| ---------------------------------------------- | ----------- | ----------- | ------- |
| run-of-show, runOfShow, run_of_show            | 37          | 5           | 9       |
| rider, riders                                  | 23          | 3           | 8       |
| venue, venues                                  | 79          | 5           | 4       |
| show-day, showDay                              | 6           | 0           | 1       |
| Literal `roleType === "artist"` or `"sponsor"` | not counted | not counted | 3       |

### Hard-coded event concepts

- `packages/ia`: closed lists of personas, external role types, conditions, audiences and engagement tab sets in `src/schema.ts`, required by `src/validate.ts`.
- Atlas shell: `apps/atlas/lib/shell/nav-model.ts` (NAV_ICONS), `apps/atlas/lib/shell/create-menu.ts` (CREATE_KINDS), peek, inbox describers, `apps/atlas/lib/dashboard/layout.ts` (today:doors), Home > Today (nextDoors, DoorsCountdown).
- Gateway: engagement tabs keyed by role type; marketplace application modes `artist` and `slate`.
- Compass: `apps/compass/src/domain/external.ts` EXTERNAL_PAGES repeats the audiences; 3 literal role checks.

The pack mechanism that exists: Atlas nodes carry `module`, and `NavContext.disabledModules` hides a module and makes its routes return 404.

## 3. Vocabulary

| Item                                | Count                                                                                                                                                                                                                                                                             | Kind               |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Strings in `packages/i18n/messages` | en-US 28,413 in 76 files (148,492 words); es-US 28,413                                                                                                                                                                                                                            | measured           |
| Strings with a strict event term    | 1,355 (4.8%); 905 (3.2%) leaving out crew, event and credential                                                                                                                                                                                                                   | measured           |
| Strings in the event catalogs       | 1,764 (6.2%): advancing 923, show 488, hospitality 353                                                                                                                                                                                                                            | measured           |
| Event strings in core files         | about 1,136                                                                                                                                                                                                                                                                       | estimate           |
| UI package strings with event terms | 7 of 445 (1.6%)                                                                                                                                                                                                                                                                   | measured           |
| Canon strings with event terms      | 139 of 930 (14.9%); canon es-US has 178 of 930                                                                                                                                                                                                                                    | measured           |
| Help articles with event terms      | Atlas 18 of 37, Gateway 19 of 86, Compass 13 of 64; about 17 of 187 belong to the pack                                                                                                                                                                                            | measured, estimate |
| Email strings with event wording    | about 20 of 326 in `email.json`                                                                                                                                                                                                                                                   | estimate           |
| Top terms                           | crew 191, venue 169, event 158, credential 134, advance 88, rider 54, production 51, artist 42, guest list 42, settlement 41, sponsor 40, stage 38, hospitality 38, load-in and load-out 36, day sheet 32, catering 31, run of show 28, show day 27, call sheet 24, showcaller 23 | measured           |

Positioning: `packages/i18n/messages/en-US/shell.json` landing copy and `atlas.tagline` ("Plan, budget, procure, staff, advance and close every production."). `design/MARKETING_LOCKSTEP.md` (79 lines) states 9 facts and no industry claim.

Mixed concepts and their split: venue (core Site, events Venue); crew (core Workforce, events Crew); credentials (core access badges, events accreditation); hospitality and travel (core travel and lodging, events catering, guest lists and BEOs); settlement (core Closeout, events show settlement); project lifecycle (wire values kept, labels pack-overridable); Gateway engagement tabs (core overview, documents, invoices, shifts, timesheets and onboarding; events advance, rider, set times, guest list, hospitality, run of show, settlement and proof of performance).

## 4. API

| Item                           | Count                                                                                                                                                         | Kind               |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| v1 surface (`v1.json`, 8.2 MB) | 1,212 paths, 1,882 operations, 407 resources, 1,843 schemas, 1,930 property names, 27 tags                                                                    | measured           |
| Event-shaped                   | 57 resources (181 paths), 193 operationIds, 175 schemas, 58 property names (about 40 genuine), 28 inline enum values                                          | measured, estimate |
| Event words in text            | 288 operation summaries; 328 of 11,354 component descriptions; example domain northwindlive.example 144 times                                                 | measured           |
| Frozen by ADR 0014             | 1,307 operations (116 event-shaped); 1,203 components (82 event-ish)                                                                                          | measured           |
| SDKs                           | `@ghxstship/xos-sdk` 4.20.0 on npm and `xos_sdk` on PyPI; class names from resource and schema names (for example RunsOfShowResource, AdvancePacketsResource) | measured           |

`packages/api/src/catalog/baseline.ts` hashes each whole frozen operation object, so a change to a tag, summary or example on a frozen operation fails gate 20 unless `catalog/corrections.ts` lists it. Display text is free; wire names are not.

## 5. Configuration

| Registry                                   | Counts (measured)                                                                                       | Split                                                                     |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `packages/schemas/capabilities.yaml`       | 1,366 lines; 7 roles, 28 modules, 257 capabilities, 42 org and 15 personal settings sections            | Mixed: about 44 of 257 capabilities in event modules (estimate)           |
| `packages/schemas/notification-kinds.yaml` | 855 lines; 108 kinds (2 deferred, 3 retired), 11 categories, 4 channels, 17 email templates             | Mixed: about 45 event kinds against about 60 neutral (estimate)           |
| `packages/schemas/plans.yaml`              | 5 limits, 23 features, 5 currencies; plans access, core, pro, team and enterprise (enterprise by quote) | Mixed: features `advancing` and `upl_export` are event features           |
| Settings files                             | 22 files, 100 settings (3 deferred)                                                                     | Already one file per contributor (ADR 0021); ready to take pack fragments |
| `packages/schemas/shortcuts.yaml`          | 659 lines; 89 shortcuts (global 50, show 17, list 7, record 7, inbox 4, view 4)                         | Mixed: the 17 show shortcuts belong to the pack                           |
| `packages/schemas/views.yaml`              | 159 lines; 18 views, 15 traits                                                                          | Core                                                                      |
| Help articles                              | Atlas 37, Gateway 86, Compass 64 per locale                                                             | Frontmatter already names sitemap nodes; gains `pack:`                    |
| `canon/`                                   | 72 files, 58 in the importer; Playbook 46 sheets mapped to 44 entities                                  | The clearest events pack content; loads into a fixed xpms schema today    |
| Compass tenant builds                      | 0 committed; `withTenant` in `apps/compass/app.config.ts`                                               | Gains a `packs` option                                                    |
| Compass store listing                      | "Field app for live event crews" (en-US), "App de campo para eventos" (es-MX)                           | Rewritten neutral before the first submission                             |
| Feature flags                              | 6 seeded in 0540, plus seeds in 1401, 1402, 1471, 1593                                                  | Core                                                                      |
| Pack, industry or vertical in config       | 0                                                                                                       | none                                                                      |

Runtime switches that exist and that the pack registry builds on: `app.org_module_states` (keyed to `app.capability_modules`), `private.feature_flags` with `app.feature_flag_overrides`, and `app.plan_overrides`.

## 6. The 5.0 branches

| Item                                            | Count                                                                                                                                                                                 | Kind     |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Local `pl-*` branches                           | 40, for 39 package numbers (pl-49 has `pl-49-shift-offer-waves` and `pl-49-attempt-2026-11-13`)                                                                                       | measured |
| Package numbers with no branch in this checkout | 29 of 68                                                                                                                                                                              | measured |
| Approved packages (2026-11-28)                  | 11: PL9, PL12, PL16, PL22, PL23, PL24, PL25, PL26, PL28, PL32, PL35                                                                                                                   | recorded |
| Migration files added                           | 213, all in 905 blocks 01 and up; 0 in block 00                                                                                                                                       | measured |
| `CREATE TYPE` lines added                       | 128 (excluding the pl-49 attempt branch)                                                                                                                                              | measured |
| Released migrations modified                    | 1: `pl-16-public-roadmap-and-dutch` modifies `supabase/migrations/0150_xpms_canon_seed.sql`                                                                                           | measured |
| ADR numbers used                                | 0200 to 0322 for new records; amendments to 0031, 0046, 0049, 0054 and 0146; none in 0170 to 0199                                                                                     | measured |
| Quoted event literals in branch SQL             | 17: pl-14 4, pl-47 4, pl-28 3, pl-43 2, pl-45 2, pl-12 1, pl-15 1 (regex scan, not an audit)                                                                                          | measured |
| Event-domain packages by name                   | PL22 stage-plots, PL25 crew-catering, PL26 service-rounds-and-runners, PL28 sponsors-and-offers, PL45 settlement-and-clause-flags, PL47 speakers-and-prompter, PL57 event-safety-file | estimate |
| Packages touching the project spine by name     | PL34 project-structure, PL51 area-workspaces, PL55 approval-engine, PL7 labels                                                                                                        | estimate |

Every count above was taken from origin/main or from the `pl-*` branches against origin/main.

## 7. Shared packages, Edge Functions and seeds

Files with event identifiers, read on 2026-12-04 with the case-insensitive regex `advanc(e|ing)|venues?\b|\bcrew|artist|sponsor|\brider|guest.?list|hospitality|run.?of.?show|runsOfShow|load.?in\b|loadIn\b|catering|showcall|show.?day|showDay` over `src/**/*.ts` and `*.tsx`, excluding tests and generated files. A hit is a file that names an event concept, not a file that is event-only; G1 classifies each.

| Layer                          | Files with hits / files (measured)                       | Examples                                                                                                                                                                                         | Owner in the plan |
| ------------------------------ | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------- |
| `packages/data`                | 108 / 269                                                | `advancing.ts`, `space-bookings.ts`, `local-contacts.ts`                                                                                                                                         | G47               |
| `packages/ui`                  | 22 / 303                                                 |                                                                                                                                                                                                  | G50               |
| `packages/ai`                  | 5 / 19                                                   | Guardrails sentence "production management software for live events" (`features/shared.ts:15`); `LIST_DRAFT_KINDS` `run_of_show` and `checkRunOfShow` (`lists.ts`)                               | G46               |
| `packages/ui-native`           | 6 / 18                                                   |                                                                                                                                                                                                  | G50               |
| `packages/workforce-native`    | 4 / 17                                                   |                                                                                                                                                                                                  | G50               |
| `packages/sync`                | 3 / 12                                                   | `scope.ts`: the crew audience, venue geofences, artist and sponsor audiences                                                                                                                     | G48               |
| `packages/integrations`        | 2 / 47                                                   | the `connectors/ticketing` family                                                                                                                                                                | G49               |
| `packages/platform`            | 2 / 49                                                   | the guest email and guest pass render edge entries                                                                                                                                               | G50, G51          |
| `packages/email`               | 1 / 12                                                   |                                                                                                                                                                                                  | G50               |
| `packages/mcp`, `packages/cli` | 0 / 7, 0 / 13                                            | Only the verb "show"; both list API operations, so they follow `catalog/packs.ts`                                                                                                                | G49               |
| `supabase/functions`           | 3 of 26 function entry files; 15 / 72 files in `_vendor` | `guest-email`, `email-unsubscribe`, `subprocessor-notices`; `_vendor/chunks/platform-edge-guest-pass-render.js` and vendored i18n chunks, generated by `pnpm --filter @xos/platform bundle:edge` | G51               |
| `supabase/seeds`               | 32 / 38                                                  | `0108_schedule_work_show.sql`, `0110_advancing.sql`, `0111_logistics_hospitality.sql`, `0113_people_crew.sql`; no core-only seed exists                                                          | G52               |
| Configuration registries       | see section 5                                            | `capabilities.yaml`, `notification-kinds.yaml`, `shortcuts.yaml`, the settings files, `automation.schema.json` (`trigger_event_type`)                                                            | G53               |
| `canon/`                       | 72 files (section 5)                                     | `canon/import` loads into a fixed xpms schema with no `pack_code`                                                                                                                                | G54               |
