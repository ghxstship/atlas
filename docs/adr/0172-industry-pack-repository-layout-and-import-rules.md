# ADR 0172: Repository Layout for Industry Packs: Workspaces, Route Groups and the Import Rule

- Status: Proposed
- Date: 2026-12-04
- Decider: the owner, on approval. Drafted by work package G4 of the release 6.0 plan; not yet approved
- Plan: [`docs/plans/release-6.0-ghost-ship.md`](../plans/release-6.0-ghost-ship.md), sections 3.0, 3.1 and 4.2 (gate B3), work packages G7, G10, G14 and G27 to G29
- Builds on: [ADR 0170](0170-industry-neutral-core-and-industry-packs.md), sections 1 and 4
- Addresses: RRR-243
- Migrations: none
- Gates the G56 freeze: yes (one of ADRs 0171 to 0177)

## Context

ADR 0170 says core never imports an industry pack and an industry pack may import core. That rule needs a place for industry pack code to live and a check that holds it. Today event code sits inside core workspaces (for example 108 of 269 non-test source files of `packages/data` carry event identifiers, measured, map section 7) and inside the app route trees. The Next.js and Expo Router file routers need every route inside the app folder, so routes cannot move to another workspace.

## Decision

### D1. Industry packs are workspaces under `industry-packs/`

Each industry pack is a pnpm workspace at `industry-packs/<code>/`, published inside the monorepo as `@xos/industry-pack-<code>`. It holds the manifest (ADR 0171), sitemap fragments, messages and term files, canon source, configuration fragments, data, AI and sync code, Edge Function handlers, seeds, help articles and industry pack UI (`web/`, `gateway/`, `native/`), in the shape of plan section 3.1. `industry-packs/_fixture-construction` is a test-only industry pack: it is never published or deployed.

### D2. Industry pack routes sit in route groups inside the apps

Industry pack routes stay inside each app, in a route group named `(industry-pack-<code>)`: `apps/atlas/app/[org]/(industry-pack-events)/...`, and the same in Gateway and Compass. A route group does not change the URL, so slugs stay as they are (ADR 0178 keeps URL slugs as wire words). Console holds no industry pack routes.

### D3. The import rule

- Core never imports `industry-packs/*` or `@xos/industry-pack-*`. Core means every `packages/*` workspace, the four apps outside their `(industry-pack-*)` route groups, `canon/import`, `supabase/functions` and `supabase/seeds`.
- An industry pack may import core.
- An app reaches an industry pack only through the `packages/industry-pack-kit` registries, wired in `apps/*/industry-packs.config.ts` and the generated `industry-packs.generated.ts` (ADR 0171). Those two files are the only core files allowed to name an industry pack package.
- Files inside an `(industry-pack-<code>)` route group may import that industry pack.
- One industry pack never imports another industry pack.

### D4. The rule is a gate

Gate B3 enforces D3 with an eslint boundaries rule or dependency-cruiser (G7). It is blocking from the day `packages/industry-pack-kit` lands. Because the file routers force routes into the app, B3 is a path rule over route groups as well as a package rule.

### D5. Naming

Every path, workspace, route group and package name for the concept says `industry-pack`, never a bare `pack`, because stakeholder packs and Aurora AI request packs already use the word (plan section 3.0, decision D18).

## Alternatives rejected

- **Industry pack routes in the industry pack workspace, mounted by the app.** The file routers do not support routes outside the app folder.
- **Industry pack code in subfolders of core packages** (for example `packages/data/src/events/`). It cannot be checked by a package import rule, and a core-only build would still compile it.
- **One repository per industry pack.** It contradicts one app and one data model per surface (ADR 0170) and splits every fix.

## Consequences

- G14 creates `industry-packs/events` and adds it to `pnpm-workspace.yaml` and `turbo.json`. G27 to G29 and G46 to G52 move event code into it.
- Until G14 lands, the interim form of plan section 6.3 (addendum rule 13) applies: event code in a `packages/*` workspace sits in a file of its own imported only by industry pack screens.
- A core-only build (gate B5) compiles every app with `industryPacks: []`; route groups of absent industry packs return 404.
