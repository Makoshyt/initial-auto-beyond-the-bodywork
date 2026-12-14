/**
 * Size limits of IVF 0.1 packages (product premise: conservative defaults).
 * The JSON Schema (`packages/ivf/schema/ivf-0.1.schema.json`) mirrors the
 * schema-level limits; a test keeps both in sync.
 */
export const IVF_LIMITS = {
  /** Maximum size of manifest.json in bytes (checked by the validator, not the schema). */
  manifestBytes: 256 * 1024,
  /** Maximum size of each GLB asset in bytes (schema: assets[].bytes maximum). */
  glbBytes: 25 * 1024 * 1024,
  /** Maximum number of components (schema: components maxItems). */
  components: 500,
} as const;
