# ADR 0177: Record Kind Schemas and the Attributes Column

- Status: Proposed
- Date: 2026-12-04
- Decider: the owner, on approval. Drafted by work package G4 of the release 6.0 plan; not yet approved
- Plan: [`docs/plans/release-6.0-ghost-ship.md`](../plans/release-6.0-ghost-ship.md), section 3.3 (Record kinds, Custom fields), work packages G18 and G22
- Builds on: [ADR 0170](0170-industry-neutral-core-and-industry-packs.md), section 1; ADR 0175 (canon tagging)
- Addresses: RRR-243
- Migrations: `905000023` to `905000030` (G18) and 906 block 04 (G22)
- Gates the G56 freeze: yes (one of ADRs 0171 to 0177)

## Context

`app.records` is the core spine for work items. Its kinds are rows in `xpms.dim_record_kind` and `dim_record_subtype` (26 global kinds), and many kinds have a one-to-one extension table, among them `record_rehearsal`, `record_strike` and `record_event`, which belong to live events. Code compares kinds by name in 4 places (Build 2, Strike 2) and phase `OPR` in 1 (measured). A second industry pack would need new extension tables and new comparisons for each of its kinds.

## Decision

### D1. Kinds and subtypes carry an industry pack

`dim_record_kind` and `dim_record_subtype` take `industry_pack_code` (ADR 0175). Rehearsal, Strike and Event and their extension tables are registered to `events` (G22).

### D2. Flags replace name comparisons

Kinds gain `is_build` and `is_teardown`. The 4 Build and Strike comparisons become checks of those flags, and the `OPR` comparison becomes an industry-pack-seeded rule. The pgTAP suite proves the flags give the same results as the comparisons (G18, G22).

### D3. Kind schemas and the attributes column

- `app.record_kind_schemas(kind, json_schema)` holds a JSON Schema for a kind's own attributes.
- `app.records.attributes jsonb` holds those attributes. A trigger validates them against the kind's schema on insert and update and refuses invalid values.
- An industry pack adds a kind by seeding a kind row and its schema. It adds no extension table.

The existing extension tables stay as they are; nothing is moved into `attributes`.

### D4. Custom fields scope by kind

Custom fields gain `record_kind` scoping (shared with ADR 0176, D5), so an org can add fields to one kind without touching others.

## Alternatives rejected

- **A new one-to-one table for every industry pack kind.** Each would need its own migration, policies, API schema and sync scope; an industry pack would no longer be a manifest plus seed rows.
- **Untyped attributes with no schema.** Validation would move into every client; the trigger keeps the database the authority.
- **Move existing extension tables into `attributes`.** It changes v1 shapes and released objects for no gain in 6.0.

## Consequences

- The fixture industry pack adds 2 record kinds with attribute schemas and zero core edits (G56, B6).
- New industry pack kinds are indexed through expression indexes on `attributes` where a query needs it, decided per kind.
- A kind that later needs relational shape (many rows, foreign keys) still gets its own industry pack table; `attributes` is for scalar fields of one record.
