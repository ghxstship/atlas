/**
 * The released migration list, infra/db/released-migrations.sha256 (ADR 0022; see released-migrations.ts).
 *
 *   generate <tag>   Rewrite the list from every migration at <tag> (v4.20.0 made the first list).
 *   append <tag>     Add the migrations <tag> shipped that are not listed yet: a release checklist step for each
 *                    4.x release after v4.20.0. A listed migration whose bytes differ at <tag> stops it.
 *   check            Exit 1 when a released migration in the working tree changed or was deleted.
 *     --base <ref>   Also exit 1 when a line of <ref>'s list is changed or missing in this one (CI: main's list before the change, as ci/base).
 *     --require-base Exit 1 when <ref> does not resolve; without it the compare is skipped with a message.
 *
 * Run from the repository root or anywhere inside it: `pnpm --filter @xos/infra released-migrations append v4.21.0`.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  LIST_PATH,
  appendEntries,
  checkAgainstBase,
  checkReleased,
  formatList,
  listAtRevision,
  migrationsAtRevision,
  parseList,
} from "./released-migrations.ts";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const listFile = join(repo, LIST_PATH);
const [command, tag] = process.argv.slice(2);

const readList = () => (existsSync(listFile) ? parseList(readFileSync(listFile, "utf8")) : []);

switch (command) {
  case "generate": {
    if (!tag) throw new Error("generate needs a tag, for example v4.20.0");
    const entries = migrationsAtRevision(repo, tag);
    writeFileSync(listFile, formatList(entries));
    console.log(`${LIST_PATH}: ${entries.length} migrations from ${tag}`);
    break;
  }
  case "append": {
    if (!tag) throw new Error("append needs a tag, for example v4.21.0");
    const { list, added } = appendEntries(readList(), migrationsAtRevision(repo, tag));
    writeFileSync(listFile, formatList(list));
    console.log(`${LIST_PATH}: ${added.length} added from ${tag}, ${list.length} in all`);
    for (const e of added) console.log(`  ${e.path}`);
    break;
  }
  case "check": {
    const { failures } = checkReleased(readList(), (path) => {
      const file = join(repo, path);
      return existsSync(file) ? readFileSync(file) : null;
    });
    for (const f of failures) console.error(f);
    const options = process.argv.slice(3);
    const baseAt = options.indexOf("--base");
    const base = baseAt >= 0 ? options[baseAt + 1] : undefined;
    let baseFailures: readonly string[] = [];
    if (base) {
      const baseList = listAtRevision(repo, base);
      if (baseList === null) {
        const required = options.includes("--require-base");
        console[required ? "error" : "log"](
          `${base} not found (fetch it); ${LIST_PATH} is not compared with the base branch.`,
        );
        if (required) baseFailures = [`${base} not found`];
      } else {
        baseFailures = checkAgainstBase(baseList, readList()).failures;
        for (const f of baseFailures) console.error(f);
        if (baseFailures.length === 0) {
          console.log(
            baseList.length === 0
              ? `No ${LIST_PATH} on ${base}: this is the first list.`
              : `${LIST_PATH}: all ${baseList.length} entries of ${base} are unchanged.`,
          );
        }
      }
    }
    process.exitCode = failures.length + baseFailures.length > 0 ? 1 : 0;
    break;
  }
  default:
    console.error(
      "usage: cli.ts generate <tag> | append <tag> | check [--base <ref>] [--require-base]",
    );
    process.exitCode = 2;
}
