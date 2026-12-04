# ADR 0180: Navigation From Merged Manifests, Runtime Industry Pack Gating in Gateway and Compass, and One Compass Binary

- Status: Proposed
- Date: 2026-12-04
- Decider: the owner, on approval. Drafted by work package G4 of the release 6.0 plan; not yet approved
- Plan: [`docs/plans/release-6.0-ghost-ship.md`](../plans/release-6.0-ghost-ship.md), sections 3.6, 3.7 and 4.2 (gates B4, B5 and B10), work packages G16 and G27 to G30, and decision D10
- Builds on: [ADR 0170](0170-industry-neutral-core-and-industry-packs.md), section 2; [ADR 0006](0006-sitemap-interpretation.md); [ADR 0028](0028-compass-launch-contracts.md); ADR 0171 (the manifest)
- Addresses: RRR-243
- Migrations: none

## Context

Each shell takes navigation from one sitemap validated by `packages/ia`: Atlas 294 nodes, Gateway 101, Compass 82, Console 20 (measured). The validator requires closed lists of personas, external role types, audiences, conditions and engagement tab sets (`packages/ia/src/schema.ts`, `validate.ts`). Only Atlas nodes carry module keys (20); Gateway and Compass have none. Gateway keys engagement tabs by role type; Compass repeats audiences in `apps/compass/src/domain/external.ts` and checks `roleType` literally in 3 places; about 15 Compass workforce screens sit outside the sitemap. Compass is not yet in either store, and Apple enrollment and Play verification are pending.

## Decision

### D1. The sitemap is core plus industry pack fragments

`parseSitemap` becomes `loadSitemap(core, fragments[])`. It merges industry pack fragments into the core sitemap by group, project tab, engagement tab set, content block and persona, then runs `validateSitemap` on the merged tree. The closed lists (ATLAS_PERSONAS, EXTERNAL_ROLE_TYPES, COMPASS_AUDIENCES, ENGAGEMENT_TAB_SET_KEYS, CONDITIONS) become base lists that manifests extend. The generators (Atlas `routes.config.ts` and its stubs, Gateway and Compass `scripts/navigation.ts`) emit from the merged tree. With the events industry pack, the generated output equals today's.

### D2. Every node names its module

Every node in every shell carries `module`; Gateway and Compass gain module keys. The module-to-pack map comes from the manifests. No core node may link to an industry-pack-only route.

### D3. Gate B4 validates merged and core-only

The tree must validate with every industry pack and with each industry pack removed. B4 blocks.

### D4. Atlas

Atlas filters industry pack nodes at run time from the org's industry packs, extending `NavContext.disabledModules` and `requireModuleNode` (an industry pack route of an org without the industry pack returns 404). The shell hard-codes (nav icons, create menu kinds, peek, inbox describers, the doors tile and the show-day dashboard) move to industry-pack-kit registries (G27).

### D5. Gateway

Gateway gates industry pack tabs server-side from the industry packs of the org that holds the engagement (`app.org_industry_pack_codes`, ADR 0173). The artist, artist-representative and sponsor tab sets and the 11 industry pack tabs move into `(industry-pack-events)`; `(public)/advance` moves to the industry pack; marketplace application modes `artist` and `slate` are registered by the industry pack (G28).

### D6. Compass: one binary, gated at run time

- Compass ships one store binary with every industry pack (decision D10). `withTenant` in `apps/compass/app.config.ts` gains an optional `industryPacks: [...]`, defaulting to every industry pack.
- The session payload carries the org's industry packs. An `industry-pack:<code>` and a `module:<code>` condition are evaluated on the device.
- The 3 literal role checks become manifest audiences; EXTERNAL_PAGES is generated from the merged sitemap; the workforce screens come under the sitemap; Today blocks come from a registry (G29).
- Native modules stay core. Industry pack UI ships in the binary and can change over the air.

### D7. Proof

Gate B5 builds and runs Atlas, Gateway and Compass with `industryPacks: []` on a core-only seed org and finds no event word and no industry pack route. Gate B10 shows an events org the same navigation, labels and data as on the last 4.x release. Compass is checked in the iOS Simulator for the crew, artist and sponsor audiences before release.

## Alternatives rejected

- **One Compass store build per industry pack.** Each industry pack would need its own store review while enrollment is still pending, and an org that adds an industry pack would need a new app.
- **Gate industry packs only in the client.** A Gateway or Compass user could reach an industry pack route or sync an industry pack table directly; gating server-side and in row-level security (ADR 0173) keeps the database the authority.
- **Separate sitemaps per industry pack with no merge.** Personas, project tabs and tab sets are shared between core and industry packs; without a merge, the validator could not prove that no core node links to an industry pack route.

## Consequences

- A wrong runtime condition can hide crew screens; the simulator crawl per audience and B10 guard it.
- Console stays core; it gains the industry packs panel of ADR 0173 (D7).
- A later industry pack adds navigation by adding fragments to its manifest; no shell file changes.
