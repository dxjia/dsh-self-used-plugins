/** Durable presentation metadata written by the host genui_render tool. */

/** Persisted card data; the only source the browser view derives from. */
export interface GenuiMeta {
  readonly version: string
  readonly surfaceId: string
  readonly catalogId: string
  readonly messages: readonly unknown[]
  readonly title: string | null
  /** Source Express DSL the messages were compiled from; absent on pre-export records. */
  readonly express?: string | undefined
}

/** Narrow unknown persisted meta; malformed data falls back to the text result. */
export function readGenuiMeta(meta: unknown): GenuiMeta | undefined {
  if (typeof meta !== 'object' || meta === null) return undefined
  const record = meta as Record<string, unknown>
  if (record.version !== '1.0') return undefined
  if (typeof record.surfaceId !== 'string' || typeof record.catalogId !== 'string') return undefined
  if (!Array.isArray(record.messages) || record.messages.length === 0) return undefined
  return {
    version: record.version,
    surfaceId: record.surfaceId,
    catalogId: record.catalogId,
    messages: record.messages,
    title: typeof record.title === 'string' ? record.title : null,
    ...(typeof record.express === 'string' ? { express: record.express } : {}),
  }
}