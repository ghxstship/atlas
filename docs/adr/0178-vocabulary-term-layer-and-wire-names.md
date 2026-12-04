# ADR 0178: The Vocabulary Term Layer, and Wire Names Versus Display Words

- Status: Proposed
- Date: 2026-12-04
- Decider: the owner, on approval. Drafted by work package G4 of the release 6.0 plan; not yet approved
- Plan: [`docs/plans/release-6.0-ghost-ship.md`](../plans/release-6.0-ghost-ship.md), sections 3.0, 3.4, 4.1 item 2 and 10, work packages G2, G5, G17, G31, G32 and G46, and decisions D5, D6 and D18
- Builds on: [ADR 0170](0170-industry-neutral-core-and-industry-packs.md), section 3; [ADR 0010](0010-localization-and-right-to-left.md)
- Addresses: RRR-243
- Migrations: `905000022` (G17, `app.org_term_overrides`)

## Context

Each locale holds 28,413 strings (measured). 1,764 sit in the three event catalogs (advancing 923, show 488, hospitality 353) and about 1,136 more in core files (estimate). The top event terms are crew, venue, event, credential and advance. An org of another industry must see neutral words, and an events org must see exactly today's words (gate B10). At the same time, the v1 API, table and column names, permission codes, phase codes and URL slugs carry event words that cannot change without breaking the frozen contract (ADR 0014), both SDKs and saved custom roles.

## Decision

### D1. Display words and wire words are separate

- **Wire words** never change in 6.0: v1 paths, operationIds, schemas, properties and enum values; table and column names; permission codes (`advancing.*`, `show.*`, `hospitality.*`, `credentials.*`, decision D6); module codes; phase codes such as `ADV`; URL slugs; and the domain event codes and refusal rule codes of released objects. Code names for the new concept (`industry_pack` and its forms) are wire words too.
- **Display words** are what a person reads. They change freely, per org.

Every wire word that holds an event term is listed with its neutral meaning in `packages/schemas/industry-pack-boundary/wire-allowlist.yaml` (G5, completed by G26). Gate B1 exempts what the allowlist names and nothing else.

### D2. Term tokens

Core catalogs use term tokens: `{term:site}`, `{term:workforce}`, `{term:partner}`, `{term:prepare}` and a closed list of about 40 (estimate, fixed by G2). Values live in three places:

- core: `packages/i18n/terms/core/<locale>.json`;
- an industry pack: `industry-packs/<code>/terms/<locale>.json`;
- an org: `app.org_term_overrides`, extending the `verbiage_terms` pattern.

### D3. Resolution order

A token resolves to the org override, then the org's primary industry pack (`app.org_primary_industry_pack`, ADR 0173), then core. An org with no primary industry pack, or whose primary industry pack is suspended, gets core terms. The resolver sits in the existing message loader for Atlas, Gateway, Compass and email. Compass resolves at run time, not as a build constant.

### D4. Core display terms

Core uses neutral words (decision D5): Venue becomes Site, Crew becomes Workforce (Team in short labels), the Production nav group becomes Projects, the Advance phase label becomes Prepare (code `ADV` kept), act Show becomes Operate, and Settlement becomes Closeout. The events terms map each back, so an events org sees today's words.

### D5. Catalog moves

`advancing.json`, `show.json` and `hospitality.json` move to `industry-packs/events/messages/<locale>/` (G31). The about 1,136 event strings in core files are rewritten with tokens or moved under industry pack keys. Help, email and canon labels follow (G32). The Aurora guardrail sentence becomes a core sentence plus a domain line from the primary industry pack (G46). en-US and es-US change together (gate B11).

### D6. "Event" and "pack" in the term list

"Event" is a term only where it names the occasion (event types, scale, audience, the Event record kind), checked by the occasion rule of plan G5; technical uses (domain events, webhook events, `trigger_event_type`) are not. In core catalogs, each "event" string is rewritten with a token or listed by message key under `technical_event_keys` in the allowlist. "Pack" alone is never a product label: the product says "Industry pack" (decision D18), and the naming rule of plan section 3.0 flags any other new use.

## Alternatives rejected

- **Rename the wire names to neutral ones.** It breaks gate 20, both SDKs, every saved permission and every webhook consumer. A v2 with neutral names is a later release (ADR 0179).
- **Fork the catalogs per industry pack.** 28,413 strings per locale would be copied for each industry pack, and fixes would drift.
- **Resolve terms at build time.** An org's industry pack is runtime data, and Compass ships one binary for every industry pack (ADR 0180).
- **Free-text terms per org only.** Without industry pack values, every events org would have to set about 40 overrides to see today's words.

## Consequences

- G2 writes the term list and the events values in en-US and es-US, and updates the glossary (venue to recinto, settlement to liquidacion, re-keyed to terms).
- G17 builds the resolver; with the events terms active its output equals today's catalogs by snapshot.
- The wire allowlist grows only through review. A new wire word with an event term needs an allowlist entry and a reason.
- Marketing, the store listing, the Terms and help change in lockstep with the 6.0 tag (plan section 10).
