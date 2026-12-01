/** In-process live preview: folds the streaming genui_render argument. */
import type {
  ConversationNodeDefinition,
  ConversationMatchResult,
} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { PartialArguments } from '@deepseek-ai/dsh-util-values'

/** Live view facts carried by the chat node while the argument streams. */
export interface GenuiLiveData {
  readonly callId: string
  /** The decoded express prefix so far; grows while the model writes it. */
  readonly express: string
}

declare module '@deepseek-ai/dsh-client-ui-chat/client' {
  interface ChatNodeDataMap {
    /** One streaming genui surface, shown inside the process group. */
    'genui-live': GenuiLiveData
  }
}

interface GenuiLiveState {
  readonly active: boolean
  readonly callId: string
  readonly args: PartialArguments
  readonly express: string
}

/**
 * Extract a match from one event. Every tool-call delta is a candidate keyed by
 * its call id; the engine folds later deltas of the same id into one Context.
 * The provider only names the tool on its first delta, so activation happens in
 * {@link start} where that name is visible, not here.
 */
function matchLive(event: { type: string; data?: { chunk?: { type: string; id?: unknown; index?: unknown; name?: string; argumentsDelta?: string } } }): ConversationMatchResult | null {
  if (event.type !== 'assistant/live-chunk') return null
  const chunk = event.data?.chunk
  if (chunk?.type !== 'tool-call-delta' || typeof chunk.id !== 'string' || chunk.id === '') return null
  return { id: chunk.id, role: 'start' }
}

type LiveChunkEvent = {
  type: 'assistant/live-chunk'
  data: {
    chunk:
      | { type: 'tool-call-delta'; id: string; name?: string; argumentsDelta: string }
      | { type: 'block-end'; block: { type: 'tool-call'; id: string; name: string; arguments: string } }
  }
}

function chunkOf(match: { event: { type: string; data?: { chunk?: unknown } } }): LiveChunkEvent['data']['chunk'] | undefined {
  if (match.event.type !== 'assistant/live-chunk') return undefined
  return match.event.data?.chunk as LiveChunkEvent['data']['chunk'] | undefined
}

function readExpress(args: PartialArguments, fallback: string): string {
  return args.text('express') ?? fallback
}

/** Project the streaming genui_render argument as a live surface. */
export const genuiLiveDefinition: ConversationNodeDefinition<GenuiLiveState> = {
  kind: 'genui-live',
  target: 'chat',
  match: (event) => matchLive(event as { type: string; data?: { chunk?: { type: string; id?: unknown; name?: string; argumentsDelta?: string } } }),
  start: (_context, match) => {
    const chunk = chunkOf(match as { event: { type: string; data?: { chunk?: unknown } } })
    if (chunk?.type === 'tool-call-delta' && chunk.name === 'genui_render') {
      const args = new PartialArguments()
      args.append(chunk.argumentsDelta)
      return { active: true, callId: chunk.id, args, express: readExpress(args, '') }
    }
    const id = chunk?.type === 'tool-call-delta' ? chunk.id : ''
    return { active: false, callId: id, args: PartialArguments.EMPTY, express: '' }
  },
  update: (context, match) => {
    const state = context.state
    if (!state.active) return state
    const chunk = chunkOf(match as { event: { type: string; data?: { chunk?: unknown } } })
    if (chunk?.type !== 'tool-call-delta') return state
    state.args.append(chunk.argumentsDelta)
    const express = readExpress(state.args, '')
    return express === state.express ? state : { ...state, express }
  },
  publication: match => match.event.type === 'assistant/live-chunk' ? 'animation-frame' : 'immediate',
  buildViewNode: (context) => {
    const state = context.state
    if (state === undefined || !state.active || state.express === '') return null
    return {
      key: context.key,
      kind: 'genui-live',
      id: context.id,
      target: 'chat',
      anchorSeq: context.start?.event.seq ?? 0,
      location: context.start?.location ?? { kind: 'unresolved' },
      visibility: 'visible',
      data: { callId: state.callId, express: state.express },
    }
  },
}
