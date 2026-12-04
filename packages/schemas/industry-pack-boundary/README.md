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
