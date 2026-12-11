/**
 * The industry pack boundary (ADR 0170, release 6.0 plan sections 3.0 and 4.1, work package G5): the
 * term registry, the occasion rule, the naming rule and the wire allowlist that gates B1 and B2 read,
 * with the loaders of packages/schemas/industry-pack-boundary.
 */
export * from "./model.ts";
export {
  loadTermRegistry,
  loadWireAllowlist,
  parseTermRegistry,
  parseWireAllowlist,
  TERMS_PATH,
  WIRE_ALLOWLIST_PATH,
} from "./load.ts";
