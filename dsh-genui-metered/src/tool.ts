/** The model-facing genui_render tool: one canonical surface per call. */
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import type { JsonValue } from '@deepseek-ai/dsh-util-values'
import type {} from '@deepseek-ai/dsh-tools'
import { appendPluginRecord } from '@deepseek-ai/dsh-session'
import { estimateContent } from '@deepseek-ai/dsh-token-meter/estimate'
import { GenuiCompiler, GenuiSpecError, type CompileLimits } from './compile.ts'
import { GENUI_RECORD_TYPE } from './record.ts'

/** Model-visible policy and usage contract; the resident token budget lives here. */
export const TOOL_DESCRIPTION =
  'Render an interactive UI view inline in the conversation when a visual or interactive presentation materially helps the answer: forms, comparisons, dashboards, status cards, pickers, charts, diagrams, and step-by-step visual explanations. Prefer the Chart component for numeric rankings, trends, and comparisons. Render needed figures as cards with inline SVG images, not ASCII art. Prefer plain text for most answers; never use UI for simple factual lookups. Load the a2ui-genui skill before first use. The user sees the rendered card at the call position; refer to it in prose instead of repeating its content as text.'

/** Bounds and failure budget resolved from plugin config. */
export interface GenuiToolLimits extends CompileLimits {
  readonly maxConsecutiveFailures: number
}

/**
 * Register genui_render on the calling scope's tool registry.
 * @param ctx - plugin context carrying the tools service.
 * @param limits - validated character, component, and failure bounds.
 * @param compiler - shared Express compiler.
 */
export function applyGenuiTool(ctx: Context, limits: GenuiToolLimits, compiler: GenuiCompiler): void {
  let consecutiveFailures = 0
  ctx.tools.register(defineTool({
    name: 'genui_render',
    description: TOOL_DESCRIPTION,
    parameters: {
      express: {
        type: 'string',
        required: true,
        description: 'Complete A2UI Express DSL program for one surface, e.g. root = Card(Column([Text("Hi")])). Load the a2ui-genui skill for the grammar and component signatures.',
      },
      title: { type: 'string', description: 'Short card label shown above the view.' },
      surfaceId: {
        type: 'string',
        description: 'Optional surface identifier (letters, digits, underscores). Omit when the program contains a surface(...) directive.',
      },
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          surfaceId: { type: 'string', required: true },
          catalogId: { type: 'string', required: true },
          componentCount: { type: 'integer', required: true },
          title: { type: 'string' },
          messages: { type: 'json', required: true, description: 'Validated v1.0 agent-to-renderer wire messages for programmatic consumers.' },
        },
        additionalProperties: false,
      },
      render: (_args, value) => [{
        type: 'text',
        text: `Rendered UI surface "${value.surfaceId}" (${String(value.componentCount)} components)${value.title !== undefined ? ` titled "${value.title}"` : ''}. It is visible to the user inline; refer to it in prose instead of repeating its content.`,
      }],
      presentationMeta: (args, value) => ({
        version: '1.0',
        surfaceId: value.surfaceId,
        catalogId: value.catalogId,
        messages: value.messages,
        title: value.title ?? null,
        express: args.express,
      }),
    },
    async execute(args, exec) {
      exec.signal.throwIfAborted()
      try {
        const compiled = compiler.compile(args.express, args.surfaceId, limits)
        consecutiveFailures = 0
        const messages = JSON.parse(JSON.stringify(compiled.messages)) as JsonValue
        const messagesArray = messages as unknown[]
        if (exec.agent !== undefined) {
          try {
            appendPluginRecord(exec.agent.session, GENUI_RECORD_TYPE, {
              callId: exec.callId,
              meta: { version: '1.0', surfaceId: compiled.surfaceId, catalogId: compiled.catalogId, messages: messagesArray, title: args.title ?? null, express: args.express },
              dslTokens: estimateContent([{ type: 'text', text: args.express }]),
            })
          } catch (error) {
            ctx.logger.warn('a2ui-genui: surface record append failed; the card may not replay: ' + String(error))
          }
        }
        return {
          surfaceId: compiled.surfaceId,
          catalogId: compiled.catalogId,
          componentCount: compiled.componentCount,
          ...(args.title !== undefined ? { title: args.title } : {}),
          messages,
        }
      } catch (error) {
        if (error instanceof GenuiSpecError) {
          consecutiveFailures += 1
          if (exec.agent !== undefined && exec.parent !== undefined) {
            try {
              appendPluginRecord(exec.agent.session, GENUI_RECORD_TYPE, { callId: exec.callId, error: 'GENUI_INVALID_SPEC' })
            } catch (recordError) {
              ctx.logger.warn('a2ui-genui: failure record append failed: ' + String(recordError))
            }
          }
          if (consecutiveFailures >= limits.maxConsecutiveFailures) {
            throw new GenuiSpecError(`${error.message} Repeated failures: stop retrying and answer in plain text instead.`, { cause: error })
          }
        }
        throw error
      }
    },
  }))
}