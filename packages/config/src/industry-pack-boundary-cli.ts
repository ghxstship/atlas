/**
 * `pnpm lint:industry-pack-boundary` (gate B1, work package G6). Report mode: prints the counts per
 * rule against the ratchet in packages/schemas/industry-pack-boundary/baseline.json and exits 0,
 * unless a count rose, then exits 1. Every rule is ratcheted; the 6.0 tag needs every rule but
 * wire_reference at zero (ZERO_TARGET_EXCLUDED).
 *
 *   --update        write lowered counts to the baseline (never raises a count)
 *   --init          write the baseline from today's counts (G1 only; reviewed). Needs
 *                   --reason "<why>"; the regeneration is recorded with its review pending
 *   --base REF      the branch whose baseline.json this one may not exceed (default `main`, then
 *                   `origin/main`); a raised count fails unless a new regeneration's review names
 *                   a reviewer from the `reviewers` of the base copy. When the base has no
 *                   baseline.json yet, the first baseline is reviewed at the release-train merge.
 *                   The review is typed on the branch: it is a record for the person who reviews
 *                   the pull request, not a control. An accepted raise is printed as a notice.
 *   --require-base  exit 1 when no base ref resolves (CI passes it, so a failed fetch of main
 *                   cannot skip the compare); without it a local run says it skipped the compare
 *   --list RULE     list every finding of one rule (or `all`)
 *   --json          print the result as JSON
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import {
  loadTermRegistry,
  loadWireAllowlist,
} from "../../schemas/src/industry-pack-boundary/index.ts";
import {
  countByArea,
  createContext,
  scanFiles,
  ZERO_TARGET_EXCLUDED,
} from "./industry-pack-boundary.ts";
import {
  BASELINE_PATH,
  compareCounts,
  compareWithBase,
  freshBaseline,
  parseBaseline,
  ratchetBaseline,
  readBaseline,
  staleTotalWarning,
  writeBaseline,
} from "./industry-pack-boundary-ratchet.ts";

const args = process.argv.slice(2);
const listIndex = args.indexOf("--list");
const listRule = listIndex >= 0 ? (args[listIndex + 1] ?? "all") : null;
const option = (name: string): string | null => {
  const i = args.indexOf(name);
  return i >= 0 ? (args[i + 1] ?? null) : null;
};
// The local calendar day, as a reviewer dates a review: the UTC day runs ahead in the evening west of UTC.
const now = new Date();
const today = [
  now.getFullYear(),
  String(now.getMonth() + 1).padStart(2, "0"),
  String(now.getDate()).padStart(2, "0"),
].join("-");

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
  const reason = option("--reason");
  if (reason === null || reason.trim() === "") {
    console.error('--init needs --reason "<why the counts are rewritten>". Only G1 regenerates.');
    process.exit(2);
  }
  const before = existsSync(BASELINE_PATH) ? readBaseline() : null;
  writeBaseline(
    freshBaseline(
      result.counts,
      ctx.rules,
      today,
      reason,
      before?.regenerations ?? [],
      before?.reviewers ?? [],
    ),
  );
  console.log(`Baseline written from today's counts: ${result.findings.length} findings.`);
  console.log(
    'The regeneration is recorded with review "pending"; a reviewer listed on the base branch fills it in.',
  );
  process.exit(0);
}

const baseline = readBaseline();
const staleTotal = staleTotalWarning(readFileSync(BASELINE_PATH, "utf8"));
if (staleTotal !== null) console.warn(`Warning: ${staleTotal}`);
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
  const towardZero = (counts: Readonly<Record<string, number>>) =>
    Object.entries(counts)
      .filter(([rule]) => !ZERO_TARGET_EXCLUDED.has(rule))
      .reduce((sum, [, n]) => sum + n, 0);
  console.log(
    `  ${"6.0 zero target".padEnd(24)} ${String(towardZero(baseline.rules)).padStart(9)} ${String(towardZero(result.counts)).padStart(8)}`,
  );
  console.log(
    `  (${[...ZERO_TARGET_EXCLUDED].join(", ")} is ratcheted but left out of the zero target: frozen v1 names stay.)`,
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

// The baseline itself may not rise above the base branch's copy without a reviewed regeneration.
const baseRefs = option("--base") !== null ? [option("--base") as string] : ["main", "origin/main"];
let baseRef = baseRefs[0] as string;
let baseText: string | null = null;
for (const ref of baseRefs) {
  try {
    baseText = execFileSync(
      "git",
      ["show", `${ref}:packages/schemas/industry-pack-boundary/baseline.json`],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    );
    baseRef = ref;
    break;
  } catch {
    // The ref or its baseline.json is missing; try the next one.
  }
}
if (baseText === null) {
  const known = baseRefs.filter((ref) => {
    try {
      execFileSync("git", ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], {
        stdio: "ignore",
      });
      return true;
    } catch {
      return false;
    }
  });
  console.log("");
  console.log(
    known.length === 0
      ? `${baseRefs.join(" and ")} not found (fetch main); the baseline is not compared with the base branch.`
      : `No baseline.json on ${known.join(" or ")}: this is the first baseline, reviewed at the release-train merge.`,
  );
  if (known.length === 0 && args.includes("--require-base")) {
    console.error("--require-base: the base branch is needed for the compare. Fetch it and rerun.");
    process.exit(1);
  }
}
let baseFailed = false;
if (baseText !== null) {
  const vsBase = compareWithBase(parseBaseline(baseText), baseline, ctx.rules);
  if (vsBase.accepted && (vsBase.raised.length > 0 || vsBase.removed.length > 0)) {
    // The review is typed on the branch, so an accepted raise is shown to the pull request's reviewer.
    const lines = [
      `baseline.json raises counts above ${baseRef}; the regeneration names ${vsBase.reviewed.map((r) => JSON.stringify(r.review)).join(", ")}. Confirm that review before merging:`,
      ...vsBase.raised.map((r) => `  ${r.rule}: ${r.baseline} -> ${r.current}`),
      ...vsBase.removed.map((rule) => `  ${rule}: removed`),
    ];
    console.log("");
    for (const line of lines) console.log(line);
    if (process.env["GITHUB_ACTIONS"] === "true") {
      console.log(
        `::notice title=B1 baseline raised::${[...vsBase.raised.map((r) => `${r.rule} ${r.baseline} to ${r.current}`), ...vsBase.removed.map((rule) => `${rule} removed`)].join("; ")}. Confirm the recorded review before merging.`,
      );
    }
  }
  if (!vsBase.accepted) {
    baseFailed = true;
    console.error("");
    console.error(
      `baseline.json raises or removes counts that ${baseRef} holds without a reviewed regeneration:`,
    );
    for (const r of vsBase.raised) console.error(`  ${r.rule}: ${r.baseline} -> ${r.current}`);
    for (const rule of vsBase.removed) {
      console.error(`  ${rule}: removed from the baseline or the term registry`);
    }
    const listed = parseBaseline(baseText).reviewers;
    console.error(
      `Only G1 regenerates (--init --reason). A new regeneration's review must name a reviewer that ${baseRef} lists: ${listed.length > 0 ? listed.join(", ") : "none listed"}.`,
    );
  }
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
if (baseFailed) process.exit(1);
if (comparison.lowered.length > 0 && !args.includes("--update")) {
  console.log("");
  console.log("Counts fell. Lock them in with: pnpm lint:industry-pack-boundary --update");
}
