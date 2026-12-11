import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Linter, RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";
import {
  isIndustryPackFile,
  noIndustryPackImport,
  reachesIndustryPack,
} from "../eslint/no-industry-pack-import.mjs";
import { xosPlugin } from "../eslint/no-raw-design-values.mjs";

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const ROOT = path.resolve(fileURLToPath(new URL("../../..", import.meta.url)));
const FIXTURES = path.join(ROOT, "packages/config/test/fixtures/industry-pack-boundary");
const CORE_FILE = path.join(ROOT, "packages/ui/src/boundary-fixture.ts");
const INDUSTRY_PACK_FILE = path.join(ROOT, "industry-packs/fixture/web/boundary-fixture.ts");

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

const refused = (specifier: string) => ({ messageId: "industryPack", data: { specifier } });

// ADR 0170 rule 10, gate B3: core never imports an industry pack.
tester.run("xos/no-industry-pack-import", noIndustryPackImport, {
  valid: [
    { code: `import { registry } from "@xos/industry-pack-kit";`, filename: CORE_FILE },
    { code: `import { define } from "@xos/industry-pack-kit/manifest";`, filename: CORE_FILE },
    { code: `import { lookupValues } from "@xos/data";`, filename: CORE_FILE },
    { code: `import { a } from "./industry-pack-registry";`, filename: CORE_FILE },
    { code: `import { a } from "@xos/industry-packs-index";`, filename: CORE_FILE },
    { code: `const name = "@xos/industry-pack-fixture";`, filename: CORE_FILE },
    { code: `const m = await import(specifier);`, filename: CORE_FILE },
    { code: "const m = await import(`@xos/industry-pack-${code}`);", filename: CORE_FILE },
    { code: `const m = load("@xos/industry-pack-fixture");`, filename: CORE_FILE },
    // A pack may import core, the kit, itself and its own files.
    { code: `import { lookupValues } from "@xos/data";`, filename: INDUSTRY_PACK_FILE },
    { code: `import { nav } from "@xos/industry-pack-fixture/nav";`, filename: INDUSTRY_PACK_FILE },
    { code: `import { terms } from "../messages/terms";`, filename: INDUSTRY_PACK_FILE },
  ],
  invalid: [
    {
      code: `import { panel } from "@xos/industry-pack-fixture";`,
      filename: CORE_FILE,
      errors: [refused("@xos/industry-pack-fixture")],
    },
    {
      code: `import type { Row } from "@xos/industry-pack-fixture/data";`,
      filename: CORE_FILE,
      errors: [refused("@xos/industry-pack-fixture/data")],
    },
    {
      code: `export { terms } from "../../../industry-packs/fixture/messages/terms";`,
      filename: CORE_FILE,
      errors: [refused("../../../industry-packs/fixture/messages/terms")],
    },
    {
      code: `export * from "industry-packs/fixture/web";`,
      filename: CORE_FILE,
      errors: [refused("industry-packs/fixture/web")],
    },
    {
      code: `import nav = require("~/industry-packs/fixture/nav");`,
      filename: CORE_FILE,
      errors: [refused("~/industry-packs/fixture/nav")],
    },
    {
      code: `const items = await import("@xos/industry-pack-fixture/items");`,
      filename: CORE_FILE,
      errors: [refused("@xos/industry-pack-fixture/items")],
    },
    {
      code: "const items = await import(`@xos/industry-pack-fixture`);",
      filename: CORE_FILE,
      errors: [refused("@xos/industry-pack-fixture")],
    },
    {
      code: `type Catalog = typeof import("@xos/industry-pack-fixture/catalog");`,
      filename: CORE_FILE,
      errors: [refused("@xos/industry-pack-fixture/catalog")],
    },
    {
      code: `const industryPack = require("@xos/industry-pack-fixture");`,
      filename: CORE_FILE,
      errors: [refused("@xos/industry-pack-fixture")],
    },
    {
      // A Windows path separator still reaches the pack.
      code: `import { a } from "..\\\\..\\\\..\\\\industry-packs\\\\fixture";`,
      filename: CORE_FILE,
      errors: [refused("..\\..\\..\\industry-packs\\fixture")],
    },
  ],
});

describe("industry pack paths", () => {
  it("knows an industry pack file by its industry-packs directory", () => {
    expect(isIndustryPackFile(INDUSTRY_PACK_FILE)).toBe(true);
    expect(isIndustryPackFile(CORE_FILE)).toBe(false);
    expect(isIndustryPackFile(path.join(ROOT, "packages/industry-pack-kit/src/index.ts"))).toBe(
      false,
    );
    // A core directory named like the pack home is still core, and so is a path above the root.
    expect(isIndustryPackFile(path.join(ROOT, "apps/atlas/lib/industry-packs/load.ts"))).toBe(
      false,
    );
    expect(isIndustryPackFile(path.join(ROOT, "../industry-packs/elsewhere.ts"))).toBe(false);
  });

  it("resolves relative specifiers from the importing file", () => {
    expect(reachesIndustryPack("../../../industry-packs/fixture", CORE_FILE)).toBe(true);
    expect(reachesIndustryPack("../../industry-pack-kit/src", CORE_FILE)).toBe(false);
    expect(reachesIndustryPack("./industry-packs", CORE_FILE)).toBe(true);
    expect(reachesIndustryPack("@xos/industry-pack-kit", CORE_FILE)).toBe(false);
    expect(reachesIndustryPack("@xos/industry-pack-kit/manifest", CORE_FILE)).toBe(false);
    // The kit exemption does not cover a subpath that climbs out of the kit.
    expect(reachesIndustryPack("@xos/industry-pack-kit/../industry-pack-fixture", CORE_FILE)).toBe(
      true,
    );
    expect(reachesIndustryPack("@xos/industry-pack-fixture", CORE_FILE)).toBe(true);
  });
});

const SOURCE = /\.(?:[cm]?[jt]s|[jt]sx)$/;

function lint(code: string, filename: string) {
  const linter = new Linter({ cwd: ROOT });
  return linter.verify(
    code,
    [
      {
        files: [
          "**/*.ts",
          "**/*.tsx",
          "**/*.mts",
          "**/*.cts",
          "**/*.js",
          "**/*.jsx",
          "**/*.mjs",
          "**/*.cjs",
        ],
        languageOptions: {
          parser: tseslint.parser,
          parserOptions: { ecmaFeatures: { jsx: true } },
        },
        plugins: { xos: xosPlugin },
        rules: { "xos/no-industry-pack-import": "error" },
      },
    ],
    filename.endsWith(".txt") ? filename.slice(0, -".txt".length) : filename,
  );
}

describe("the boundary fixtures", () => {
  it("refuses each industry pack import of the core fixture and keeps the allowed ones", () => {
    const code = readFileSync(path.join(FIXTURES, "core-imports-industry-pack.ts.txt"), "utf8");
    const messages = lint(code, CORE_FILE);
    expect(messages.map((message) => [message.line, message.ruleId])).toEqual(
      [2, 3, 4, 5, 6, 8, 9].map((line) => [line, "xos/no-industry-pack-import"]),
    );
  });

  it("lets an industry pack import core, the kit and its own files", () => {
    const code = readFileSync(path.join(FIXTURES, "industry-pack-imports-core.ts.txt"), "utf8");
    expect(lint(code, INDUSTRY_PACK_FILE)).toEqual([]);
  });
});

/** Core roots of ADR 0170. The apps and packages are linted by their own configs as well. */
const CORE_ROOTS = [
  "apps",
  "packages",
  "canon/import",
  "infra",
  "supabase/functions",
  "supabase/seeds",
];
const SKIPPED = new Set([
  "node_modules",
  ".next",
  ".expo",
  ".turbo",
  "dist",
  "build",
  "coverage",
  "ios",
  "android",
]);

function* sources(directory: string): Generator<string> {
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!SKIPPED.has(entry.name) && full !== FIXTURES) yield* sources(full);
    } else if (SOURCE.test(entry.name)) {
      yield full;
    }
  }
}

describe("gate B3 on the tree", () => {
  // Supabase Edge Functions run on Deno and have no ESLint config, so the tree check covers them.
  it("finds no core module that imports an industry pack", () => {
    const findings: string[] = [];
    for (const root of CORE_ROOTS) {
      for (const file of sources(path.join(ROOT, root))) {
        const code = readFileSync(file, "utf8");
        if (!code.includes("industry-pack")) continue;
        for (const message of lint(code, file)) {
          findings.push(`${path.relative(ROOT, file)}:${message.line} ${message.message}`);
        }
      }
    }
    expect(findings).toEqual([]);
    // Reads every core source file: slow when the machine runs other suites beside it.
  }, 60_000);
});
