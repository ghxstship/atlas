# ADR 0174: Lookup Domains Replace Event-Valued Enums

- Status: Proposed
- Date: 2026-12-04
- Decider: the owner, on approval. Drafted by work package G4 of the release 6.0 plan; not yet approved
- Plan: [`docs/plans/release-6.0-ghost-ship.md`](../plans/release-6.0-ghost-ship.md), sections 3.3 (Typed vocabulary), 6.1 and 8.1, work packages G12, G19, G57 and B6, B13, and decisions D9 and D16
- Builds on: [ADR 0170](0170-industry-neutral-core-and-industry-packs.md), sections 1 and 5
- Addresses: RRR-243
- Migrations: `905000006` to `905000008` (G12, the foundation) and 906 block 01 (`9060001SS`, G19, the conversions). The contract step is release 6.1 (`90601BBSS`)
- Gates the G56 freeze: yes (one of ADRs 0171 to 0177)

## Context

35 of the 328 Postgres enums carry event values (measured), for example `project_day_type` (Load In, Show, Load Out, Rehearsal), `scope_kind` (Engagement Root, Standing Venue, Show), `external_role_type` (Artist, Artist Representative, Sponsor) and `cost_center_kind` (Event). A second industry pack cannot add its own values to an enum without a core migration, and an enum value cannot be hidden from an org without the industry pack.

Three facts shape the fix:

- Postgres 17 refuses to use an enum value in the transaction that adds it, and every migration file runs in one transaction. `0901_plan_entitlements_aurora_legend.sql` and `0640_view_types.sql` already add labels alone for this reason.
- Migrations run before the apps deploy (`infra/runbooks/production.md`, Deploy order). The apps of the last 4.x release read and write the enum columns during the deploy window and after an Instant Rollback.
- The PL packages (905 blocks 01 and up) are built before the conversions and need the lookup machinery to exist when they run.

## Decision

### D1. The lookup table and its helpers live in the foundation

- `app.lookup_values(domain, code, industry_pack_code, label_key)`.
- A trigger-checked text foreign key: a column of a converted domain is `text`, and a trigger calls `private.lookup_code_valid(domain, code)`.
- `private.lookup_domains(domain, compat_enum, accepts_new_values)`: one domain for each 4.x enum that G19 converts (the list comes from G1), seeded with that enum's labels.
- `private.add_lookup_value(domain, code, industry_pack_code, label_key)` adds a row. It never alters a type. For a domain with a compatibility enum it requires the label to exist already and otherwise refuses with `lookup_code_not_in_compat_enum`.

These sit in 905 block 00, before every PL block, so PL migrations can add lookup rows themselves.

### D2. Conversions expand in 6.0 and contract in 6.1

In 906 block 01 (G19), each event-valued enum column gains a text column with the lookup foreign key. The migration backfills it, switches every 4.x reader and writer, and adds a two-way sync trigger that keeps the old enum column and the new text column equal. G57 switches PL code. The backfill fails if any label of a converted enum, including one a PL migration added, has no lookup row. `api_public` signatures are kept. Release 6.1 drops the old types, columns and triggers once no deployed build reads them (decision D16). Until then the old columns are owned by `events` and flagged `contract_in: 6.1` in the register (ADR 0173), and B2 counts them as compliant.

### D3. A code with no enum label is refused, never nulled

The sync trigger never writes null. Until 6.1, a new value for a converted domain takes two migrations: first `alter type ... add value if not exists` alone, committed; then the lookup row through `private.add_lookup_value`. A domain whose 4.x readers fail on a label they do not know (the restore drill B13 seeds one such row and smoke-tests the last 4.x apps on it) is registered with `accepts_new_values = false` and takes no new value until 6.1.

### D4. Which enums convert

An enum converts when its values are industry words, roles, purposes or kinds. Machine states with no domain words (draft, active, closed and the like) stay enums. `cost_center_kind` gains a neutral `Project` value and keeps `Event` as the events code (decision D9). The final list is G1's; the plan names about 35.

### D5. No new industry enums

From the approval of ADR 0170, no migration creates a Postgres enum whose values are industry words. Until G12 lands, a new industry-valued domain is a text column with a check constraint on an industry-pack-owned table, or an industry-pack-owned table of codes (addendum rule 13, plan section 6.3); the package's retrofit moves it into a lookup domain.

## Alternatives rejected

- **Keep the enums and add industry pack values to them.** Every industry pack would need a core migration, and an org could not be kept from seeing another industry pack's values.
- **One lookup table per domain.** About 35 tables with the same shape, and a new industry pack domain would need a new table.
- **A real foreign key to `app.lookup_values` on (domain, code).** Each referencing column would need a constant domain column beside it. The trigger check keeps the column a plain `text` and the v1 wire value unchanged.
- **Drop the enum columns inside 6.0.** The last 4.x apps would hit dropped columns in the deploy window, which breaks the expand and contract rule.
- **Let the helper add the enum label itself.** The value could not be used in the same transaction, so the lookup row and the old column would disagree.

## Consequences

- Every converted column has a pgTAP case for old-to-new and new-to-old sync, for a refused code and for a value added through the two-migration path (G19). No enum label is added inside a test transaction; the fixture test seed commits its label in its own migration first (B6).
- Generated types are regenerated; v1 enum values stay as published (ADR 0179).
- Adding a value to a converted domain before 6.1 costs two migrations. After 6.1 it is one call to `private.add_lookup_value`.
