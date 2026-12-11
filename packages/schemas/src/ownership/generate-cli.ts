import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { format, resolveConfig } from "prettier";
import { parse } from "yaml";
import { Catalog, isCatalogPath, type SourceFiles, treeFiles } from "./catalog.ts";
import { classify, type G36Audit, type Seed } from "./classify.ts";
import {
  type Basis,
  countEntries,
  G36_PATH,
  OWNERSHIP_PATH,
  renderOwnership,
  SEED_PATH,
} from "./render.ts";

/**
 * G1 ownership scan (release 6.0 plan). Builds packages/schemas/ownership.yaml from the working tree (main) and
 * from every local pl-* branch, read with `git show` and never checked out.
 *   generate-cli.ts                 writes ownership.yaml from the current pl-* heads
 *   generate-cli.ts --check         exits 1 when ownership.yaml is out of date
 *   generate-cli.ts --pinned        rewrites ownership.yaml from the branch commits its basis records (a rule change)
 *   generate-cli.ts --base <ref>    the ref each branch is diffed against (default origin/main)
 * Attempt branches (`*-attempt-*`) are left out, as G36 counts them apart.
 *
 * --check reads the branches at the commits the file's own `basis` records, not at their current heads, so it is
 * deterministic while the 5.0 conductor keeps moving the pl-* branches: it fails only when the tree or the rules
 * changed. It needs those commits in the local repository and fails, naming the first one, when one is missing.
 */
const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const args = process.argv.slice(2);
const check = args.includes("--check");
const baseRef =
  (args.includes("--base") ? args[args.indexOf("--base") + 1] : undefined) ?? "origin/main";

const git = (...a: string[]): string =>
  execFileSync("git", ["-C", repoRoot, ...a], { encoding: "utf8", maxBuffer: 1 << 30 });

/** The register and the audit are local, gitignored files (owner decision 2026-12-11); say so when one is absent. */
const requireLocal = (path: string): void => {
  if (existsSync(`${repoRoot}${path}`)) return;
  console.error(
    `${path} is a local, gitignored file and is not in this clone. Copy it from the clone that holds the pl-* branches; see packages/schemas/industry-pack-boundary/README.md.`,
  );
  process.exit(1);
};
requireLocal(G36_PATH);

const catalog = new Catalog();
const main = treeFiles(repoRoot);
catalog.add(main);

const target = `${repoRoot}${OWNERSHIP_PATH}`;
let current: string;
try {
  current = readFileSync(target, "utf8");
} catch {
  current = "";
}
/** With --check or --pinned, the basis the file records: the branches and their commits, and the base commit. */
const pinned: Basis | null =
  (check || args.includes("--pinned")) && current !== ""
    ? ((parse(current) as { basis?: Basis }).basis ?? null)
    : null;
const resolves = (rev: string): boolean => {
  try {
    git("rev-parse", "--verify", "--quiet", `${rev}^{commit}`);
    return true;
  } catch {
    return false;
  }
};
if (pinned) {
  for (const rev of [pinned.origin_main, ...Object.values(pinned.branches)]) {
    if (!resolves(rev)) {
      console.error(
        `${OWNERSHIP_PATH}: basis commit ${rev} is not in this repository; fetch the pl-* branches.`,
      );
      process.exit(1);
    }
  }
}
const diffBase = pinned ? pinned.origin_main : baseRef;

const branches = (
  pinned
    ? [...Object.keys(pinned.branches), ...Object.keys(pinned.excluded_branches ?? {})]
    : git("for-each-ref", "--format=%(refname:short)", "refs/heads/pl-*").split("\n")
)
  .filter(Boolean)
  .sort();
const basis: Basis = {
  origin_main: pinned ? pinned.origin_main : git("rev-parse", "--short=9", baseRef).trim(),
  main: `working tree, last migration ${
    main.files
      .map((f) => f.path)
      .filter((p) => p.startsWith("supabase/migrations/"))
      .sort()
      .at(-1)
      ?.slice("supabase/migrations/".length) ?? "none"
  }`,
  branches: {},
  excluded_branches: {},
};
/** Modified files a branch changes that can add objects; other modified files only edit objects on main. */
const ADDS_FROM_MODIFIED =
  /^(supabase\/migrations\/|apps\/[a-z]+\/ia\/sitemap\.yaml$|packages\/api\/openapi\/v1\.json$)/;
for (const branch of branches) {
  if (branch.includes("-attempt-")) {
    basis.excluded_branches[branch] = "attempt branch; G36 counts it apart";
    continue;
  }
  const sha = pinned?.branches[branch] ?? git("rev-parse", "--short=9", branch).trim();
  basis.branches[branch] = sha;
  const files: SourceFiles["files"] = git(
    "diff",
    "--name-status",
    "--no-renames",
    `${diffBase}...${sha}`,
  )
    .split("\n")
    .map((line) => {
      const [status = "", path = ""] = line.split("\t");
      return { status, path };
    })
    .filter(
      ({ status, path }) =>
        isCatalogPath(path) &&
        (status === "A" || (status === "M" && ADDS_FROM_MODIFIED.test(path))),
    )
    .map(({ path }) => ({ path, text: () => git("show", `${sha}:${path}`) }));
  catalog.add({ source: branch, files });
}

const seed = parse(readFileSync(`${repoRoot}${SEED_PATH}`, "utf8")) as Seed;
const g36 = parse(readFileSync(`${repoRoot}${G36_PATH}`, "utf8")) as G36Audit;
const entries = classify({ catalog, seed, g36 });

const previousReadOn = /^read_on: "?([0-9-]+)"?$/m.exec(current)?.[1];
const readOn = check && previousReadOn ? previousReadOn : new Date().toISOString().slice(0, 10);
const generated = await format(renderOwnership(entries, basis, readOn), {
  ...((await resolveConfig(target)) ?? {}),
  filepath: target,
});

const counts = countEntries(entries);
if (check) {
  if (current !== generated) {
    console.error(`${OWNERSHIP_PATH} is out of date. Run generate:ownership.`);
    process.exit(1);
  }
  console.log(
    `${OWNERSHIP_PATH} matches the tree and ${Object.keys(basis.branches).length} pl branches.`,
  );
} else {
  writeFileSync(target, generated);
  console.log(`Wrote ${OWNERSHIP_PATH}: ${counts.total} objects.`);
  for (const [kind, c] of Object.entries(counts.by_kind)) {
    console.log(`  ${kind}: ${c.total} (core ${c.core}, events ${c.events}, mixed ${c.mixed})`);
  }
}
