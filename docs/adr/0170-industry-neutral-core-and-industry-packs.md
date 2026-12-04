# ADR 0170: An Industry-Neutral Core with Industry Packs, Shipped in 6.0 with the 5.0 Packages

- Status: Proposed
- Date: 2026-12-04
- Decider: the owner. The goal is the owner's of 2026-12-04: "Let's just do this correctly. Create a comprehensive plan now so that we can ship 5.0 and the ghost ship model as 6.0 together so 5.0 and prior is already 6.0 compliant." This record proposes the decisions; the owner decisions it needs are listed in section 12 of the plan
- Plan: [`docs/plans/release-6.0-ghost-ship.md`](../plans/release-6.0-ghost-ship.md)
- Measured map: [`docs/architecture/core-and-packs-map.md`](../architecture/core-and-packs-map.md)
- Addresses: RRR-243
- Migrations: none in this record. The foundation takes 905 block 00 (`905000001` to `905000099`), the conversions take the 906 band (`90600BBSS`), and the contract step takes release 6.1 (`90601BBSS`), all in the nine-digit `9MMmmBBSS` form that `infra/db/src/migration-numbers.ts` enforces, as amended in ADR 0022 by the follow-on record
- Follow-on records: 0171 to 0181 and an ADR 0022 amendment, listed in section 11 of the plan

## Context

XOS was built for live events. The owner has decided that XOS becomes an industry-neutral platform, the "ghost ship" model: one web app (Atlas), one field app (Compass), one external portal (Gateway), one operator console (Console) and one data model, with live events as the first industry pack. Later packs (conferences, touring, film and TV, venue operations, construction, facilities) must reuse that ecosystem rather than fork it.

What the tree holds at v4.20.0 (origin/main 796061564), measured unless marked:

- **Database.** 742 migrations; 951 tables (690 app, 164 private, 97 xpms); 328 enums; 3,107 functions. 35 enums carry event values (for example `project_day_type`: Load In, Show, Load Out, Rehearsal; `external_role_type`: Artist, Artist Representative, Sponsor). `app.projects` carries `event_type_id`, `event_scale` and `event_audience`. The xpms canon is global and written for live events (9 phases, 35 gate criteria, departments such as Talent and Hospitality, roles such as A1/FOH), referenced by 243 foreign-key clauses. About 65 app tables are event-only and about 89 mixed (estimate).
- **No industry pack concept.** Nothing in any schema, registry or app config names an industry or vertical. The word "pack" already names two unrelated shipped concepts: stakeholder packs (`app.stakeholder_packs` and 5 more app tables, 2 private tables, their functions and cron jobs, migrations 6500 to 6503) and Aurora AI request packs (`packages/schemas/plans.yaml`). The nearest switch is `app.capability_modules` with `app.org_module_states` (29 modules, among them show, advancing, hospitality and credentials), which hides a module but leaves its tables, enums and functions in place for every org.
- **Surfaces.** Each shell takes navigation from one sitemap validated by `packages/ia` (Atlas 294 nodes, Gateway 101, Compass 82, Console 20). The validator requires closed lists of personas, external role types, audiences, conditions and tab sets. Atlas shell code keys icons, the create menu, the doors tile and the show-day dashboard by event node ids; Gateway keys tabs by role type; Compass repeats audiences in a hand-written registry and checks `roleType` literally in 3 places. Only Atlas has module keys (20).
- **Words.** 28,413 strings per locale; 1,764 sit in the three event catalogs (advancing, show, hospitality) and about 1,136 more in core files (estimate). The marketing tagline and the Compass store listing speak of live events.
- **API.** v1 has 1,882 operations, 1,307 of them frozen by ADR 0014; 193 operations and 175 schemas are event-shaped. The frozen digest hashes whole operation objects, so renaming or retagging a frozen operation breaks gate 20 and both published SDKs.
- **5.0.** The 68 post-launch packages live on local branches (40 `pl-*` branches for 39 package numbers) and add 213 migrations in 905 blocks 01 and up. 11 are approved. None has shipped. One branch, `pl-16-public-roadmap-and-dutch`, edits the released migration `0150_xpms_canon_seed.sql`.

Production data is small today, so moving data costs least now and more with every customer.

## Decision

### 1. Core and packs

XOS is split into a **core** that names no industry and **industry packs** that own industry concepts. Live events is the industry pack `events`. Because "pack" already names stakeholder packs and Aurora AI request packs, the product always says "Industry pack" (owner decision D18) and every new code name carries `industry_pack`, `industry-pack` or `industryPack` (plan section 3.0); in this record, "pack" alone is shorthand for industry pack. A pack is a workspace under `industry-packs/<code>/` with a manifest, nav fragments, catalogs, term values, canon seed, help articles and UI registered through `packages/industry-pack-kit`. Core never imports a pack; a pack may import core. Apps reach packs only through industry-pack-kit registries, and pack routes sit in `(industry-pack-<code>)` route groups in Atlas, Gateway and Compass.

In the database a pack is a row in `app.industry_packs`; an org's packs are rows in `app.org_industry_packs`; every capability module belongs to a pack or to core; every table, type, function and lookup row has an owner in `private.object_owners`, generated from a `-- industry-pack: core|events` header on every migration after 904190999 and from `private.register_industry_pack_object()`. An org without a pack reads no rows of that pack and calls none of its functions; its domain event catalog lists no code of that pack, and a webhook subscription or automation trigger on such a code is refused. An insert trigger on `app.organizations` gives every new org `events` until a second pack is offered, so an org created by the 4.20 apps during the deploy window or after a rollback has it too.

Event-valued enums become lookup domains (`app.lookup_values`) seeded by packs. Event columns on core tables move to pack extension tables (`app.event_project_profiles`, `app.place_event_specs`). Canon dimensions gain `industry_pack_code`; event rows are tagged `events` and their text is never edited; phase sets let each pack bring its own phases and gate criteria. New pack record kinds use `app.record_kind_schemas` and `app.records.attributes` instead of new 1:1 tables.

### 2. The manifest

Each pack declares itself in `industry-packs/<code>/pack.yaml`: code, version, the core range it requires, modules and permission prefixes, plan features, phase sets, record kinds, lookup values by domain, canon seed files, term files, nav fragments for each app, personas, external role types, Compass audiences, conditions and contributions (dashboard tiles, create menu items, Today blocks, Gateway tabs), fragments for the configuration registries (capabilities, notification kinds and email templates, shortcuts, settings sections, automation triggers), the canon import source, AI list kinds and the Aurora domain line, sync scopes, connector families, Edge Function handlers and demo seeds. `packages/industry-pack-kit` validates it with a zod schema and compiles it into `industry-packs.generated.ts` for each app at build time. `packages/ia` merges core sitemaps with pack fragments and validates the merged tree; its closed lists become base lists that manifests extend. Every pack is in every build, and installation per org is runtime data, so Compass ships one store binary and gates packs at runtime.

### 3. Vocabulary over a frozen API

Display words and wire words are separate. Core catalogs use term tokens (`{term:site}`, `{term:workforce}` and about 40 others, estimate), resolved per org in this order: an org override, then the org's pack, then core. With the events pack an org sees exactly today's words (Venue, Crew, Show, Advance). Without it, core shows neutral words.

Wire words do not change. v1 paths, operationIds, schemas, properties and enum values stay byte-identical against the frozen digest. Where the database moves, v1 reads through compatibility views. Names such as `venue_id`, `home_venue_id`, `/venues`, `production_state`, phase code `ADV`, the Crew tag and the permission codes `advancing.*`, `show.*`, `hospitality.*` and `credentials.*` stay, each listed with a neutral meaning in a wire allowlist. The domain event codes and refusal rule codes of released objects are wire values too (webhook payloads, the event catalog and the `rule` field of 422 bodies); they stay, listed in the allowlist and owned by the pack of the table or function they belong to. Ownership of each operation by a pack is recorded in a sidecar, `packages/api/src/catalog/industry-packs.ts`, outside the digest. A v1 call to a pack operation for an org without the pack returns the existing module-disabled error. There is no v2 in 6.0.

### 4. What compliant means

"5.0 and prior is 6.0 compliant" means, at the 6.0 tag: every event concept in the tree, from 4.x and from every PL package, is registered to the events pack; no core identifier, value, string, nav node or help article carries an event term outside the wire allowlist, where core means every `packages/*` workspace, the four apps, `canon/import`, `supabase/functions` and `supabase/seeds`; the old enum columns and event columns kept for the deploy window are owned by events and flagged for the 6.1 contract; core builds and runs with no pack; a test-only fixture pack adds a second industry with zero core edits; and an events org sees the same navigation, labels and data as on 4.20. The word "event" is an event term where it names the occasion (event types, scale, audience, the Event record kind) and not where it is a technical word (domain events, webhook events, automation trigger events); the term registry lists the occasion identifiers by name and pattern. Automated gates prove each clause (`pnpm lint:industry-pack-boundary`, the pgTAP `industry_pack_boundary` test, an import boundary, merged and core-only IA validation, core-only e2e, the fixture-pack e2e, pack-gated access tests, the v1 digest, contract snapshots, an extended migration-number test and the restore drill). The boundary gates start in report mode with a ratchet that only lets counts fall, and block at zero for the tag.

### 5. 6.0 ships the split together with the 5.0 packages

There is no 5.0 tag. Release 6.0 contains every approved PL package and the core and pack split, through one release train, one CI run, a restore drill, staging and production. The foundation lives on a local `train-6.0` branch in 905 block 00, which sorts before every PL block; nothing of it reaches production before 6.0. PL migrations keep their 905 numbers and, never having been released, are brought into compliance in place. Conversions of 4.x objects run last in the 906 band. They expand, backfill and switch readers in 6.0 and keep the old columns synced both ways; a code with no label in the old enum is refused, never written as null, and a value added to a converted domain before 6.1 adds the old label in the same migration. The 4.20 apps therefore keep working while the migrations land, as the production runbook's expand and contract rule requires; release 6.1 drops the old types and columns. The release order follows the runbook: CI on the release pull request, the drill, migrations to staging and production, then the merge to `main` that deploys the apps. The foundation is frozen by a fixture-pack proof before any `pl-*` branch rebases onto it. Released migrations are never edited; a hash check against v4.20.0 enforces this from the next 4.x train, and the PL16 edit to `0150_xpms_canon_seed.sql` is repaired by a forward migration. The 5.0 conductor, paused by the owner on 2026-12-04 until the plan is approved, is relaunched right after the owner approves the plan and this record, with the boundary rules in every implementer, reviewer and repair prompt. Only the steps that need the frozen foundation wait for it: rebases onto `train-6.0`, retrofits, registry calls, lookup rows and the pack message folder, for which the plan gives interim forms. Approved packages keep their approval and receive a scoped retrofit after the freeze; PL34, PL51, PL55 and PL7 wait for the spine work they depend on.

### 6. Rules in force on approval

The rules in the "Industry-neutral core (ADR 0170)" section of `AGENTS.md` are proposed with this record. They bind all new work, on main and on every `pl-*` branch, from the day the owner approves this record; that date is written into the Status line and the AGENTS.md section. Until then only the rules that restate approved records bind: released migrations are never edited (ADR 0022) and v1 stays frozen (ADR 0014).

## Alternatives rejected

- **Delete every event word from the product.** It would rename frozen v1 wire names, break both SDKs and every saved permission, and rewrite gate evidence history. Ownership with a wire allowlist meets the goal without breaking the contract.
- **One app per industry, or a fork per pack.** It contradicts the owner's model of one web app, one field app, one portal and one data model, and multiplies every fix.
- **Ship 5.0 first and make it compliant in 6.0.** 5.0 would then release event enums, columns and strings that 6.0 must convert again under the released-migration rule, after customers hold data in them. The owner chose one release.
- **Ship the foundation dark on main as a 4.x release.** It would make the registry, project types and canon `industry_pack_code` released and immutable before the fixture pack proves the design, and puts part of the 5.0 and 6.0 work in production ahead of the train.
- **Re-block every PL migration into a 6.0 band.** It renames about 213 files across 40 branches mid-build for no gain; the 905 numbers already sort correctly.
- **Keep event enums and columns until 7.0, synchronized by triggers.** Core tables would carry event concepts through a whole major version and the cost of moving them grows with each customer. Keeping them owned and synced for one release, until 6.1, is the minimum the expand and contract rule needs.
- **Drop the old types and columns inside 6.0.** Migrations run before the apps deploy, so the 4.20 apps would hit dropped columns during the deploy window; it breaks the runbook's expand and contract rule.
- **Call the concept a bare "pack", or an "edition".** "Pack" already names stakeholder packs and Aurora AI request packs, in tables, functions, cron jobs, strings and billing, so a bare name would be ambiguous in code, in the product and in the Terms. "Edition" reads as a plan tier next to the plans in `plans.yaml`.
- **A Postgres schema per pack.** It moves hundreds of tables and every foreign key and policy for no gain over ownership by registry.
- **API v2 with neutral names in 6.0.** It doubles the contract surface in the same release as the split; it is a later release with its own record.
- **One Compass store build per pack.** Each pack would need its own store review, while Apple and Play enrollment are still pending.

## Consequences

- Every new migration after 904190999 starts with `-- industry-pack: core` or `-- industry-pack: events`, and every new object has an owner.
- New industry vocabulary goes into lookup rows and pack catalogs, never into new Postgres enums or core strings.
- The 11 approved PL packages and every package built before the conductor relaunch or with the interim forms before the foundation freeze need a scoped retrofit (about 33 to 38 conductor units in total, estimate). The ghost ship work adds about 75 units (estimate).
- About 2,900 event strings move or are rewritten in en-US and es-US together.
- Every reader of a tagged canon dimension filters by the org's packs; a missed filter is a leak or a gap, so the pgTAP suite tests the filter.
- Compass navigation gains a runtime pack condition; the field app is checked per audience in the simulator before release.
- The permission codes and module codes keep their event names for good; a later rename would break custom roles.
- Marketing, the Compass store listing, the Terms and the help center change in lockstep with the 6.0 tag. Legal copy stays AI-drafted; no attorney has reviewed it.
- A second industry pack becomes a manifest, seed rows and pack tables, with no core change.
