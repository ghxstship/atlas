# ADR 0171: The Industry Pack Manifest and the industry-pack-kit Registries

- Status: Proposed
- Date: 2026-12-04
- Decider: the owner, on approval. Drafted by work package G4 of the release 6.0 plan; not yet approved
- Plan: [`docs/plans/release-6.0-ghost-ship.md`](../plans/release-6.0-ghost-ship.md), sections 3.1, 3.2, 3.6 and 4.2, work packages G10, G14, G16, G46, G48, G49, G51 and G53
- Builds on: [ADR 0170](0170-industry-neutral-core-and-industry-packs.md), section 2
- Addresses: RRR-243
- Migrations: none. The manifest is build-time data; the per-org install lives in the registry of ADR 0173
- Gates the G56 freeze: yes (one of ADRs 0171 to 0177)

## Context

ADR 0170 decided that each industry pack declares itself in one manifest and that apps reach an industry pack only through registries in a new package. It left the format, the validation and the list of registries to this record.

Today the closest thing is the sitemap compile step: each shell's sitemap is validated by `packages/ia` and compiled into generated TypeScript at build time. Event concepts are wired in by hand elsewhere: Atlas keys icons, the create menu, the doors tile and the show-day dashboard by event node ids (`apps/atlas/lib/shell/nav-model.ts`, `create-menu.ts`, `lib/dashboard/layout.ts`); Compass repeats audiences in `apps/compass/src/domain/external.ts`; the configuration registries in `packages/schemas` (capabilities, notification kinds, shortcuts, settings, automation triggers) are single core files (map sections 2 and 7).

## Decision

### D1. One manifest per industry pack: `industry-packs/<code>/pack.yaml`

The manifest lists, for one industry pack: `code` (`^[a-z][a-z0-9-]{1,30}$`, equal to its row in `app.industry_packs`), `version`, `requires_core` (a semver range), `label_key`, `modules` (each with its `permissions_prefix`, or `extends` for an industry pack preset on a core module), `plan_features`, `phase_sets`, `record_kinds`, `lookups` by core lookup domain, `canon` files, `terms`, `nav` fragments for Atlas, Gateway and Compass, `personas`, `external_role_types`, `compass_audiences`, `conditions`, `contributions` (dashboard tiles, create menu items, Today blocks, Gateway tabs), `api_tags`, `help`, `config` fragments, `canon_import`, `ai`, `sync_scopes`, `connectors`, `edge_functions` and `seeds`. Plan section 3.2 holds the events manifest as the worked example. A manifest only adds; it never removes or overrides a core entry.

### D2. `packages/industry-pack-kit` validates and compiles it

The kit holds the zod schema of the manifest, the loader, the merger and the validator. At build time it compiles every manifest into `industry-packs.generated.ts` in each app, the same way the sitemaps compile today. An invalid manifest fails the build. Each app wires its industry packs in `apps/*/industry-packs.config.ts`; that file and the generated file are the only places an app names an industry pack.

### D3. The registries

The kit owns every registry through which core code reaches industry pack code:

- **Shell:** nav icons, create menu kinds, peek, inbox describers, dashboard tiles and Home > Today blocks (Atlas); Gateway tab components and marketplace application modes; Compass screens and Today blocks.
- **Configuration:** capabilities, notification kinds and their email templates, shortcuts, settings sections and automation triggers. `packages/schemas` loads each as a core file plus the `config` fragments of every manifest, and its generators emit merged output (G53).
- **Platform layers:** the Aurora domain line and AI list kinds with their checkers (G46), sync scopes (G48), connector families (G49), Edge Function handlers (G51) and demo seeds (G52).
- **Ownership types** shared with the register of ADR 0173.

A registry rejects a key that is already registered, so two industry packs cannot claim one node, tile or kind.

### D4. Every industry pack is in every build

Each build carries every industry pack's compiled manifest and UI. Which org has which industry pack is runtime data (ADR 0173), so installing or suspending an industry pack for an org needs no deploy. A registry entry whose industry pack the org lacks is filtered out at run time, the same way `NavContext.disabledModules` hides a module today.

### D5. Validation runs merged and core-only

Every validator that reads a manifest runs twice in CI: on core plus every industry pack, and on core alone. Both must pass (gate B4, and B5 for the registries).

## Alternatives rejected

- **Code-first registration** (each industry pack calls `register()` from its own module at import time). Import order would decide what is registered, and core could not be validated without importing the industry pack, which breaks the import rule of ADR 0172.
- **One manifest per app.** Modules, terms and lookups are shared by every app; splitting them would let the apps disagree about what an industry pack owns.
- **Manifests loaded at run time from the database.** Navigation and registries compile at build time today and are checked by the sitemap validator; moving them to run time would lose that check. Only installation is runtime data.
- **Letting a manifest override a core entry.** It would let an industry pack change what a core-only org sees, which B5 forbids.

## Consequences

- G10 builds the kit; G14 writes the events manifest; G16, G46, G48, G49, G51 and G53 move each hard-coded event concept behind a registry.
- The test-only fixture industry pack (`industry-packs/_fixture-construction`) is the proof that a second industry pack needs a manifest and no core edit (G56 part one, G39 part two).
- A new contribution point is a kit change and a new record, never a special case in an app.
