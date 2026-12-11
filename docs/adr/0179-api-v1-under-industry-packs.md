# ADR 0179: API v1 Under Industry Packs: Compatibility Views, an Ownership Sidecar and No v2 in 6.0

- Status: Accepted
- Date: 2026-12-04
- Decider: the owner, approved 2026-12-04. Drafted by work package G4 of the release 6.0 plan
- Plan: [`docs/plans/release-6.0-ghost-ship.md`](../plans/release-6.0-ghost-ship.md), sections 3.5, 4.2 (gates B8 and B12) and 8.2, work packages G11, G20, G24, G26, G33 and G49, and decision D7
- Builds on: [ADR 0170](0170-industry-neutral-core-and-industry-packs.md), section 3; [ADR 0014](0014-wave-1-contract-freeze.md); [ADR 0023](0023-v1-contract-corrections.md)
- Addresses: RRR-243
- Migrations: none of its own. The views it relies on come from ADRs 0174 and 0176

## Context

v1 has 1,882 operations; 1,307 are frozen by ADR 0014 and hashed in `packages/api/src/catalog/frozen-v1.digest.json` (measured). The digest hashes each whole operation object, so even a tag or summary edit on a frozen operation fails gate 20. 193 operations and 175 schemas are event-shaped (measured). The 6.0 database moves event columns and enum values (ADRs 0174 and 0176), and an org without the events industry pack must not reach event operations.

## Decision

### D1. v1 stays byte-identical

No v1 path, operationId, schema, property or enum value changes. The plan expects zero entries in `catalog/corrections.ts`. Gate B8 (gate 20) is unchanged and blocking.

### D2. Compatibility views where the database moves

Where 6.0 moves data, the v1 handlers read through views that emit the old shape: `Project.event_type_id` from `project_type_id`, and `event_scale` and `event_audience` from `app.event_project_profiles`. `api_public` signatures are kept. Converted enum columns are emitted with their v1 values.

### D3. Contract snapshots

Every v1 operation touched by a 906 migration (G19 to G24) has a fixture snapshot. The "before" bytes are captured on the last 4.x release and the "after" bytes on `train-6.0`; they must match (gate B12).

### D4. Ownership lives in a sidecar

`packages/api/src/catalog/industry-packs.ts` maps every operationId to `core` or an industry pack code, outside the digest. 193 operations carry event words (measured), but ownership follows the G1 register (`packages/schemas/ownership.yaml`): of the 1,882 operations on main it classes 1,555 core, 182 events and 145 mixed. The 182 belong to `events`. Each of the 145 mixed operations gets one owner in G26: `core`, unless the register's split shows it serves only the events part of its resource, then `events`. The one new read operation of ADR 0173 (D3) is tagged `core`. The API docs and SDK reference group operations by industry pack from this file.

### D5. Calls with the industry pack off use the error each operation already documents

A v1 call to an industry pack operation by an org without that industry pack gets a response its operation already documents. No new error code, status or response component is added, so the frozen digest does not change.

There is no module-disabled error in v1 today. It was checked while drafting this record and again in review: no such code in `packages/api/src` or the migrations. `app.org_module_states` only hides a module from navigation, search and the command menu; its data stays reachable (`supabase/migrations/0850_settings_persistence.sql:993`). The plan and ADR 0170 assumed one existed; this section replaces that assumption.

What v1 does today when a row is hidden or a rule refuses:

- A row the caller may not see is always 404, never 403 (`packages/api/src/problem.ts:99-104`). A Postgres `42501` (insufficient privilege, including RLS) and PostgREST `PGRST116` (no row) both map to that 404 (`problem.ts:198-200`). Handlers that read one row turn a missing row into the same 404, for example `packages/api/src/handlers/projects.ts:176`.
- A database refusal is SQLSTATE `XR001`, raised by `private.refuse(rule, message)` with the rule as the hint (`supabase/migrations/0200_platform_machinery.sql:77-85`). It maps to 422 `/problems/refused` with `refusal: "REFUSE"`, `reason` and `rule` (`problem.ts:131-141`, `problem.ts:192-196`). `rule` is a free string in the frozen `RefusalProblem` schema (`packages/schemas/src/common/envelope.ts:41-44`), so a new value changes no schema.
- v1 has no 403 response. The shared problem responses are 400, 401, 404, 409, 412, 422, 428 and 429 (`packages/api/src/conventions/components.ts:184-193`), and the 404 text says a hidden resource is never 403 (`components.ts:239-240`).

What the digest allows. Each operation object, with its `responses`, and each component are hashed (`packages/api/src/catalog/baseline.ts:25-26` and `35-53`). So a call with the industry pack off may only use a status its operation already lists. The lists come from `packages/api/src/build/routes.ts`:

| v1 operation kind                             | Documented problems                                                            | Response, industry pack off                                            |
| --------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| list (GET collection)                         | 400, 401, 429 (`routes.ts:168`)                                                | 200 with an empty page: RLS on the industry pack table hides every row |
| get                                           | 400, 401, 404, 429 (`routes.ts:188`)                                           | 404 not-found: the row is hidden                                       |
| update                                        | 400, 401, 404, 412, 422, 428, 429 (`routes.ts:241`)                            | 404 not-found: the row is hidden                                       |
| delete                                        | 401, 404, 422, 429 (`routes.ts:258`)                                           | 404 not-found: the row is hidden                                       |
| create                                        | 400, 401, 409, 422, 429 (`routes.ts:214`)                                      | 422 refusal, rule `industry_pack_not_installed`                        |
| action, collection or item scope (any method) | 400, 401, (404 for item scope), (409 for POST), 422, 429 (`routes.ts:304-306`) | 422 refusal, rule `industry_pack_not_installed`                        |

So reads behave exactly as a row the caller may not see does today, and writes and RPC actions are refused the way any rule refuses today. `private.require_industry_pack` raises `private.refuse('industry_pack_not_installed', ...)`. Industry pack RPCs call it first. Industry pack tables call it in a BEFORE INSERT trigger, because a create blocked only by an RLS `with check` raises `42501`, which maps to 404, a status create does not document; a BEFORE trigger runs before the `with check` and turns it into the documented 422. The rule code is neutral and owned by core with the function that raises it. The runtime checks only success statuses against the contract (`packages/api/src/runtime/mount.ts:387-389`), so the B7 and B12 tests, not the runtime, prove each response with the industry pack off is one its operation documents.

**Owner decision (2026-12-04): option (a).** The owner accepted this 404/422 behaviour. The alternative, a new industry-pack-not-installed code or a 403, was rejected because it adds a response component or changes the response list of frozen operations, so it fails gate 20 and would need corrections under ADR 0023. G24 builds the guard and B7 tests it; G26 records the rule code and the per-kind table in the API docs.

### D6. Domain event codes and refusal rule codes are wire values

The domain event codes of released objects (webhook payloads and `app.domain_event_catalog`) and the refusal rule codes of released functions (the `rule` field of 422 bodies) keep their values. Each is listed in the wire allowlist with the industry pack of the table or function it belongs to (G26). The API docs list each code under its industry pack.

### D7. Tools that list operations read the sidecar

`packages/mcp` and `packages/cli` list API operations; they read `catalog/industry-packs.ts` and omit industry pack operations for an org without the industry pack (G49).

### D8. No v2 and no neutral aliases in 6.0

A v2 with neutral names is a later release with its own record. A neutral alias may only be added to a non-frozen operation through `catalog/additions.ts`, and none is planned for 6.0.

### D9. SDKs

The SDKs are regenerated with the v1 surface unchanged; the diff may show metadata only (G33). npm and PyPI publish 6.0.0 to match the release (decision D7).

## Alternatives rejected

- **Retag frozen operations by industry pack.** A tag is part of the hashed operation object, so it fails gate 20 and both SDKs.
- **A v2 in 6.0.** It doubles the contract surface in the same release as the split (ADR 0170).
- **A new "industry pack not installed" error or a 403.** v1 has no module-disabled error and no 403 response; adding either changes a hashed component or the response list of frozen operations, so it fails gate 20. Clients already handle the 404 and the 422 refusal of D5.
- **Serve converted columns by changing v1 enum values to lookup codes.** Published enum values are part of the frozen schemas.

## Consequences

- The compatibility views add a join on the projects list; G20 benchmarks it.
- The sidecar becomes the place a later industry pack registers its operations without touching the digest.
- When a v2 is planned, the sidecar and the wire allowlist are its inputs.
