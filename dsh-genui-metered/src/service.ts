/** Host service routing rendered-surface actions into the conversation. */
import type { Context } from '@deepseek-ai/cordis'
import type { Session } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-typert-registry'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { HOST_TYPERT, type GenuiActionPayload, type GenuiActionResult } from './remote.ts'
import type { DfxRecorder, DfxSummary } from './dfx.ts'

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    /** A rendered-surface action re-entering the conversation as user input. */
    'genui-action': { kind: 'genui-action' }
  }
}

/** Upper bound on the serialized action context admitted into one message. */
const CONTEXT_MAX_CHARS = 4000

/** Service config resolved from the plugin config. */
export interface GenuiServiceConfig {
  readonly interaction: 'followup' | 'steer' | 'silent'
  readonly recorder?: DfxRecorder | undefined
}

/** Serves UI action routing for one resolved Session at a time. */
export default class GenuiService extends TypertRemoteService {
  static inject = ['agents', 'typert']

  private readonly interaction: GenuiServiceConfig['interaction']
  private readonly recorder: DfxRecorder | undefined

  /** @param ctx - Host context carrying agents and the Typert registry. */
  constructor(ctx: Context, config: GenuiServiceConfig) {
    super(ctx, 'genui')
    this.interaction = config.interaction
    this.recorder = config.recorder
    ctx.effect(() => ctx.typert.register(HOST_TYPERT), 'a2ui-genui: Remote definitions')
  }

  /**
   * Route one surface action into the session as configured user input.
   * @param session - Session whose agent receives the action.
   * @param payload - renderer action with bound context.
   * @param signal - caller cancellation.
   * @returns routing outcome.
   */
  async action(session: Session, payload: GenuiActionPayload, signal: AbortSignal): Promise<GenuiActionResult> {
    signal.throwIfAborted()
    this.recorder?.recordAction(session.id as string, this.interaction, formatAction(payload))
    if (this.interaction === 'silent') return { status: 'silent' }
    const agent = this.ctx.agents.get(session.id)
    if (agent === undefined) {
      throw new RemoteError('genui/agent-unavailable', 'This session has no live agent to receive the action', {})
    }
    const message = createUserMessage({
      content: [{ type: 'text', text: formatAction(payload) }],
      source: { kind: 'genui-action' },
    })
    try {
      if (this.interaction === 'steer') agent.steer(message)
      else agent.followup(message)
    } catch (error) {
      throw new RemoteError('genui/action-failed', 'The agent inbox rejected the action message', {}, { cause: error })
    }
    return this.interaction === 'steer' ? { status: 'steered' } : { status: 'sent' }
  }

  /**
   * Read one session's DFX summary.
   * @param sessionId - Session whose records are summarized.
   * @param signal - caller cancellation.
   * @returns counters and dual-track token totals.
   */
  async dfxSummary(sessionId: string, signal: AbortSignal): Promise<DfxSummary> {
    signal.throwIfAborted()
    if (this.recorder === undefined) {
      throw new RemoteError('genui/dfx-disabled', 'DFX recording is disabled by plugin config', {})
    }
    return this.recorder.summarize(sessionId)
  }

  /**
   * List sessions with persisted DFX records.
   * @param signal - caller cancellation.
   * @returns session identifiers, newest records last.
   */
  async dfxSessions(signal: AbortSignal): Promise<{ id: string; archived: boolean }[]> {
    signal.throwIfAborted()
    return this.recorder?.sessions() ?? []
  }
}

/** Bounded, data-only rendering of one action; never instruction text. */
export function formatAction(payload: GenuiActionPayload): string {
  let context = JSON.stringify(payload.context)
  if (context.length > CONTEXT_MAX_CHARS) context = `${context.slice(0, CONTEXT_MAX_CHARS)}…(truncated)`
  const userMessage = payload.userMessage !== undefined ? ` userMessage=${JSON.stringify(payload.userMessage)}` : ''
  return `[genui-action] surface=${payload.surfaceId} action=${payload.name} component=${payload.sourceComponentId} context=${context}${userMessage}`
}