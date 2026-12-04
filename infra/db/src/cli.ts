/**
 * The released migration list, infra/db/released-migrations.sha256 (ADR 0022; see released-migrations.ts).
 *
 *   generate <tag>   Rewrite the list from every migration at <tag> (v4.20.0 made the first list).
 *   append <tag>     Add the migrations <tag> shipped that are not listed yet: a release checklist step for each
 *                    4.x release after v4.20.0. A listed migration whose bytes differ at <tag> stops it.
 *   check            Exit 1 when a released migration in the working tree changed or was deleted.
 *
 * Run from the repository root or anywhere inside it: `pnpm --filter @xos/infra released-migrations append v4.21.0`.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  LIST_PATH,
  appendEntries,
  checkReleased,
  formatList,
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
    const { failures, notYetPresent } = checkReleased(readList(), (path) => {
      const file = join(repo, path);
      return existsSync(file) ? readFileSync(file) : null;
    });
    if (notYetPresent.length > 0) {
      console.log(
        `${notYetPresent.length} released migrations not on this branch yet (cut before their release)`,
      );
    }
    for (const f of failures) console.error(f);
    process.exitCode = failures.length > 0 ? 1 : 0;
    break;
  }
  default:
    console.error("usage: cli.ts generate <tag> | append <tag> | check");
    process.exitCode = 2;
}
