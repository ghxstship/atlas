import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import {
  isAuroraRequestPackString,
  isOccasionValue,
  loadTermRegistry,
  loadWireAllowlist,
  namingHits,
  operationIdForms,
  occasionTextHits,
  parseWireAllowlist,
  termHits,
  wireNames,
  wireValues,
} from "../../src/industry-pack-boundary/index.ts";

const registry = loadTermRegistry();
const allowlist = loadWireAllowlist();
const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const allowlistText = readFileSync(
  fileURLToPath(new URL("../../industry-pack-boundary/wire-allowlist.yaml", import.meta.url)),
  "utf8",
);

interface OpenApi {
  readonly paths: Record<string, Record<string, { tags?: string[]; operationId?: string }>>;
  readonly components: { readonly schemas: Record<string, unknown> };
}
const openapi = JSON.parse(
  readFileSync(`${repoRoot}packages/api/openapi/v1.json`, "utf8"),
) as OpenApi;

/** Every string enum value of v1, with the component schemas that publish it. */
function v1EnumValues(): Map<string, Set<string>> {
  const values = new Map<string, Set<string>>();
  const walk = (node: unknown, schema: string): void => {
    if (Array.isArray(node)) {
      for (const n of node) walk(n, schema);
      return;
    }
    if (node === null || typeof node !== "object") return;
    const record = node as Record<string, unknown>;
    if (Array.isArray(record["enum"])) {
      for (const v of record["enum"]) {
        if (typeof v !== "string") continue;
        const set = values.get(v) ?? new Set<string>();
        set.add(schema);
        values.set(v, set);
      }
    }
    for (const child of Object.values(record)) walk(child, schema);
  };
  for (const [name, schema] of Object.entries(openapi.components.schemas)) walk(schema, name);
  return values;
}

/** Every property name of v1 component schemas. */
function v1PropertyNames(): Set<string> {
  const names = new Set<string>();
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const n of node) walk(n);
      return;
    }
    if (node === null || typeof node !== "object") return;
    const record = node as Record<string, unknown>;
    const properties = record["properties"];
    if (properties && typeof properties === "object") {
      for (const key of Object.keys(properties)) names.add(key);
    }
    for (const child of Object.values(record)) walk(child);
  };
  walk(openapi.components.schemas);
  return names;
}

function flagged(name: string): boolean {
  return (
    termHits(registry, name, "identifier").length > 0 ||
    termHits(registry, name, "text").length > 0 ||
    occasionTextHits(registry, name).length > 0 ||
    isOccasionValue(registry, name)
  );
}

describe("wire allowlist", () => {
  it("lists the v1 frozen names of plan section 4.1", () => {
    const names = wireNames(allowlist);
    for (const name of [
      "venue_id",
      "home_venue_id",
      "/venues",
      "production_state",
      "ADV",
      "advancing",
      "show",
      "hospitality",
      "credentials",
    ]) {
      expect(names.has(name), name).toBe(true);
    }
    // Display-form v1 values and tags read like display text, so they are kept apart.
    const values = wireValues(allowlist);
    for (const value of ["Crew", "Guest List", "Load In", "Show", "Event"]) {
      expect(names.has(value), value).toBe(false);
      expect(values.has(value), value).toBe(true);
    }
    expect(values.has("advance_packet")).toBe(false);
    expect(names.has("advance_packet")).toBe(true);
    for (const prefix of ["advancing.", "show.", "hospitality.", "credentials."]) {
      expect(
        allowlist.permissionCodes.some((p) => p.name.startsWith(prefix)),
        prefix,
      ).toBe(true);
    }
  });

  it("names only words the registry flags", () => {
    for (const entry of [
      ...allowlist.properties,
      ...allowlist.paths,
      ...allowlist.phaseCodes,
      ...allowlist.apiTags,
      ...allowlist.permissionCodes,
      ...allowlist.v1EnumValues,
    ]) {
      expect(flagged(entry.name), entry.name).toBe(true);
    }
  });

  it("names properties, paths and tags that v1 publishes", () => {
    const properties = v1PropertyNames();
    for (const p of allowlist.properties) expect(properties.has(p.name), p.name).toBe(true);
    const paths = Object.keys(openapi.paths);
    for (const p of allowlist.paths) {
      expect(
        paths.some((path) => path === p.name || path.startsWith(`${p.name}/`)),
        p.name,
      ).toBe(true);
    }
    const tags = new Set(
      Object.values(openapi.paths).flatMap((ops) =>
        Object.values(ops).flatMap((op) => (typeof op === "object" ? (op.tags ?? []) : [])),
      ),
    );
    for (const t of allowlist.apiTags) expect(tags.has(t.name), t.name).toBe(true);
  });

  it("lists v1 operationIds and schema names that v1 publishes, with the SDK forms", () => {
    const operationIds = new Set(
      Object.values(openapi.paths).flatMap((ops) =>
        Object.values(ops).flatMap((op) =>
          typeof op === "object" && op.operationId ? [op.operationId] : [],
        ),
      ),
    );
    const schemas = new Set(Object.keys(openapi.components.schemas));
    expect(allowlist.v1OperationIds.length).toBeGreaterThan(100);
    expect(allowlist.v1SchemaNames.length).toBeGreaterThan(100);
    for (const o of allowlist.v1OperationIds) expect(operationIds.has(o.name), o.name).toBe(true);
    for (const n of allowlist.v1SchemaNames) expect(schemas.has(n.name), n.name).toBe(true);
    expect(operationIdForms("runsOfShow.list")).toEqual([
      "runsOfShow.list",
      "runsOfShow",
      "RunsOfShowResource",
    ]);
    const names = wireNames(allowlist);
    for (const name of ["runsOfShow.list", "runsOfShow", "RunsOfShowResource", "RunOfShow"]) {
      expect(names.has(name), name).toBe(true);
    }
    // Only the names v1 publishes: a property of the same words is not listed this way.
    expect(names.has("run_of_show_id")).toBe(false);
  });

  it("lists every v1 enum value that carries a term or the word event, with every schema", () => {
    const expected = new Map<string, string[]>();
    for (const [value, schemas] of v1EnumValues()) {
      if (flagged(value)) expected.set(value, [...schemas].sort());
    }
    const listed = new Map(allowlist.v1EnumValues.map((v) => [v.name, [...v.schemas]]));
    expect([...listed.keys()].sort()).toEqual([...expected.keys()].sort());
    for (const [value, schemas] of expected) expect(listed.get(value), value).toEqual(schemas);
  });

  it("lists every capability of each module code, and only those", () => {
    const capabilities = parse(
      readFileSync(`${repoRoot}packages/schemas/capabilities.yaml`, "utf8"),
    ) as { modules: { code: string; capabilities?: { code: string }[] }[] };
    const modules = new Map(capabilities.modules.map((m) => [m.code, m]));
    const expected: string[] = [];
    for (const m of allowlist.moduleCodes) {
      const module = modules.get(m.name);
      expect(module, m.name).toBeDefined();
      for (const c of module?.capabilities ?? []) expected.push(c.code);
    }
    expect(allowlist.permissionCodes.map((p) => p.name).sort()).toEqual(expected.sort());
  });

  it("holds the lists G1 generates, each code with an owner", () => {
    // test/ownership/wire-codes.test.ts checks them against the migrations and catalogs.
    expect(allowlist.domainEventCodes.length).toBeGreaterThan(300);
    expect(allowlist.refusalRuleCodes.length).toBeGreaterThan(2000);
    expect(allowlist.technicalEventKeys.length).toBeGreaterThan(0);
    const names = wireNames(allowlist);
    for (const code of [
      "advance_packet.sent",
      "beo.approved",
      "credential.issued",
      "tenant_move",
    ]) {
      expect(names.has(code), code).toBe(true);
    }
    const owner = (code: string) =>
      [...allowlist.domainEventCodes, ...allowlist.refusalRuleCodes].find((c) => c.code === code)
        ?.owner;
    expect(owner("advance_packet.sent")).toBe("events");
    expect(owner("project.created")).toBe("core");
    expect(owner("tenant_move")).toBe("core");
  });

  it("lists Aurora request pack strings as they read today", () => {
    const at = (root: unknown, path: string): unknown =>
      path
        .split(/\.|\[(\d+)\]/)
        .filter((part) => part !== undefined && part !== "")
        .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], root);
    for (const s of allowlist.auroraRequestPackStrings) {
      const text = readFileSync(`${repoRoot}${s.file}`, "utf8");
      const root: unknown = s.file.endsWith(".json") ? JSON.parse(text) : parse(text);
      expect(at(root, s.key), `${s.file} ${s.key}`).toBe(s.text);
      expect(namingHits(registry, s.text, "text").length, s.text).toBeGreaterThan(0);
      expect(isAuroraRequestPackString(allowlist, s.file, s.key)).toBe(true);
    }
    expect(
      isAuroraRequestPackString(
        allowlist,
        "packages/i18n/messages/en-US/projects.json",
        "outsideAccess.managePacks",
      ),
    ).toBe(false);
  });
});

describe("parseWireAllowlist", () => {
  it("lists every problem", () => {
    const broken = allowlistText
      .replace("  - name: home_venue_id\n", "  - name: venue_id\n")
      .replace("  - name: crew.payroll.export\n", "  - name: stage.payroll.export\n");
    expect(() => parseWireAllowlist(broken)).toThrow(
      /properties: venue_id is listed twice\.\nPermission code stage\.payroll\.export belongs to no listed module code\./,
    );
  });

  it("needs a neutral meaning on every entry", () => {
    expect(() =>
      parseWireAllowlist(
        allowlistText.replace("    meaning: Read timesheets.\n", "    meaning: Read.\n"),
      ),
    ).toThrow();
  });
});
