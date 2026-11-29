/** Top-level conversation node projecting each settled genui_render card. */
import type { ConversationLocation, ConversationNodeContext, ConversationNodeDefinition } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { readGenuiMeta, type GenuiMeta } from './meta.ts'
import { GENUI_RECORD_TYPE } from '../record.ts'

/** Durable card facts carried by the chat node. */
export interface GenuiCardData {
  readonly callId: string
  readonly meta: GenuiMeta
  readonly time: number
}

declare module '@deepseek-ai/dsh-client-ui-chat/client' {
  interface ChatNodeDataMap {
    /** One rendered genui surface, visible outside the collapsed process group. */
    'genui-card': GenuiCardData
  }
}

interface GenuiCardState extends GenuiCardData {
  readonly seq: number
}

/** Read the plugin surface record written at execute time (direct or nested dispatch). */
function matchRecord(event: { type: string; ignorable?: boolean; data?: Record<string, unknown> }): { callId: string; meta: GenuiMeta } | null {
  if (event.type !== GENUI_RECORD_TYPE || event.ignorable !== true) return null
  const data = event.data ?? {}
  const meta = readGenuiMeta(data.meta)
  if (meta === undefined) return null
  const callId = typeof data.callId === 'string' ? data.callId : undefined
  if (callId === undefined) return null
  return { callId, meta }
}
/** Publish at turn level so the collapsed step-process group never absorbs the card. */
function turnLocationOf(context: ConversationNodeContext<GenuiCardState>): ConversationLocation {
  const location = context.start?.location
  if (location?.kind === 'step' || location?.kind === 'turn') return { kind: 'turn', turn: location.turn }
  return { kind: 'session' }
}

/** Project settled genui_render results as always-visible chat cards. */
export const genuiCardDefinition: ConversationNodeDefinition<GenuiCardState> = {
  kind: 'genui-card',
  target: 'chat',
  match: (event) => {
    const matched = matchRecord(event as { type: string; ignorable?: boolean; data?: Record<string, unknown> })
    return matched === null ? null : { id: matched.callId, role: 'start' }
  },
  start: (_context, match) => {
    const matched = matchRecord(match.event as { type: string; ignorable?: boolean; data?: Record<string, unknown> })
    if (matched === null) throw new Error('genui-card start requires a genui surface record')
    return { callId: matched.callId, meta: matched.meta, time: match.event.time, seq: match.event.seq }
  },
  update: context => context.state,
  buildViewNode: (context) => {
    if (context.state === undefined) return null
    return {
      key: context.key,
      kind: 'genui-card',
      id: context.id,
      target: 'chat',
      anchorSeq: context.state.seq + 0.1,
      location: turnLocationOf(context),
      groupTree: 'turn',
      visibility: 'visible',
      data: { callId: context.state.callId, meta: context.state.meta, time: context.state.time },
    }
  },
}