/** Host entry: on-demand A2UI generative UI for DeepSeek Harness. */
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-skill'
import type {} from '@deepseek-ai/dsh-system-prompt'
import type {} from '@deepseek-ai/dsh-tools'
import { GenuiCompiler } from './compile.ts'
import { DfxRecorder } from './dfx.ts'
import { GUIDANCE_SECTION } from './guidance.ts'
import GenuiService from './service.ts'
import { applyGenuiTool } from './tool.ts'
import { A2UI_SKILL_CONTENT, A2UI_SKILL_DESCRIPTION, A2UI_SKILL_NAME, A2UI_SKILL_WHEN_TO_USE } from './skill-content.ts'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'a2ui-genui'

/** Services required by the host half. */
export const inject = ['tools', 'skills', 'systemPrompt']

/** Resident guidance; the full DSL contract loads on demand through the skill. */
export { GUIDANCE_SECTION } from './guidance.ts'

/** Plugin config: enablement, prompt policy, interaction routing, and bounds. */
export interface Config {
  /** Register the tool, skill, and guidance. Defaults to true. */
  enabled?: boolean
  /** Resident guidance section plus on-demand skill, or tool description only. Defaults to 'section+skill'. */
  promptPolicy?: 'section+skill' | 'tool-only'
  /** How UI actions re-enter the conversation. Defaults to 'followup'. */
  interaction?: 'followup' | 'steer' | 'silent'
  /** Upper bound on one express argument, in characters. Defaults to 8000. */
  maxDslChars?: number
  /** Upper bound on components in one surface. Defaults to 64. */
  maxComponents?: number
  /** Consecutive invalid-spec failures before the tool advises a text fallback. Defaults to 2. */
  maxConsecutiveFailures?: number
  /** Record token and round-trip DFX. Defaults to true. */
  dfxEnabled?: boolean
  /** Show the DFX settings panel. Defaults to true. */
  dfxPanel?: boolean
}

export const Config: z<Config> = z.object({
  enabled: z.boolean().default(true),
  promptPolicy: z.union(['section+skill', 'tool-only'] as const).default('section+skill'),
  interaction: z.union(['followup', 'steer', 'silent'] as const).default('followup'),
  maxDslChars: z.number().default(8000),
  maxComponents: z.number().default(64),
  maxConsecutiveFailures: z.number().default(2),
  dfxEnabled: z.boolean().default(true),
  dfxPanel: z.boolean().default(true),
})

/** Complete config after schemastery applies every field default. */
type ResolvedConfig = Required<Config>

/** Configured bounds must be positive integers. */
function assertPositiveInteger(name: string, value: number): void {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`a2ui-genui: ${name} must be a positive integer`)
  }
}

/**
 * Register the genui tool, the on-demand skill, and the resident guidance.
 * @param ctx - plugin context carrying tools, skills, and systemPrompt.
 * @param config - validated plugin config with defaults applied.
 */
export function apply(ctx: Context, config: Config): void {
  const resolved = config as ResolvedConfig
  assertPositiveInteger('maxDslChars', resolved.maxDslChars)
  assertPositiveInteger('maxComponents', resolved.maxComponents)
  assertPositiveInteger('maxConsecutiveFailures', resolved.maxConsecutiveFailures)
  if (!resolved.enabled) return
  const compiler = new GenuiCompiler()
  applyGenuiTool(ctx, resolved, compiler)
  const recorder = resolved.dfxEnabled ? new DfxRecorder() : undefined
  recorder?.install(ctx)
  ctx.plugin(GenuiService, { interaction: resolved.interaction, recorder })
  ctx.effect(() => ctx.skills.register({
    source: 'runtime',
    name: A2UI_SKILL_NAME,
    description: A2UI_SKILL_DESCRIPTION,
    whenToUse: A2UI_SKILL_WHEN_TO_USE,
    content: A2UI_SKILL_CONTENT,
  }), 'a2ui-genui: skill')
  if (resolved.promptPolicy === 'section+skill') {
    ctx.effect(() => ctx.systemPrompt.section({
      name: 'a2ui-genui:guidance',
      order: 90,
      text: GUIDANCE_SECTION,
      interpolate: false,
    }), 'a2ui-genui: guidance')
  }
}
