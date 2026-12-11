# Industry pack boundary

Data for the industry-neutral core (ADR 0170, release 6.0 plan `docs/plans/release-6.0-ghost-ship.md`).

## Local files: the register and the audit

`packages/schemas/ownership.yaml` (G1) and `packages/schemas/industry-pack-boundary/pl-enum-audit.yaml` (G36) name about 2,000 objects, the branch names and the commits of `pl-*` branches that are not pushed. By owner decision of 2026-12-11 they are local, generated files: both are in `.gitignore`, no commit of the repository carries them, and the published `@ghxstship/xos-schemas` archive leaves them out. They live in the clone that holds the `pl-*` branches. The audit also carries reviewed data (the class, action, reason and split of each item) that the scan reuses, so keep the local copy; a clone without it cannot rebuild it from the branches alone. Each generator needs the other file, so losing both stops both. Keep a copy of the two files outside the clone, and refresh it after each regeneration. If a clone loses them, copy them back from that copy, or from a local branch that still carries them (`r421-industry-packs` was not rewritten):

```
git show r421-industry-packs:packages/schemas/ownership.yaml > packages/schemas/ownership.yaml
git show r421-industry-packs:packages/schemas/industry-pack-boundary/pl-enum-audit.yaml > packages/schemas/industry-pack-boundary/pl-enum-audit.yaml
```

A copy restored from a branch is the one that branch recorded; run `generate:ownership` and `generate:pl-enum-audit` after it if the `pl-*` heads have moved since.

Before each release train, in that clone, refresh and validate them:

```
pnpm --filter @xos/schemas generate:ownership      # rewrite the register from the current pl-* heads (optional)
pnpm --filter @xos/schemas generate:pl-enum-audit  # after the register's basis moved
pnpm --filter @xos/schemas check:ownership
pnpm --filter @xos/schemas check:wire-codes
pnpm --filter @xos/schemas check:pl-enum-audit
```

Where the files are absent, as in CI and in a fresh clone, the tests that read them (`test/ownership/register.test.ts`, the file checks of `test/industry-pack-boundary/pl-enum-audit.test.ts` and the generated-list compare of `test/ownership/wire-codes.test.ts`) are skipped, so a pull request that adds a table, a route or an i18n file does not fail on a stale register; the three commands above stop with a message naming the missing file. The committed `wire-allowlist.yaml` keeps the generated lists; `check:wire-codes` keeps them in step locally.

## pl-enum-audit.yaml (G36)

Every `CREATE TYPE` line, every `alter type ... add value` line and every quoted event literal that the local `pl-*` branches add in `supabase/migrations`, read at the branch commits and the `origin_main` commit that `ownership.yaml` records under `basis`, so G1 and G36 read one basis. Each item is classed `core`, `events` or `mixed`. A mixed enum has a `split` (core values, events values and the fix). Each type also has an `action`:

- `keep_enum`: a machine state or neutral values. Rule 3 allows it.
- `rename_value` or `rename_type`: neutral meaning, but an event word in a value or the name.
- `convert_to_lookup`: industry kinds, roles or purposes. Rule 3 asks for a lookup seeded by a pack.

Result: 127 types on the 39 live branches (108 core, 13 events, 6 mixed) and 1 on the pl-49 attempt branch. The map's count of 128 includes that attempt line. The map's 17 literals came from a regex that was not recorded; the file states its own rule under `method` and lists 53 literal groups (125 sites).

G1 merges this file into `packages/schemas/ownership.yaml`. Mixed and rename items are retrofit work for their packages. The `basis` block records the commit of each branch that was read; it must equal the `basis` of `ownership.yaml` (the attempt branch, which `ownership.yaml` leaves out, is listed under `excluded_branches`). The scan is a local file (see above):

```
pnpm --filter @xos/schemas generate:pl-enum-audit   # rewrite from the basis ownership.yaml records
pnpm --filter @xos/schemas check:pl-enum-audit      # exit 1 when out of date or on another basis
```

`src/industry-pack-boundary/pl-enum-audit.ts` finds the facts (branch, migration, line, values, literal sites); the class, action, reason and split of each item are reviewed data carried over from this file. A new item stops the scan until it is classified here. After `generate:ownership --pinned` moves the ownership basis, run `generate:pl-enum-audit`.

This file is an audit, not a gate. `test/industry-pack-boundary/pl-enum-audit.test.ts` checks its shape, the scan rules and that its basis equals the basis of `ownership.yaml`.

## ownership.yaml (G1)

`packages/schemas/ownership.yaml` is the ownership register. It lists every table, type (enum or composite), function, route, sitemap node, i18n file, help article and v1 operation once, as `core`, `events` or `mixed`, with the split for each mixed object. It is generated:

```
pnpm --filter @xos/schemas generate:ownership   # write
pnpm --filter @xos/schemas check:ownership      # exit 1 when out of date
```

The scan reads the working tree (main) and every local `pl-*` branch with `git show`, diffed against `origin/main`; attempt branches are left out. The pl branches still move, so the register records the commit of each branch it read.

Rules run in order; the first that applies wins, and `basis` names it:

1. `seed:Mnn`: the mixed items of the measured map, in `ownership-seed.yaml`. `override`: a reviewed exception in the same file.
2. `g36:<action>`: the class G36 gave a type a pl branch adds.
3. `name` or `occasion`: an event term in the object's name, or an occasion use of "event". Terms come from `terms.yaml` (G5), the same registry the gates read; `src/ownership/terms.ts` only adds which terms are mixed (venue, crew) and their core meaning from `packages/i18n/terms`.
4. The facts inside the object: `values`, `composite`, `columns`, `checks`, `seed-rows`, `body`, `params`, `module:<code>`, `parent:<node>`, `audience`, `node:<node>`, `path`, `event-catalog`, `strings`, `nodes`, `tag`, `twin:<en-US file>`.

The register is an inventory, not a gate; `test/ownership` checks that the generator registers each catalog object once and, where the local register is present, that it covers every object in the working tree.

## Generated lists of wire-allowlist.yaml (G1)

`domain_event_codes`, `refusal_rule_codes`, `technical_event_keys`, `v1_operation_ids` and `v1_schema_names` are generated:

```
pnpm --filter @xos/schemas generate:wire-codes   # write
pnpm --filter @xos/schemas check:wire-codes      # exit 1 when out of date
```

Domain event codes come from the `private.domain_event_types` seeds and refusal codes from the `private.refuse` calls of the released migrations. Each code takes the class of its subject table or raising function in `ownership.yaml`: events stays events, core stays core, and a mixed object gives events only to a code that carries a term. A refusal code raised by more than one function is events only when every one of them gives events. Technical event keys are the catalog keys that a rule in `src/ownership/wire-codes.ts` matches; every other "event" string (in es-US also "evento") is an occasion use, left for a term token. The v1 lists hold every operationId and schema name of `packages/api/openapi/v1.json` that carries a term, the occasion or a bare pack. The generated SDKs and the API contract mirror them, so gate B1 accepts them, the resource of each operationId and its SDK class, instead of counting them. Run `generate:ownership` first when the register changed.

## What gates B1 and B9 do not check

Known gaps, left to review until the 6.0 foundation hardens the gates (plan work package G56):

- B1 does not read regular expression literals, letters that only look like Latin ones, or files of a type it does not scan (CSS, SVG, XML, plist, TOML and the like). It skips any path with a segment named `dist` or `coverage`, and an app outside the four it lists is out of scope until it is added to `CORE_ROOTS`.
- A B1 review in `baseline.json` is typed on the branch that raises a count or removes a rule (a term dropped from `terms.yaml` or from the baseline counts as a removal and needs the same reviewed regeneration as a raise). It is a record for the person who reviews the pull request, not a control; the gate prints each accepted raise as a notice.
- `baseline.json` stores `total`, but the gate derives it from the rules and never fails on it. Two branches that each run `--update` on different rules and lower the total by the same amount on the same day merge cleanly and leave the stored total stale; the gate prints a warning with the sum, and the next `--update` writes it.
- The ratchet has a concurrent-merge race. Each pull request is compared with the baseline on its own base, not with the merge result: if one branch lowers a rule with `--update` while another adds a finding of that rule, both pass and their merge on `main` counts more than the lowered baseline, so B1 fails on `main`. The repair is a follow-up change on `main`: remove the added finding (preferred), or, if it must stay, a reviewed regeneration (`--init --reason "..."` with a reviewer listed on `main`). Rebasing a ratchet change on the latest `main` before it merges narrows the window; it does not close it.
- B9 anchors the released migration list twice: a hash of the v4.20.0 entries pinned in `infra/db/src/released-migrations.ts`, and in CI a compare with the list on `main` (`released-migrations check --base ci/base`: for a pull request the first parent of GitHub's merge commit, the main tip the merge was built on; for a push to main the commit before the push, and a before-commit that a force-push made unreachable fails the job on purpose). The CI fetch is `--depth=1` and is never run in a local clone, which it would make shallow; locally both gates take `--base origin/main`. Entries a later release appends are protected by the compare only.
- `check:ownership` needs the local `pl-*` branches and the local register, so it runs before each release train and not in CI; `check:wire-codes` and `check:pl-enum-audit` run with it. In CI the tests that read the register are skipped.
