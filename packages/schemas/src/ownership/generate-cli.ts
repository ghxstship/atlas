import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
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
 *   generate-cli.ts                 writes ownership.yaml
 *   generate-cli.ts --check         exits 1 when ownership.yaml is out of date
 *   generate-cli.ts --base <ref>    the ref each branch is diffed against (default origin/main)
 * Attempt branches (`*-attempt-*`) are left out, as G36 counts them apart.
 */
const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const args = process.argv.slice(2);
const check = args.includes("--check");
const baseRef =
  (args.includes("--base") ? args[args.indexOf("--base") + 1] : undefined) ?? "origin/main";

const git = (...a: string[]): string =>
  execFileSync("git", ["-C", repoRoot, ...a], { encoding: "utf8", maxBuffer: 1 << 30 });

const catalog = new Catalog();
const main = treeFiles(repoRoot);
catalog.add(main);

const branches = git("for-each-ref", "--format=%(refname:short)", "refs/heads/pl-*")
  .split("\n")
  .filter(Boolean)
  .sort();
const basis: Basis = {
  origin_main: git("rev-parse", "--short=9", baseRef).trim(),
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
  const sha = git("rev-parse", "--short=9", branch).trim();
  basis.branches[branch] = sha;
  const files: SourceFiles["files"] = git(
    "diff",
    "--name-status",
    "--no-renames",
    `${baseRef}...${branch}`,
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

const target = `${repoRoot}${OWNERSHIP_PATH}`;
let current: string;
try {
  current = readFileSync(target, "utf8");
} catch {
  current = "";
}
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
