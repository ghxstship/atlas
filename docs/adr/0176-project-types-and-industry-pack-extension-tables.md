# ADR 0176: Project Types, and Industry Pack Extension Tables in Place of Event Columns on Core Tables

- Status: Proposed
- Date: 2026-12-04
- Decider: the owner, on approval. Drafted by work package G4 of the release 6.0 plan; not yet approved
- Plan: [`docs/plans/release-6.0-ghost-ship.md`](../plans/release-6.0-ghost-ship.md), sections 3.3 (Project typing, Places, Custom fields), 3.5, 8.1 and 9 step 5, work packages G13, G20, G23 and G57, and decision D16
- Builds on: [ADR 0170](0170-industry-neutral-core-and-industry-packs.md), sections 1 and 5; [ADR 0153](0153-event-types-setup-completeness-and-project-copy.md) (event types)
- Addresses: RRR-243
- Migrations: `905000009` to `905000020` (G13, shared with ADR 0175), 906 block 02 (G20, the project spine) and 906 block 05 (G23, the mixed splits, among them places)
- Gates the G56 freeze: yes (one of ADRs 0171 to 0177)

## Context

The core project row carries event concepts: `app.projects.event_type_id`, `event_scale` and `event_audience`. `app.event_types` is org-scoped and written by users (`6260_event_types.sql`). Place specs carry rigging, dock and house power. Every new column of that kind would make the core table one industry's table.

v1 serves `Project.event_type_id`, `event_scale` and `event_audience`, and the frozen digest forbids changing them (ADR 0014). The apps of the last 4.x release keep writing projects and event types during the deploy window and after an Instant Rollback.

## Decision

### D1. Project types

`app.project_types(id, org_id, industry_pack_code, ...)` is the neutral type of a project. `app.projects.project_type_id` is added and backfilled. Each events project type is backed one to one by an `app.event_types` row, so every existing event type becomes a project type of `events`.

### D2. Two sync triggers for the deploy window

- `private.sync_project_type()`, BEFORE INSERT OR UPDATE on `app.projects`, keeps `event_type_id` and `project_type_id` in step both ways. When `phase_set_id` is null it sets the phase set of the org's primary industry pack, or the core phase set when there is none (ADR 0175).
- `private.sync_event_type()`, AFTER INSERT OR UPDATE on `app.event_types`, creates or updates the backing `app.project_types` row in the same transaction.

So an event type and a project created by the last 4.x apps after the 905 migrations, or after an Instant Rollback, get their project type and phase set. Release 6.1 removes both triggers with the old columns.

### D3. Industry pack extension tables

Event attributes of a core table move to a one-to-one table owned by the industry pack:

- `app.event_project_profiles(project_id, event_scale, event_audience)`, owned by `events` (G20). The two `app.projects` columns stay until 6.1, synced both ways with the profile table and flagged `contract_in: 6.1`.
- `app.place_event_specs`: rigging, dock and house power, owned by `events` (G23). Place tables and their wire names (`venues`, `venue_id`) stay; core wording becomes Site (ADR 0178).

The other mixed splits of map section 1 (engagements, fulfilment, daily documents, operations safety, groups, pools, local contacts, debrief areas, capability documents) follow the same rule in G23: an industry pack extension table, a lookup domain (ADR 0174) or a kind-scoped attribute (ADR 0177), never a new core column.

### D4. v1 reads through compatibility views

The v1 handlers for projects read through a compatibility view: `event_type_id` from `project_type_id`, and `event_scale` and `event_audience` joined from `app.event_project_profiles` (ADR 0179). Contract snapshots (gate B12) prove the same bytes before and after. The projects list is benchmarked in G20, because the view adds a join.

### D5. Custom fields

Custom fields gain `project_type_id` and `record_kind` scoping columns and reference types (vendor, place, asset), so an industry pack scopes fields to its own types without a core column.

### D6. The rule for new work

From the approval of ADR 0170, no migration adds an event column to a core table such as `app.projects` or `app.records` (AGENTS.md rule 4).

## Alternatives rejected

- **Rename `app.event_types` to project types.** It renames a v1 wire name and breaks the apps of the last 4.x release in the deploy window.
- **Keep the event columns on `app.projects` as nullable core columns.** Core would carry event concepts for good, and every industry pack would add its own columns.
- **A jsonb bag on `app.projects` for industry pack attributes.** It cannot be typed, indexed or policed per industry pack the way a table can; kind-scoped attributes (ADR 0177) are reserved for records, where kinds already exist.
- **Drop the event columns in 6.0.** It breaks the expand and contract rule (decision D16).

## Consequences

- The restore drill (B13) creates an org, an event type and a project through the last 4.x apps after the migrations, and checks each gets its industry pack, project type and phase set.
- PL code that reads the project event columns is switched to the profile table by G57; PL34 waits for G13, G19, G20 and G21 (hold list).
- The 6.1 contract step drops `event_type_id`, `event_scale`, `event_audience` and the triggers once no deployed build reads them, after B2's compatibility-usage list holds only the flagged columns.
