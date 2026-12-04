# Industry pack boundary

Data for the industry-neutral core (ADR 0170, release 6.0 plan `docs/plans/release-6.0-ghost-ship.md`).

## pl-enum-audit.yaml (G36)

Every `CREATE TYPE` line, every `alter type ... add value` line and every quoted event literal that the local `pl-*` branches add in `supabase/migrations`, read on 2026-12-04 against origin/main. Each item is classed `core`, `events` or `mixed`. A mixed enum has a `split` (core values, events values and the fix). Each type also has an `action`:

- `keep_enum`: a machine state or neutral values. Rule 3 allows it.
- `rename_value` or `rename_type`: neutral meaning, but an event word in a value or the name.
- `convert_to_lookup`: industry kinds, roles or purposes. Rule 3 asks for a lookup seeded by a pack.

Result: 127 types on the 39 live branches (108 core, 13 events, 6 mixed) and 1 on the pl-49 attempt branch. The map's count of 128 includes that attempt line. The map's 17 literals came from a regex that was not recorded; the file states its own rule under `method` and lists 52 literal groups (122 sites).

G1 merges this file into `packages/schemas/ownership.yaml`. Mixed and rename items are retrofit work for their packages. The `basis` block records the commit of each branch that was read. The branches still move, so G1 should re-run the scan on the commits it reads.

This file is an audit, not a gate. `test/industry-pack-boundary/pl-enum-audit.test.ts` checks only its shape.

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

The register is an inventory, not a gate; `test/ownership` checks that the generator registers each catalog object once and that the committed register covers every object in the working tree.

## Generated lists of wire-allowlist.yaml (G1)

`domain_event_codes`, `refusal_rule_codes`, `technical_event_keys`, `v1_operation_ids` and `v1_schema_names` are generated:

```
pnpm --filter @xos/schemas generate:wire-codes   # write
pnpm --filter @xos/schemas check:wire-codes      # exit 1 when out of date
```

Domain event codes come from the `private.domain_event_types` seeds and refusal codes from the `private.refuse` calls of the released migrations. Each code takes the class of its subject table or raising function in `ownership.yaml`: events stays events, core stays core, and a mixed object gives events only to a code that carries a term. A refusal code raised by more than one function is events only when every one of them gives events. Technical event keys are the catalog keys that a rule in `src/ownership/wire-codes.ts` matches; every other "event" string (in es-US also "evento") is an occasion use, left for a term token. The v1 lists hold every operationId and schema name of `packages/api/openapi/v1.json` that carries a term, the occasion or a bare pack. The generated SDKs and the API contract mirror them, so gate B1 accepts them, the resource of each operationId and its SDK class, instead of counting them. Run `generate:ownership` first when the register changed.
