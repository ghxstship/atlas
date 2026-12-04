/**
 * `pnpm lint:industry-pack-boundary` (gate B1, work package G6). Report mode: prints the counts per
 * rule against the ratchet in packages/schemas/industry-pack-boundary/baseline.json and exits 0,
 * unless a count rose, then exits 1.
 *
 *   --update      write lowered counts to the baseline (never raises a count)
 *   --init        write the baseline from today's counts (first write and G1 only; reviewed)
 *   --list RULE   list every finding of one rule (or `all`)
 *   --json        print the result as JSON
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import {
  loadTermRegistry,
  loadWireAllowlist,
} from "../../schemas/src/industry-pack-boundary/index.ts";
import { countByArea, createContext, scanFiles } from "./industry-pack-boundary.ts";
import {
  compareCounts,
  freshBaseline,
  ratchetBaseline,
  readBaseline,
  writeBaseline,
} from "./industry-pack-boundary-ratchet.ts";

const args = process.argv.slice(2);
const listIndex = args.indexOf("--list");
const listRule = listIndex >= 0 ? (args[listIndex + 1] ?? "all") : null;
const today = new Date().toISOString().slice(0, 10);

const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
process.chdir(root);

const ctx = createContext(loadTermRegistry(), loadWireAllowlist());
const paths = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], {
  encoding: "utf8",
  maxBuffer: 256 * 1024 * 1024,
})
  .split("\n")
  .filter((p) => p.length > 0 && existsSync(p));
const result = scanFiles(ctx, paths, (p) => readFileSync(p, "utf8"));

if (args.includes("--init")) {
  writeBaseline(freshBaseline(result.counts, ctx.rules, today));
  console.log(`Baseline written from today's counts: ${result.findings.length} findings.`);
  process.exit(0);
}

const baseline = readBaseline();
const comparison = compareCounts(baseline, result.counts);

if (args.includes("--json")) {
  console.log(
    JSON.stringify(
      {
        files: result.files,
        counts: result.counts,
        baseline: baseline.rules,
        risen: comparison.risen,
        lowered: comparison.lowered,
        areas: Object.fromEntries(countByArea(result.findings)),
      },
      null,
      2,
    ),
  );
} else {
  console.log(`Industry pack boundary (gate B1, report mode): ${result.files} core files scanned.`);
  console.log("");
  console.log("  rule                      baseline      now");
  for (const rule of ctx.rules) {
    const before = baseline.rules[rule] ?? 0;
    const now = result.counts[rule] ?? 0;
    const mark = now > before ? "  rose" : now < before ? "  fell" : "";
    console.log(
      `  ${rule.padEnd(24)} ${String(before).padStart(9)} ${String(now).padStart(8)}${mark}`,
    );
  }
  console.log(
    `  ${"total".padEnd(24)} ${String(comparison.baselineTotal).padStart(9)} ${String(comparison.currentTotal).padStart(8)}`,
  );
  console.log("");
  console.log("  Largest areas:");
  for (const [area, count] of countByArea(result.findings).slice(0, 12)) {
    console.log(`    ${area.padEnd(28)} ${String(count).padStart(8)}`);
  }
}

if (listRule !== null) {
  for (const f of result.findings) {
    if (listRule === "all" || f.rule === listRule) {
      console.log(`${f.file}:${f.line}  ${f.rule}  ${JSON.stringify(f.match)}`);
    }
  }
}

if (args.includes("--update")) {
  writeBaseline(ratchetBaseline(baseline, result.counts, ctx.rules, today));
  console.log("Baseline lowered to today's counts where they fell.");
}

if (comparison.risen.length > 0) {
  console.error("");
  console.error("A count rose above the baseline. Use the core word or a term token instead:");
  for (const r of comparison.risen) {
    console.error(`  ${r.rule}: ${r.baseline} -> ${r.current}`);
  }
  console.error("List the findings with: pnpm lint:industry-pack-boundary --list <rule>");
  process.exit(1);
}
if (comparison.lowered.length > 0 && !args.includes("--update")) {
  console.log("");
  console.log("Counts fell. Lock them in with: pnpm lint:industry-pack-boundary --update");
}
