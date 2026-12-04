# ADR 0175: Canon Rows Carry an Industry Pack Code, and Phase Sets Give Each Industry Pack Its Own Phases

- Status: Proposed
- Date: 2026-12-04
- Decider: the owner, on approval. Drafted by work package G4 of the release 6.0 plan; not yet approved
- Plan: [`docs/plans/release-6.0-ghost-ship.md`](../plans/release-6.0-ghost-ship.md), sections 3.3 (Canon, Phases and gates), 13 (canon reader risk), work packages G13, G21, G54 and G56, and decision D8
- Builds on: [ADR 0170](0170-industry-neutral-core-and-industry-packs.md), section 1; [ADR 0012](0012-canon-rulings.md)
- Addresses: RRR-243
- Migrations: `905000009` to `905000020` (G13, shared with ADR 0176) and 906 block 03 (G21, the canon readers)
- Gates the G56 freeze: yes (one of ADRs 0171 to 0177)

## Context

The xpms schema holds 97 global tables (no `org_id`), seeded with live-events content: 9 phases (Scope, Engage, Advance, Procure, Build, Install, Operate, Amplify, Close), 3 acts (PLAN, BUILD, SHOW), 35 gate criteria, 10 departments, 114 disciplines, 6 tiers and 35 roles, among others. 243 foreign-key clauses reference xpms (measured). Gate criteria are already evaluated as data through `app.gate_evidence` and `app.pass_gate`, so the structure is less locked than the words.

The canon text is the product of rulings (ADR 0012) and is released in `0150_xpms_canon_seed.sql`, which may not be edited. A second industry pack needs its own phases, criteria, departments and roles beside the event ones, and an org must see only the rows of its industry packs.

## Decision

### D1. Every canon dimension gains `industry_pack_code`

`industry_pack_code` (default `core`) is added to dim_phase, dim_act, dim_gate_criterion, dim_department, dim_discipline, dim_team, dim_tier, dim_touchpoint, dim_record_kind, dim_record_subtype, role, elements, operational_domain, emergency_protocol and the std and production_template tables. Existing rows are tagged `events` by an update of that column alone.

### D2. Canon text is never edited

No migration in 6.0 changes a canon text column. G13's pgTAP compares a hash of every text column before and after. A correction to canon wording is a new row or a new label, never an update of a released row.

### D3. Phase sets

`xpms.phase_set(code, industry_pack_code)` groups phases and gate criteria: dim_phase and dim_gate_criterion gain `phase_set_id`. Today's 9 phases and 35 criteria become the phase set `events.xpms`. `app.projects.phase_set_id` is backfilled with `events.xpms` for every existing project. A new project takes the phase set of the org's primary industry pack, or the core set when the org has none (ADR 0176). The gate engine reads criteria by the project's phase set (G21). Phase codes such as `ADV` stay as they are: they are wire values (ADR 0178).

### D4. A neutral core phase set

Core ships a minimal phase set of four phases, Plan, Prepare, Deliver and Close (decision D8), inserted as new rows tagged `core` in 905 block 00. It is the phase set of an org with no primary industry pack, or whose primary industry pack is suspended.

### D5. Readers filter by the org's industry packs

`xpms.visible_for_org(org)` returns the industry pack codes whose canon an org may see: `core` plus its installed, non-suspended industry packs. Every reader of a tagged dimension filters through it (G21; about 150 to 250 functions and views, estimate). The pgTAP suite carries a test that fails when a reader skips the filter, and golden gate evidence proves existing projects pass the same gates.

### D6. The importer takes an industry pack

`canon/import` stays core. It takes an industry pack directory, an `industry_pack_code` and a phase set instead of fixed `canon/` paths, and writes `industry_pack_code` on every row. The events canon source (`canon/source`, `canon/map`, `canon/rulings`) moves to `industry-packs/events/canon/` (G54). Its output for events must equal today's by hash. The released canon seed is not regenerated.

### D7. Canon labels

`xpms.canon_labels`, read through `apps/atlas/lib/canon/labels.ts`, gains `industry_pack_code` like the dimensions (G32).

## Alternatives rejected

- **Copy the canon per org.** It multiplies the seed by the number of orgs and forks every ruling.
- **Rewrite the event canon into neutral words.** It edits released text, breaks the rulings of ADR 0012 and changes what events orgs see (gate B10).
- **Make the event phases the core phases and relabel them per industry pack.** A second industry pack's lifecycle does not have nine phases with event gates; relabeling cannot change the criteria.
- **A separate xpms schema per industry pack.** It doubles the 243 foreign keys and the reader functions.

## Consequences

- G21 is the largest risk of the train: a missed filter leaks or hides industry pack rows. It is tested per reader and drilled on a production snapshot.
- The fixture industry pack proves the design by loading its own phase set and canon rows through the importer with zero importer edits (G56, B6).
- Canon es-US coverage stays at 178 of 930; raising it is out of scope for 6.0.
