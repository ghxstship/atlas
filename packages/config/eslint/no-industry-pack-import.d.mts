import type { Linter, Rule } from "eslint";

export declare function isIndustryPackFile(filename: string): boolean;
export declare function reachesIndustryPack(specifier: string, filename: string): boolean;
export declare const noIndustryPackImport: Rule.RuleModule;
export declare const industryPackImports: Linter.Config[];
