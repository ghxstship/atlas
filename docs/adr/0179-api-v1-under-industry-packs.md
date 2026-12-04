# ADR 0179: API v1 Under Industry Packs: Compatibility Views, an Ownership Sidecar and No v2 in 6.0

- Status: Proposed
- Date: 2026-12-04
- Decider: the owner, on approval. Drafted by work package G4 of the release 6.0 plan; not yet approved
- Plan: [`docs/plans/release-6.0-ghost-ship.md`](../plans/release-6.0-ghost-ship.md), sections 3.5, 4.2 (gates B8 and B12) and 8.2, work packages G11, G20, G24, G26, G33 and G49, and decision D7
- Builds on: [ADR 0170](0170-industry-neutral-core-and-industry-packs.md), section 3; [ADR 0014](0014-wave-1-contract-freeze.md); [ADR 0023](0023-v1-contract-corrections.md)
- Addresses: RRR-243
- Migrations: none of its own. The views it relies on come from ADRs 0174 and 0176

## Context

v1 has 1,882 operations; 1,307 are frozen by ADR 0014 and hashed in `packages/api/src/catalog/frozen-v1.digest.json` (measured). The digest hashes each whole operation object, so even a tag or summary edit on a frozen operation fails gate 20. 193 operations and 175 schemas are event-shaped (measured). The 6.0 database moves event columns and enum values (ADRs 0174 and 0176), and an org without the events pack must not reach event operations.

## Decision

### D1. v1 stays byte-identical

No v1 path, operationId, schema, property or enum value changes. The plan expects zero entries in `catalog/corrections.ts`. Gate B8 (gate 20) is unchanged and blocking.

### D2. Compatibility views where the database moves

Where 6.0 moves data, the v1 handlers read through views that emit the old shape: `Project.event_type_id` from `project_type_id`, and `event_scale` and `event_audience` from `app.event_project_profiles`. `api_public` signatures are kept. Converted enum columns are emitted with their v1 values.

### D3. Contract snapshots

Every v1 operation touched by a 906 migration (G19 to G24) has a fixture snapshot. The "before" bytes are captured on the last 4.x release and the "after" bytes on `train-6.0`; they must match (gate B12).

### D4. Ownership lives in a sidecar

`packages/api/src/catalog/industry-packs.ts` maps every operationId to `core` or a pack code, outside the digest. The 193 event-shaped operations belong to `events`. The one new read operation of ADR 0173 (D3) is tagged `core`. The API docs and SDK reference group operations by pack from this file.

### D5. Pack-off calls use the existing error

A v1 call to a pack operation by an org without that pack returns the existing module-disabled error. No new error code is added.

**Open point for the approval round.** The plan and ADR 0170 assume a module-disabled error already exists. While drafting this record, G4 found none: no such code in `packages/api/src` or in the migrations, and `app.org_module_states` is described in `0850_settings_persistence.sql` as a switch that removes a module from navigation, search and the command menu while its data stays. If G26 confirms there is no such error, the owner chooses between two options: (a) refuse with the existing 422 refusal that a database `XR001` already becomes (`refused("REFUSE", ...)` in `packages/api/src/problem.ts`), raised by `private.require_industry_pack` with a new `rule` value such as `industry_pack_not_installed` (the `rule` field is a free string, so a new value changes no frozen schema); or (b) add a new error code, which this record would then have to allow. Option (a) is recommended, because it keeps the documented error set of every frozen operation unchanged.

### D6. Domain event codes and refusal rule codes are wire values

The domain event codes of released objects (webhook payloads and `app.domain_event_catalog`) and the refusal rule codes of released functions (the `rule` field of 422 bodies) keep their values. Each is listed in the wire allowlist with the pack of the table or function it belongs to (G26). The API docs list each code under its pack.

### D7. Tools that list operations read the sidecar

`packages/mcp` and `packages/cli` list API operations; they read `catalog/industry-packs.ts` and omit pack operations for an org without the pack (G49).

### D8. No v2 and no neutral aliases in 6.0

A v2 with neutral names is a later release with its own record. A neutral alias may only be added to a non-frozen operation through `catalog/additions.ts`, and none is planned for 6.0.

### D9. SDKs

The SDKs are regenerated with the v1 surface unchanged; the diff may show metadata only (G33). npm and PyPI publish 6.0.0 to match the release (decision D7).

## Alternatives rejected

- **Retag frozen operations by pack.** A tag is part of the hashed operation object, so it fails gate 20 and both SDKs.
- **A v2 in 6.0.** It doubles the contract surface in the same release as the split (ADR 0170).
- **A new "pack not installed" error.** Existing clients already handle module-disabled; a new code would change the documented error set of frozen operations.
- **Serve converted columns by changing v1 enum values to lookup codes.** Published enum values are part of the frozen schemas.

## Consequences

- The compatibility views add a join on the projects list; G20 benchmarks it.
- The sidecar becomes the place a later pack registers its operations without touching the digest.
- When a v2 is planned, the sidecar and the wire allowlist are its inputs.
