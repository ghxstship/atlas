# ADR 0014: Wave 1 Contract Freeze

- Status: Accepted
- Date: 2026-10-09
- Decider: Orchestrator (Section 19.2, Wave 1 exit)

## Context

Section 19.2 ends Wave 1 by freezing the contract set. Every Wave 1 agent has merged to `main`: A01 canon, A02 platform data, A04 API contract, A05 design system foundations, A21 legal and the information architecture agent. On `main` at the time of this ADR, `pnpm verify` passes and `supabase test db` passes 529 tests in 10 files with every migration applied from empty.

## Decision

These artifacts are frozen. A change to any of them now needs a superseding ADR.

| Contract                 | Source of truth                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------ |
| Schema conventions       | ADR 0002, amended by ADR 0008                                                                          |
| API conventions          | ADR 0003, amended by ADR 0007                                                                          |
| Canon schema and rulings | `supabase/migrations/0100` to `0199`, `canon/rulings/owner-rulings.yaml`, ADR 0012                     |
| Playbook column map      | `canon/map/playbook-columns.yaml` (916 columns: 823 field, 93 computed)                                |
| Sitemaps                 | `apps/atlas/ia/sitemap.yaml`, `apps/gateway/ia/sitemap.yaml`, `apps/compass/ia/sitemap.yaml`, ADR 0006 |
| Permissions              | `packages/schemas/capabilities.yaml` (257 capabilities, 28 groups)                                     |
| Plans                    | `packages/schemas/plans.yaml`                                                                          |
| OpenAPI v1               | `packages/api/openapi/v1.json` (1,307 operations), generated from `packages/api` and `@xos/schemas`    |
| Tokens                   | `packages/tokens/xos.tokens.json` (169 tokens), equal to `design/tokens.json`, ADR 0009                |
| Component strings        | the `ui` namespace in `packages/i18n` (319 keys per locale), ADR 0010                                  |
| Component prop contracts | `design/xos-design-system/components/index.d.ts`                                                       |

Additive changes stay allowed without an ADR: new API operations within `/v1`, new capabilities, new i18n keys, new sitemap nodes that respect ADR 0006, and new tables in an agent's own migration range.

## Open owner decisions (do not block Wave 2)

1. Playbook to Bible differences that keep `canon:check` failing, held in `xpms.intake` and reported in `canon/reports/playbook-bible-diff.md`. The largest group is item prices: the Playbook prices about 890 items in each of the three grades that the Bible leaves unpriced. The rest are label casing, GL descriptions, cost centers, Landlord, three role codes and 32 enumeration labels.
2. Em dash substitution: 28 Bible values had em dashes, now stored with a spaced hyphen.
3. Canon values containing words the finish guard reserves: items whose names mark them as stand-ins awaiting real values (a real doctrine conflict) and non-alcoholic drink items whose names only resemble a reserved word (a false positive). See the `guard-reserved-word` findings in `canon/reports/doctrine-findings.md`.
4. Bible inconsistencies listed in `canon/reports/doctrine-findings.md`, including items and touchpoints naming "Show" or "Procurement" as a phase, and tab 27 labeling department 4000 as Build.
5. Whether Bible tab 27 roles are retired in favor of the Roles Library (D12).
6. Whether D13 covers item-level and counterparty GL accounts.
7. Canon relationships the files never state: unit dimensions, element tags, permits, metrics and GTINs, the discipline-to-team link, and price band confidence.
8. The CSMIA26 Production Template rows name a real activation (Section 3.14). They stay unpublished and readable only by `service_role`.
9. Plan prices for Core, Pro, Team and Enterprise, and the annual discount.
10. Legal owner inputs in `legal/OWNER_INPUTS.md`, which gate publishing `/legal`.
11. Native review of es-US navigation and component labels (Section 15).

## Wave 2 carry-overs

- The engagement contract's `engagement_resolved` reads `rc.standard_rate`; canon stores `standard_rate_minor`, so `agreed_rate` moves to minor units when A03 and A28 implement it.
- A03 extends `private.scope_org` and `private.is_assigned_to_scope` to projects and records (ADR 0008).
- The hand-written plan seed in `0201` duplicates the generated `0207`; the orchestrator removes it in its own correction range once Wave 2 starts.
- CI gains `canon:check` once the owner resolves decision 1, and the oasdiff gate once v1 has a released baseline.

## Amendment (2026-10-18): plan seed carry-over closed

The plan rows that `0201` seeds by hand stay in place. Migrations are immutable once applied, and staging has applied `0201`. Instead, every generated plan seed (`0207`, `0900`, `0902`) upserts the whole registry, and the `@xos/schemas` tests fail when the latest one differs from `plans.yaml`. After a reset, the database holds exactly the registry: 5 plans, 25 limits and 55 features, with no rows that only `0201` added.

The frozen-contract test (gate 20, `packages/api/test/corrections.test.ts`) guards against breaking changes in v1 on every push. oasdiff joins it at the v4.0.0 tag, when a released baseline exists. `canon:check` still waits on decision 1.

## Amendment (2026-10-19): the oasdiff gate replaces the waiting carry-over

The Wave 2 carry-over "CI gains ... the oasdiff gate once v1 has a released baseline" is closed. Gate 20 no longer waits for the tag:

- `infra/ci/oasdiff.sh` compares `packages/api/openapi/v1.json` at the current commit with the same file at the latest `vX.Y.Z` tag, using oasdiff v1.33.0 (Docker image `tufin/oasdiff`, pinned by digest), and fails on any breaking change at level ERR. External `$ref`s are refused and the container has no network.
- Before the first tag there is no released baseline. The script says so and passes, and the frozen-contract test (`packages/api/test/corrections.test.ts`) keeps guarding v1 on every push.
- From the v4.0.0 tag on, both run: the frozen-contract test digests the frozen operations, and oasdiff checks the whole document against the release.
- The CI job (`api-breaking-changes`) is in `infra/ci/README.md`. It runs on every push and pull request with full tag history.

A breaking change found by the gate follows ADR 0003: a new major version path, or a superseding ADR. A one-off exception is recorded in an oasdiff `--err-ignore` file next to that ADR, never by turning the job off.

The document changed incompatibly between Wave 1 and this amendment: gate 5 (ADR 0023, ADR 0032) retired operations that no handler can serve, and later operations added required request members. None of this was released. The v4.0.0 tag is the first baseline, so these changes never fail the gate.

## Amendment (2026-10-19): decision 1 resolved by owner decision 25

The owner approved decision 25 (RRR-101), which resolves open decision 1 and, with it, decisions 2, 3 and 8. A56
applied it in the canon import; the data lives in `canon/rulings/decision-25.yaml`, beside `owner-rulings.yaml`.

- **The Bible wins on structure** (codes, states, labels and hierarchy). Where the Bible, Item Catalog or GL chart
  states a value, canon keeps it: 115 category labels (25 differ only in casing, 90 in the "· Department" suffix),
  16 GL descriptions and 106 item prices both files state. The Playbook value stays in `xpms.intake` as Canceled,
  only so the Playbook round trip still reproduces the source.
- **Values the Bible lacks are imported, marked as from the Playbook**: 2,570 item prices (about 857 per grade) and
  five cost center values. Each is stored in canon and listed in the new table `xpms.playbook_sourced_value`.
- **Labels map to the closest existing value; nothing is added.** Landlord is not a counterparty type and resolves
  to Facilities Services; the 32 Standard Library labels that are not canon states, units or kinds follow the Bible
  when only casing differs (12) or map to the closest state or unit (18). The 18 Playbook field targets of finding
  A47-001 map their labels the same way. Every mapping is listed in the new table `xpms.label_mapping`.
- **Decision 2** (em dash substitution) is accepted. **Decision 3**: stand-in items stay as they are, flagged in
  `canon/reports/doctrine-findings.md`; the non-alcoholic drink names need nothing. **Decision 8**: the CSMIA26
  Production Template rows stay unpublished and readable only by `service_role`.
- **Not covered:** decisions 4 to 7 (Bible inconsistencies and unstated relationships, RRR-66) stay with the owner,
  listed in finding `legal/qa/findings/A56-001.md`. Five differences wait on them: the three Roles Library codes
  tab 27 lacks (decision 5) and the units Hour and Week, which canon cannot express without unit dimensions
  (decision 7).

`canon:check` now fails on any Playbook to Bible difference the decision does not explain and on any decision entry
that no longer matches a difference, and it passes. The two new tables are additive (new governance tables in the
canon schema), generated from `canon/import/src/schema/governance-tables.ts`. Staging applied `0101` and `0150`
before the regeneration, so migration `1230_canon_decision_25` brings an existing database to the same state. The
Wave 2 carry-over "CI gains `canon:check` once the owner resolves decision 1" is unblocked; the orchestrator owns the
workflow change.

## Amendment (2026-11-14): the Marketing layer extends three frozen contracts (decision D20)

The XOS Design System export gained a Marketing layer for public pages (`design/xos-design-system/HANDOFF.md`, section 10, decision D20; GitHub issue 105). Porting it changes three rows of the table above. Every change adds; nothing existing is renamed, removed or given a new value.

- **Tokens:** `packages/tokens/xos.tokens.json` now holds 172 tokens, still equal to `design/tokens.json`. The three new tokens are `space-80`, `space-96` and `space-128`. The type scale gains the Display group (`display-40`, `display-48`, `display-56` and `display-64`), which like every type style is a composite and is not counted as a token.
- **Component strings:** the `ui` namespace gains 29 keys under `ui.mk`, in en-US and es-US with the same keys and arguments. New i18n keys were already allowed without an ADR.
- **Component prop contracts:** `components/index.d.ts` gains the Marketing components, and `ButtonProps["size"]` gains `xl`, the 44 px call to action size. `packages/ui` ports 19 of the 20 Marketing components. `ConsentBanner` is a reference only: public pages use the cookie banner the shells already ship, with its consent log and its Global Privacy Control handling. The ported components that print a shared string or format a number also take optional `locale` and `messages` props, so a server component can render them without a provider.

The Marketing styles ship as a separate sheet, `@xos/ui/marketing.css`, and the components as a separate entry, `@xos/ui/marketing`, so the product shells do not carry either (ADR 0027).

## Amendment (2026-12-04, accepted): industry pack ownership of v1 lives in a sidecar map

Status of this amendment: Accepted by the owner on 2026-12-04. Drafted by work package G4 of the release 6.0 plan ([`docs/plans/release-6.0-ghost-ship.md`](../plans/release-6.0-ghost-ship.md), sections 3.5 and 8.2); it takes effect when the owner approves it with [ADR 0179](0179-api-v1-under-industry-packs.md).

Release 6.0 splits XOS into an industry-neutral core and industry packs ([ADR 0170](0170-industry-neutral-core-and-industry-packs.md)). The freeze above does not change: no frozen operation, schema, property or enum value changes, and gate 20 still hashes each whole operation object.

- **The sidecar.** Which industry pack owns each v1 operation is recorded in `packages/api/src/catalog/industry-packs.ts`, which maps every operationId to `core` or an industry pack code. It sits outside `frozen-v1.digest.json`, so tagging an operation with its industry pack never touches the digest. Tags and summaries of frozen operations are not edited to show an industry pack.
- **New operations.** The one new read operation that lists an org's industry packs goes in `catalog/additions.ts` and is tagged `core` in the sidecar.
- **Compatibility views.** Where 6.0 moves data (ADRs 0174 and 0176), v1 handlers read through views that emit the frozen shape, and contract snapshots prove identical bytes before and after.
- **Docs and SDKs** group operations by industry pack from the sidecar. The SDK diff for 6.0 shows metadata only.
