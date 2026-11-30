/** Typert contract shared by the Host genui service and its browser consumer. */
import { z } from 'zod-typert'
import { createTypertRemoteInfo } from '@deepseek-ai/dsh-typert-protocol/remote-info'
import type { TypertRemoteCodecSpec, TypertRemoteParameterSpec } from '@deepseek-ai/dsh-typert-protocol'
import type { TypertContribution } from '@deepseek-ai/dsh-typert-registry/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { DfxSummary } from './dfx.ts'

/** Npm identity used by both Typert faces. */
export const REMOTE_PACKAGE = 'dsh-genui-metered'

/** One renderer action forwarded from a rendered surface. */
export interface GenuiActionPayload {
  readonly name: string
  readonly surfaceId: string
  readonly sourceComponentId: string
  readonly timestamp: string
  readonly context: Readonly<Record<string, unknown>>
  readonly userMessage?: string
}

/** Outcome of routing one action into the conversation. */
export type GenuiActionResult =
  | { readonly status: 'sent' }
  | { readonly status: 'steered' }
  | { readonly status: 'silent' }
  | { readonly status: 'failed'; readonly message: string }

/** Generated Client face mounted by this plugin. */
export interface GenuiRemote {
  /** @param sessionId - Session whose agent receives the action. */
  action: (sessionId: SessionId, payload: GenuiActionPayload, signal?: AbortSignal) => Promise<import('@deepseek-ai/dsh-typert-protocol').RemoteResult<GenuiActionResult>>
  /** @param sessionId - Session whose DFX summary is read. */
  dfxSummary: (sessionId: string, signal?: AbortSignal) => Promise<import('@deepseek-ai/dsh-typert-protocol').RemoteResult<DfxSummary>>
  /** Sessions with persisted DFX records. */
  dfxSessions: (signal?: AbortSignal) => Promise<import('@deepseek-ai/dsh-typert-protocol').RemoteResult<{ id: string; archived: boolean }[]>>
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteNamespaceMap {
    genui: GenuiRemote
  }
}

function codec(schema: z.ZodType, typeSymbol: string): TypertRemoteCodecSpec {
  return { mode: 'strict', typeSymbol, create: () => schema }
}

function parameter(
  name: string,
  schema: z.ZodType,
  typeSymbol: string,
  options: Pick<TypertRemoteParameterSpec, 'source' | 'wire' | 'lookup' | 'description'>,
): TypertRemoteParameterSpec {
  const value = codec(schema, typeSymbol)
  return { name, ...options, codec: value, strictCodec: value }
}

const sessionParameter = parameter('session', z.string(), '@deepseek-ai/dsh-session/types#SessionId', {
  wire: 'sessionId',
  source: 'lookup',
  lookup: 'session',
  description: 'Session whose agent receives the UI action.',
})

const actionPayloadSchema = z.object({
  name: z.string().min(1),
  surfaceId: z.string().min(1),
  sourceComponentId: z.string().min(1),
  timestamp: z.string().min(1),
  context: z.record(z.string(), z.unknown()),
  userMessage: z.string().optional(),
})

const actionResultSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('sent') }),
  z.object({ status: z.literal('steered') }),
  z.object({ status: z.literal('silent') }),
  z.object({ status: z.literal('failed'), message: z.string() }),
])


const usageSchema = z.object({
  inputTokens: z.number(), cacheReadTokens: z.number(), cacheWriteTokens: z.number(),
  outputTokens: z.number(), reasoningTokens: z.number(),
  stepsWithUsage: z.number(), stepsMissingUsage: z.number(),
})
const estimatedSchema = z.object({
  residentPerStep: z.number(), skillBody: z.number(), skillCarrySteps: z.number(), dslOutput: z.number(),
  resultRender: z.number(), renderCarrySteps: z.number(), actionMessages: z.number(), extraInput: z.number(), extraOutput: z.number(),
})
const dfxSummarySchema = z.object({
  sessionId: z.string(), renders: z.number(), renderSteps: z.number(), skillLoads: z.number(),
  validationFailures: z.number(), retrySteps: z.number(), actionFollowups: z.number(),
  actionSteers: z.number(), silentActions: z.number(), extraSteps: z.number(),
  turns: z.number(), steps: z.number(), measured: usageSchema, estimated: estimatedSchema,
})

/** Generated-equivalent Remote definition; the source is hand-maintained with this package. */
export const genuiRemote = createTypertRemoteInfo({
  package: REMOTE_PACKAGE,
  methods: {
    'genui/action': {
      service: 'genui',
      description: 'Route one rendered-surface action into the conversation as configured user input.',
      invocation: { kind: 'direct' },
      parameters: [
        sessionParameter,
        parameter('payload', actionPayloadSchema, 'dsh-genui-metered#GenuiActionPayload', {
          wire: 'payload',
          source: 'json',
          description: 'The renderer action with its bound context.',
        }),
      ],
      cancellation: { parameter: 'signal' },
      result: codec(actionResultSchema, 'dsh-genui-metered#GenuiActionResult'),
    },
    'genui/dfxSummary': {
      service: 'genui',
      description: 'Read the genui token and round-trip DFX summary of one session.',
      invocation: { kind: 'direct' },
      parameters: [
        parameter('sessionId', z.string().min(1), 'dsh-genui-metered#DfxSummary:sessionId', {
          wire: 'sessionId', source: 'json', description: 'Session whose DFX records are summarized.',
        }),
      ],
      cancellation: { parameter: 'signal' },
      result: codec(dfxSummarySchema, 'dsh-genui-metered#DfxSummary'),
    },
    'genui/dfxSessions': {
      service: 'genui',
      description: 'List sessions with persisted genui DFX records.',
      invocation: { kind: 'direct' },
      parameters: [],
      cancellation: { parameter: 'signal' },
      result: codec(z.array(z.object({ id: z.string(), archived: z.boolean() })), 'dsh-genui-metered#DfxSessions'),
    },
  },
}, z)

/** Host registry contribution for the same descriptors the Client mounts. */
export const HOST_TYPERT = {
  package: REMOTE_PACKAGE,
  face: 'host',
  schemas: [],
  model: { services: [], events: [], objects: [] },
  get invocations() { return genuiRemote.descriptors },
} satisfies TypertContribution

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** The session has no live agent to receive the action. */
    'genui/agent-unavailable': Record<string, never>
    /** The agent inbox rejected the action message. */
    'genui/action-failed': Record<string, never>
    /** DFX recording is disabled by config. */
    'genui/dfx-disabled': Record<string, never>
  }
}