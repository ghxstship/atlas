# ADR 0181: Release 6.0 Folds In 5.0: No 5.0 Tag, One Train, One CI Run

- Status: Accepted
- Date: 2026-12-04
- Decider: the owner, approved 2026-12-04. Drafted by work package G4 of the release 6.0 plan
- Plan: [`docs/plans/release-6.0-ghost-ship.md`](../plans/release-6.0-ghost-ship.md), sections 1, 2, 6, 7, 9 and 15, work packages G34 to G37, G43 to G45, G55 and G57, and decisions D1, D4, D7, D15 and D16
- Builds on: [ADR 0170](0170-industry-neutral-core-and-industry-packs.md), section 5; the ADR 0022 amendment of 2026-12-04 (numbering)
- Addresses: RRR-243; the 5.0 build stays under RRR-245
- Migrations: none of its own

## Context

The owner decided on 2026-11-09 that the 68 post-launch packages ship together as 5.0, and on 2026-11-27 that 5.0 ships whole, never partial. On 2026-12-04 the owner decided that 5.0 and the industry-neutral core ship together as 6.0, so that "5.0 and prior is already 6.0 compliant" (ADR 0170). As of that date, 11 packages are approved, none has shipped, 40 local `pl-*` branches exist for 39 package numbers, and the packages add 213 migrations in 905 blocks 01 and up (measured). Standing owner rules: one CI run per release train, no per-PR or docs-only CI, gate locally first; branches stay local; the staging observation window is skipped.

## Decision

### D1. There is no 5.0 tag

Release 6.0 contains every PL package that passes review and the core and industry pack split. Earlier decisions that name 5.0 (the decisions of 2026-11-09 that [ADR 0169](0169-session-gate-on-the-data-endpoint.md) and ADR 0033 record; the npm and PyPI publish approval for 4.9.0 to 5.x) read as 6.0 (decision D4). The SDKs publish 6.0.0 with the v1 surface unchanged (decision D7).

### D2. One train, one CI run

Every approved `pl-*` branch and every G package merge into a local `train-6.0` branch, cut from `main` after Wave 1 and rebased onto `main` after every 4.x release (G43). The train runs every gate B1 to B12 locally first, then CI once on the release pull request.

### D3. Release order

The order follows `infra/runbooks/production.md` (Deploy order) and `docs/release-checklist.md`:

1. Gates green locally; CI budget raised from a dry run if needed.
2. Every `pl-*` branch and `train-6.0` bundled to a local backup.
3. Push `train-6.0` and open the release pull request into `main`; CI runs once. It is not merged yet.
4. The restore drill (B13) on the release commit, from a production snapshot of the last 4.x release, including the last 4.x apps creating an org, an event type, a project and a row with a new lookup value on the migrated schema.
5. The owner approves the release.
6. Migrations and Edge Functions to staging; a surface crawl for every role and persona on an events org and on a core-only org; Compass in the iOS Simulator per audience.
7. Marketing lockstep issues filed.
8. Migrations to production (the owner types the database password), then Edge Functions.
9. Merge the release pull request into `main` with a merge commit; Vercel deploys the apps. Tag v6.0.0.
10. SDK publish; Compass store builds once enrollment clears.

Rollback for the apps is Vercel Instant Rollback to the last 4.x deployment, which works on the 6.0 schema because nothing is dropped until 6.1 (decision D16). The database rollback of last resort is the restore from the pre-release backup.

### D4. How PL packages fold in

- PL migrations keep their 905 block numbers and, never having been released, are made compliant in place.
- The conductor, paused on 2026-12-04, relaunches right after the owner approves the plan, ADR 0170 and D15, with the rules addendum of plan section 6.3 in every implementer, reviewer and repair prompt.
- Only steps that need the frozen foundation wait for the G56 freeze: rebases onto `train-6.0`, retrofits, registry calls, lookup rows, the industry pack message folder and the industry pack config folder. Until then packages use the interim forms of addendum rule 13.
- The 11 approved packages keep their approval and get one scoped retrofit each (RF-PLn, G34), reviewed only against the boundary. Packages built before the relaunch, or with interim forms before the freeze, get a retrofit once approved (G37). G57 switches PL code onto the 906 conversions.
- PL34, PL51, PL55 and PL7 are held until the spine work they use lands (decision D15); their migrations that use 906 objects go in 906 blocks 30 and 31.
- The PL16 edit to the released migration `0150_xpms_canon_seed.sql` is reverted and carried as a forward migration in PL16's 905 block, before the relaunch.

### D5. The foundation freezes before any rebase

The foundation (905 block 00) is frozen by the fixture industry pack proof (G56) after the owner approves ADRs 0171 to 0177. No `pl-*` branch rebases onto it before. A later foundation change is a forward migration in block 00, and every affected branch is re-checked (G55).

### D6. 6.1 is the contract release

Release 6.1 (`90601BBSS`) drops the old enum types, the `app.projects` event columns and their sync triggers, once 6.0 apps are the only deployed build and B2's compatibility-usage list holds only the flagged columns.

## Alternatives rejected

- **Ship 5.0 first, then make it compliant in 6.0.** 5.0 would release event enums, columns and strings that 6.0 must convert again under the released-migration rule, after customers hold data in them (ADR 0170).
- **Ship the foundation dark on `main` as a 4.x release.** It makes the registry released and immutable before the fixture industry pack proves the design (decision D1).
- **Re-review every approved package.** The boundary is the only new rule; a scoped retrofit checks it without reopening reviews.
- **One CI run per package.** It contradicts the owner's standing rule and spends the CI budget the train needs (pgTAP alone already needs 75 minutes).

## Consequences

- The ghost ship work adds about 76 conductor units and the retrofits about 37 to 42 (estimate), on top of finishing the 5.0 packages. The first re-estimate is due when G1 completes.
- The marketing lockstep, the neutral Compass store listing, the Terms and help change with the 6.0 tag (plan section 10). Legal copy stays AI-drafted; no attorney has reviewed it.
- G45 updates the ADR index, `docs/BUILD_REPORT.md` and `docs/release-checklist.md` with the industry pack gates.
