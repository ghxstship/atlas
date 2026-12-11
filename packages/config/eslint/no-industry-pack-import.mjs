/**
 * xos/no-industry-pack-import (release 6.0 gate B3, ADR 0170 rule 10).
 *
 * Core never imports an industry pack. Core is every `packages/*` workspace, the four apps,
 * `canon/import` and `supabase/functions`. A pack lives in `industry-packs/<code>/` and is published
 * as `@xos/industry-pack-<code>`; apps reach a pack only through the registries of
 * `@xos/industry-pack-kit`, which is core and stays importable.
 *
 * The rule checks every way a module names another: `import` and `export … from`, `import()`,
 * `require()`, `import x = require()` and `typeof import()` types. A specifier is refused when
 *   - it is `@xos/industry-pack-<code>` or a subpath of one, other than `@xos/industry-pack-kit`
 *     (a kit subpath that climbs out with `..` is refused);
 *   - one of its path segments is `industry-packs` (a bare, aliased or absolute path);
 *   - it is relative and resolves into a directory named `industry-packs`.
 * A file that itself sits under the repository's `industry-packs/` is a pack and may import what it
 * needs; a core directory that happens to be named `industry-packs` is still core.
 *
 * Not checked, and left to review until the 6.0 foundation hardens the gate: a specifier built at run
 * time (a template with `${…}`, a concatenation; the kit loads packs this way), `require.resolve`,
 * `createRequire`, a test runner's module replacement call, `import.meta.glob`, a tsconfig `paths`
 * alias that points into a pack and a triple-slash reference.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";

/** The repository root: this file is packages/config/eslint/no-industry-pack-import.mjs. */
const REPOSITORY_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

const INDUSTRY_PACK_DIRECTORY = "industry-packs";
const INDUSTRY_PACK_WORKSPACE = /^@xos\/industry-pack-([^/]+)(?:\/|$)/;
const KIT = "kit";

function segments(value) {
  return value.split(/[\\/]+/);
}

/** Whether the file being linted belongs to a pack. */
export function isIndustryPackFile(filename) {
  const fromRoot = path.relative(REPOSITORY_ROOT, path.resolve(filename));
  return segments(fromRoot)[0] === INDUSTRY_PACK_DIRECTORY;
}

/** Whether an import specifier, seen from `filename`, reaches a pack. */
export function reachesIndustryPack(specifier, filename) {
  const workspace = INDUSTRY_PACK_WORKSPACE.exec(specifier);
  if (workspace) return workspace[1] !== KIT || segments(specifier).includes("..");
  if (segments(specifier).includes(INDUSTRY_PACK_DIRECTORY)) return true;
  if (specifier.startsWith("./") || specifier.startsWith("../")) {
    const resolved = path.resolve(path.dirname(path.resolve(filename)), specifier);
    return segments(resolved).includes(INDUSTRY_PACK_DIRECTORY);
  }
  return false;
}

/** The text of a static string or a template literal without `${…}` parts. */
function staticText(node) {
  if (!node) return null;
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? null;
  }
  return null;
}

/** @type {import("eslint").Rule.RuleModule} */
export const noIndustryPackImport = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow core code from importing an industry pack; reach an industry pack through @xos/industry-pack-kit.",
    },
    schema: [],
    messages: {
      industryPack:
        "Core never imports an industry pack ('{{specifier}}'). Reach the industry pack through the @xos/industry-pack-kit registries (ADR 0170, gate B3).",
    },
  },
  create(context) {
    const filename = context.filename;
    if (isIndustryPackFile(filename)) return {};
    function check(source) {
      const specifier = staticText(source);
      if (specifier === null || !reachesIndustryPack(specifier, filename)) return;
      context.report({ node: source, messageId: "industryPack", data: { specifier } });
    }
    return {
      ImportDeclaration: (node) => check(node.source),
      ExportNamedDeclaration: (node) => check(node.source),
      ExportAllDeclaration: (node) => check(node.source),
      ImportExpression: (node) => check(node.source),
      TSExternalModuleReference: (node) => check(node.expression),
      TSImportType(node) {
        // typescript-eslint 8 names the specifier `source`; older releases kept it in `argument`.
        if (node.source !== undefined) return check(node.source);
        const argument = node.argument;
        check(argument?.type === "TSLiteralType" ? argument.literal : argument);
      },
      CallExpression(node) {
        if (node.callee.type !== "Identifier" || node.callee.name !== "require") return;
        check(node.arguments[0]);
      },
    };
  },
};

/**
 * Flat config block for every core workspace. Tests are core too: a test that imports a pack ties
 * core to that pack, so they are not exempt.
 */
export const industryPackImports = [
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
    rules: { "xos/no-industry-pack-import": "error" },
  },
];
