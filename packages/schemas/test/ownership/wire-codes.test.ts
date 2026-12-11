import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadWireAllowlist } from "../../src/industry-pack-boundary/index.ts";
import type { OwnerClass } from "../../src/ownership/classify.ts";
import {
  ALLOWLIST_PATH,
  catalogFiles,
  generatedAllowlist,
} from "../../src/ownership/wire-codes-cli.ts";
import {
  catalogStrings,
  classifyEventStrings,
  cleanMeaning,
  EM_DASH,
  domainEventCodes,
  domainEventSeeds,
  ownerOf,
  refusalCalls,
  refusalRuleCodes,
  renderGeneratedLists,
  replaceGeneratedLists,
  TECHNICAL_EVENT_RULES,
  v1WireNames,
  withCoreReading,
} from "../../src/ownership/wire-codes.ts";
import { loadTermRegistry } from "../../src/industry-pack-boundary/index.ts";

/** G1 wire codes: the generated lists of wire-allowlist.yaml. */

const SQL = `
-- private.refuse('commented_out', 'Never read.')
insert into private.domain_event_types (code, subject, description) values
  ('advance_packet.sent', 'advance_packets', 'An advance packet was sent to its recipients.'),
  ('venue.created', 'venues', 'A venue was created.'),
  ('venue_note.created', 'venues', 'Noted.'),
  ('task.closed', 'tasks', 'A task was closed by its owner.')
on conflict (code) do nothing;
insert into private.domain_event_types (code, subject, description) values
  ('task.closed', 'tasks', 'A later description is ignored.');
create or replace function app.send_packet(p_id uuid) returns void language plpgsql as $$
begin
  perform private.refuse('advance_packet_sent', 'This packet was already sent.');
  perform private.refuse('task_closed', format('%s is closed.', p_id));
end $$;
create or replace function app.save_venue() returns void language plpgsql as $fn$
begin
  perform private.refuse('venue_name_taken', 'A venue with this name already exists.');
  perform private.refuse('name_required', 'Name the place.');
  perform private.refuse(v_dynamic, 'Not a literal code.');
end $fn$;
create or replace function app.close_task() returns void language sql as $$
  select private.refuse('task_closed', 'The task is closed.')
$$;
comment on function app.close_task() is 'Calls private.refuse(''comment_code'', ''prose'').';
do $$ begin perform private.refuse('outside_function', 'A refusal outside any function.'); end $$;
`;

const CLASSES: Record<string, OwnerClass> = {
  "table app.advance_packets": "events",
  "table app.venues": "mixed",
  "table app.tasks": "core",
  "function app.send_packet": "events",
  "function app.save_venue": "mixed",
  "function app.close_task": "core",
};
const classOf = (kind: "table" | "function", id: string) => CLASSES[`${kind} ${id}`];
const files = [{ path: "supabase/migrations/0100_x.sql", text: SQL }];

describe("wire codes", () => {
  it("reads domain event seeds and refusal calls from migrations", () => {
    expect(domainEventSeeds(SQL).map((s) => s.code)).toEqual([
      "advance_packet.sent",
      "venue.created",
      "venue_note.created",
      "task.closed",
      "task.closed",
    ]);
    const calls = refusalCalls(SQL);
    expect(calls.map((c) => [c.code, c.fn])).toEqual([
      ["advance_packet_sent", "app.send_packet"],
      ["task_closed", "app.send_packet"],
      ["venue_name_taken", "app.save_venue"],
      ["name_required", "app.save_venue"],
      ["task_closed", "app.close_task"],
      ["outside_function", null],
    ]);
    expect(calls[1]?.message).toBe("%s is closed.");
  });

  it("owns each code by the industry pack of its table or function", () => {
    expect(ownerOf("events", "anything")).toBe("events");
    expect(ownerOf("mixed", "venue.created")).toBe("events");
    expect(ownerOf("mixed", "name_required")).toBe("core");
    expect(ownerOf(undefined, "rider.created")).toBe("core");
    expect(domainEventCodes(files, classOf)).toEqual([
      {
        code: "advance_packet.sent",
        owner: "events",
        meaning: "An advance packet was sent to its recipients.",
      },
      { code: "task.closed", owner: "core", meaning: "A task was closed by its owner." },
      { code: "venue.created", owner: "events", meaning: "A venue was created." },
      { code: "venue_note.created", owner: "events", meaning: "Noted. (rows of venues)" },
    ]);
    expect(refusalRuleCodes(files, classOf)).toEqual([
      { code: "advance_packet_sent", owner: "events", meaning: "This packet was already sent." },
      { code: "name_required", owner: "core", meaning: "Name the place." },
      {
        code: "outside_function",
        owner: "core",
        meaning: "A refusal outside any function.",
      },
      // Raised by an events and a core function: core still raises it. The plain message wins.
      { code: "task_closed", owner: "core", meaning: "The task is closed." },
      {
        code: "venue_name_taken",
        owner: "events",
        meaning: "A venue with this name already exists.",
      },
    ]);
  });

  it("keeps meanings on one line, without em dashes", () => {
    expect(cleanMeaning(`A  line\n  break ${EM_DASH} and more`)).toBe("A line break, and more");
    expect(cleanMeaning("x".repeat(500))).toHaveLength(400);
  });

  it("splits catalog strings with the word event into technical and occasion keys", () => {
    expect(catalogStrings({ a: { b: ["x", { c: "y" }] } })).toEqual([
      { key: "a.b[0]", text: "x" },
      { key: "a.b[1].c", text: "y" },
    ]);
    const split = classifyEventStrings([
      {
        path: "packages/i18n/messages/en-US/settings.json",
        json: {
          automations: { intro: "When an event happens, the actions run." },
          choices: { tz: "The event's time zone" },
          plain: "No match here.",
        },
      },
    ]);
    expect(split.technical.map((k) => k.key)).toEqual(["automations.intro"]);
    expect(split.occasion).toEqual([
      { file: "packages/i18n/messages/en-US/settings.json", key: "choices.tz" },
    ]);
  });

  it("replaces only the generated lists", () => {
    const text =
      "version: 1\n\ndomain_event_codes: []\n\nrefusal_rule_codes: []\n\ntechnical_event_keys: []\n\naurora_request_pack_strings: []\n";
    const rendered = renderGeneratedLists({
      domainEventCodes: [{ code: "a.b", owner: "core", meaning: "Something: with a colon." }],
      refusalRuleCodes: [],
      technicalEventKeys: [],
      v1OperationIds: [{ name: "cues.list", meaning: "The v1 operation GET /cues." }],
      v1SchemaNames: [],
    });
    expect(replaceGeneratedLists(text, rendered)).toBe(
      'version: 1\n\ndomain_event_codes:\n  - code: a.b\n    owner: core\n    meaning: "Something: with a colon."\n\nrefusal_rule_codes: []\n\ntechnical_event_keys: []\n\nv1_operation_ids:\n  - name: cues.list\n    meaning: The v1 operation GET /cues.\n\nv1_schema_names: []\n\naurora_request_pack_strings: []\n',
    );
    expect(() => replaceGeneratedLists("version: 1\n", rendered)).toThrow();
  });
});

describe("v1 wire names", () => {
  const spec = {
    paths: {
      "/runs-of-show": { get: { operationId: "runsOfShow.list" }, parameters: [] },
      "/projects": {
        get: { operationId: "projects.list" },
        post: { operationId: "projects.create" },
      },
      "/event-types": { get: { operationId: "eventTypes.list" } },
      "/share-links": { post: { operationId: "packLinks.create" } },
    },
    components: { schemas: { RunOfShow: {}, Project: {}, StagePlot: {}, ProjectPage: {} } },
  };
  const core = (key: string) => ({ runSheet: "run sheet", occasion: "project" })[key];
  const lists = v1WireNames(spec, loadTermRegistry(), core);

  it("lists the operationIds and schema names that carry a boundary word, and only those", () => {
    expect(lists.operationIds.map((n) => n.name)).toEqual([
      "eventTypes.list",
      "packLinks.create",
      "runsOfShow.list",
    ]);
    expect(lists.schemaNames.map((n) => n.name)).toEqual(["RunOfShow", "StagePlot"]);
  });

  it("gives each name a meaning that says how core reads its words", () => {
    const meaning = (name: string) =>
      [...lists.operationIds, ...lists.schemaNames].find((n) => n.name === name)?.meaning;
    expect(meaning("runsOfShow.list")).toBe(
      "The v1 operation GET /runs-of-show, kept as written on the wire. Core reads runs of show as run sheet.",
    );
    expect(meaning("eventTypes.list")).toMatch(/Core reads event as project\.$/);
    expect(meaning("packLinks.create")).toMatch(
      /pack as the stakeholder pack or Aurora AI request/,
    );
    expect(meaning("StagePlot")).toMatch(/stage plot as a word of the events industry pack/);
  });
});

describe("neutral meanings of generated codes", () => {
  const sql = (body: string) => [{ path: "supabase/migrations/0001_x.sql", text: body }];
  const none: Parameters<typeof refusalRuleCodes>[1] = () => undefined;

  it("reads a templated refusal message with its function and a (value) for each format specifier", () => {
    const files = sql(
      "create function app.pay() returns void language plpgsql as $$ begin\n" +
        "  perform private.refuse('XOS-ENG-1', format('%s engagements %s a pay basis.', a, b));\n" +
        "end $$;",
    );
    expect(refusalRuleCodes(files, none)).toEqual([
      {
        code: "XOS-ENG-1",
        owner: "core",
        meaning: 'Raised by app.pay; the message reads "(value) engagements (value) a pay basis."',
      },
    ]);
  });

  it("says how core reads the events words in a core-owned meaning, and leaves events-owned ones", () => {
    // The fixture's events-owned codes, and the same codes as if core owned them.
    const events = domainEventCodes(files, classOf).filter((c) => c.owner === "events");
    const asCore = events.map((c) => ({ ...c, owner: "core" as const }));
    const task = { code: "task.closed", owner: "core" as const, meaning: "A task was closed." };
    const registry = loadTermRegistry();
    const read = withCoreReading([...events, ...asCore, task], registry, () => undefined);
    expect(read.slice(0, events.length)).toEqual(events);
    read.slice(events.length, -1).forEach((c, i) => {
      expect(c.meaning.startsWith(`${asCore[i]?.meaning} Core reads `), c.code).toBe(true);
    });
    expect(read.at(-1)).toEqual(task);
  });
});

/**
 * The generated lists take each code's class from packages/schemas/ownership.yaml, a local, gitignored file
 * (owner decision 2026-12-11). Without it, as in CI, the compare is skipped; `check:wire-codes` runs before each
 * train with the register.
 */
const registerPresent = existsSync(new URL("../../ownership.yaml", import.meta.url));

describe("wire-allowlist.yaml", () => {
  it.skipIf(!registerPresent)(
    "holds the lists the migrations and catalogs generate (run generate:wire-codes)",
    async () => {
      const path = fileURLToPath(new URL(`../../../../${ALLOWLIST_PATH}`, import.meta.url));
      const current = readFileSync(path, "utf8");
      const { text, events } = await generatedAllowlist(current);
      expect(text === current, "wire-allowlist.yaml is out of date").toBe(true);
      // Every technical rule still matches a key, so no rule is dead.
      TECHNICAL_EVENT_RULES.forEach((rule, i) => {
        expect(events.ruleHits[i], `${rule.file} ${rule.key.source}`).toBeGreaterThan(0);
      });
      // Reads every migration and catalog: slow when the machine runs other suites beside it.
    },
    60_000,
  );

  it("loads, and lists each technical key with a string that carries the word event", () => {
    const allowlist = loadWireAllowlist();
    const strings = new Map(
      catalogFiles().flatMap((f) =>
        catalogStrings(f.json).map((s) => [`${f.path}#${s.key}`, s.text] as const),
      ),
    );
    for (const k of allowlist.technicalEventKeys) {
      expect(strings.get(`${k.file}#${k.key}`), `${k.file} ${k.key}`).toMatch(
        /\b(events?|eventos?)\b/i,
      );
    }
    expect(
      allowlist.domainEventCodes.every((c) => /^[a-z][a-z_]*\.[a-z][a-z_]*$/.test(c.code)),
    ).toBe(true);
  });
});
