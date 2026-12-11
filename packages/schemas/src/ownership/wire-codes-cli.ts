import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { format, resolveConfig } from "prettier";
import { parse } from "yaml";
import type { OwnerClass } from "./classify.ts";
import { OWNERSHIP_PATH } from "./render.ts";
import {
  type CatalogFile,
  classifyEventStrings,
  domainEventCodes,
  type MigrationFile,
  refusalRuleCodes,
  renderGeneratedLists,
  replaceGeneratedLists,
  type V1Spec,
  v1WireNames,
  withCoreReading,
} from "./wire-codes.ts";
import { loadTermRegistry } from "../industry-pack-boundary/index.ts";

/**
 * G1 wire codes (release 6.0 plan section 4.1 point 2). Fills the generated lists of
 * packages/schemas/industry-pack-boundary/wire-allowlist.yaml: domain_event_codes and refusal_rule_codes from
 * the released migrations (infra/db/released-migrations.sha256), owned through packages/schemas/ownership.yaml,
 * technical_event_keys from the catalogs in packages/i18n/messages, and v1_operation_ids and v1_schema_names
 * from packages/api/openapi/v1.json.
 *   wire-codes-cli.ts            rewrites the three lists
 *   wire-codes-cli.ts --check    exits 1 when they are out of date
 * Run generate:ownership first when the register changed.
 */
export const ALLOWLIST_PATH = "packages/schemas/industry-pack-boundary/wire-allowlist.yaml";
export const RELEASED_PATH = "infra/db/released-migrations.sha256";
export const CATALOG_ROOT = "packages/i18n/messages";
export const V1_SPEC_PATH = "packages/api/openapi/v1.json";
export const CORE_TERMS_PATH = "packages/i18n/terms/core/en-US.json";

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const read = (path: string) => readFileSync(join(repoRoot, path), "utf8");

/** The released migrations, in manifest order. */
export function releasedMigrations(): MigrationFile[] {
  return read(RELEASED_PATH)
    .split("\n")
    .map((line) => line.trim().split(/\s+/)[1])
    .filter((path): path is string => !!path)
    .map((path) => ({ path, text: read(path) }));
}

/** Class lookup over packages/schemas/ownership.yaml. */
export function ownershipClasses(): (
  kind: "table" | "function",
  id: string,
) => OwnerClass | undefined {
  const doc = parse(read(OWNERSHIP_PATH)) as {
    objects: Record<string, { id: string; class: OwnerClass }[]>;
  };
  const map = new Map<string, OwnerClass>();
  for (const kind of ["table", "function"]) {
    for (const e of doc.objects[kind] ?? []) map.set(`${kind} ${e.id}`, e.class);
  }
  return (kind, id) => map.get(`${kind} ${id}`);
}

/** Every catalog JSON file under packages/i18n/messages. */
export function catalogFiles(): CatalogFile[] {
  const files: CatalogFile[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(join(repoRoot, dir)).sort()) {
      const path = `${dir}/${name}`;
      if (statSync(join(repoRoot, path)).isDirectory()) walk(path);
      else if (name.endsWith(".json")) files.push({ path, json: JSON.parse(read(path)) });
    }
  };
  walk(CATALOG_ROOT);
  return files;
}

/** wire-allowlist.yaml as the generator writes it. */
export async function generatedAllowlist(current: string) {
  const migrations = releasedMigrations();
  const classOf = ownershipClasses();
  const events = classifyEventStrings(catalogFiles());
  const core = JSON.parse(read(CORE_TERMS_PATH)) as Record<string, { text?: string }>;
  const registry = loadTermRegistry();
  const coreText = (key: string) => core[key]?.text;
  const v1 = v1WireNames(JSON.parse(read(V1_SPEC_PATH)) as V1Spec, registry, coreText);
  const lists = {
    domainEventCodes: withCoreReading(domainEventCodes(migrations, classOf), registry, coreText),
    refusalRuleCodes: withCoreReading(refusalRuleCodes(migrations, classOf), registry, coreText),
    technicalEventKeys: events.technical,
    v1OperationIds: v1.operationIds,
    v1SchemaNames: v1.schemaNames,
  };
  const target = join(repoRoot, ALLOWLIST_PATH);
  const text = await format(replaceGeneratedLists(current, renderGeneratedLists(lists)), {
    ...((await resolveConfig(target)) ?? {}),
    filepath: target,
  });
  return { text, lists, events };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (!existsSync(join(repoRoot, OWNERSHIP_PATH))) {
    console.error(
      `${OWNERSHIP_PATH} is a local, gitignored file and is not in this clone (owner decision 2026-12-11). Run generate:wire-codes where the register is; see packages/schemas/industry-pack-boundary/README.md.`,
    );
    process.exit(1);
  }
  const check = process.argv.includes("--check");
  const current = read(ALLOWLIST_PATH);
  const { text, lists, events } = await generatedAllowlist(current);
  if (check) {
    if (text !== current) {
      console.error(`${ALLOWLIST_PATH} is out of date. Run generate:wire-codes.`);
      process.exit(1);
    }
    console.log(`${ALLOWLIST_PATH}: the generated lists match the migrations and catalogs.`);
  } else {
    writeFileSync(join(repoRoot, ALLOWLIST_PATH), text);
    const count = (list: { owner: string }[], owner: string) =>
      list.filter((c) => c.owner === owner).length;
    console.log(`Wrote the generated lists of ${ALLOWLIST_PATH}.`);
    for (const [name, list] of [
      ["domain_event_codes", lists.domainEventCodes],
      ["refusal_rule_codes", lists.refusalRuleCodes],
    ] as const) {
      console.log(
        `  ${name}: ${list.length} (core ${count(list, "core")}, events ${count(list, "events")})`,
      );
    }
    console.log(
      `  technical_event_keys: ${lists.technicalEventKeys.length}; occasion keys left to term tokens: ${events.occasion.length}`,
    );
    console.log(
      `  v1_operation_ids: ${lists.v1OperationIds.length}; v1_schema_names: ${lists.v1SchemaNames.length}`,
    );
  }
}
