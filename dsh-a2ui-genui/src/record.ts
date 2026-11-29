/** Plugin-owned session record carrying each compiled surface for presentation. */
import type { GenuiMeta } from './client/meta.ts'

/** Ignorable plugin record type; retained by fork/resume, skipped by old readers. */
export const GENUI_RECORD_TYPE = 'plugin:a2ui-genui/surface'

/** One compiled surface tied to its tool call, direct or nested. */
export interface GenuiSurfaceRecord {
  readonly callId: string
  readonly meta?: GenuiMeta
  /** Heuristic Express output tokens, recorded at execute time for DFX. */
  readonly dslTokens?: number
  /** Present instead of meta when the compile failed (nested dispatch attribution). */
  readonly error?: string
}

declare module '@deepseek-ai/dsh-session/types' {
  interface PluginRecordMap {
    'plugin:a2ui-genui/surface': GenuiSurfaceRecord
  }
}