<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->

## Industry-neutral core (ADR 0170)

XOS is becoming an industry-neutral core with live events as industry pack one (`events`). Release 6.0 ships that split together with every 5.0 package, so all work from 2026-12-04 on, on main and on every `pl-*` branch, follows these rules. The plan is `docs/plans/release-6.0-ghost-ship.md`; the measured map is `docs/architecture/core-and-packs-map.md`. Until the gates named here exist, the reviewer checks each rule by hand.

1. **No event term in core.** Do not put a live-events term (show, advance, rider, venue, crew, artist, sponsor, guest list, BEO, load-in, load-out, settlement, run of show, day sheet, catering, stage, showcaller and the like) in a new core table, column, enum value, comment, check constraint, function name, nav node, core i18n file, help article or email. Names frozen in API v1 (`venue_id`, `home_venue_id`, `/venues`, `production_state`, phase code `ADV`, permission codes such as `advancing.*` and `show.*`) stay as they are.
2. **New event concepts belong to the events pack.** Put them in pack-owned tables, pack-keyed catalogs and pack-owned modules. Once the registry exists, register each object with `private.register_pack_object('events', ...)` in the same migration.
3. **No new industry enums.** Do not create a Postgres enum whose values are industry words, roles, purposes or kinds. Use a lookup table seeded by a pack. Machine states (for example draft, active, closed) may stay enums.
4. **No event columns on core tables.** Put event-specific attributes in a 1:1 pack extension table or a kind-scoped attribute, never as a new column on a core table such as `app.projects` or `app.records`.
5. **Neutral words in core strings.** New core strings use neutral words (site, workforce, partner, closeout, prepare). Event wording goes in the event catalogs (`advancing`, `show`, `hospitality`, and from 6.0 `packs/events/messages`). Write es-US with en-US.
6. **Every nav node names its module.** New sitemap nodes in Atlas, Gateway and Compass carry `module`. Gateway and Compass code never checks an event role literally (`roleType === "artist"`); it reads audiences from the sitemap or the pack manifest.
7. **Canon is tagged, never edited.** Do not edit xpms canon text in place. Add rows, and once `pack_code` exists, tag them with it.
8. **API v1 stays frozen.** Do not change a frozen v1 operation, schema, property or enum value. New endpoints go in `packages/api/src/catalog/additions.ts`.
9. **Migrations.** Every new migration numbered above 904190999 starts with `-- pack: core` or `-- pack: events`. Released migrations (904190999 and below) are never edited; change a released object with a new migration. PL packages stay in their own 905 block; 905 block 00 is reserved for the 6.0 foundation and the 906 band for the 6.0 conversions.
10. **Core never imports a pack.** Core packages and core routes never import `packs/*` or `@xos/pack-*`. A pack may import core; apps reach a pack only through `packages/pack-kit` registries.
