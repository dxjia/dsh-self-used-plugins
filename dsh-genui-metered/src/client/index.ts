/** Browser registration for the genui tool view. */
import type { Context } from '@deepseek-ai/cordis'
import type { SessionIdOf } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-api-gateway/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-tool/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import { DfxPanel, type DfxInjected } from './DfxPanel.tsx'
import { GenuiCardNodeView, type GenuiCardInjected } from './GenuiCardNodeView.tsx'
import { GenuiLiveNodeView } from './GenuiLiveNodeView.tsx'
import { genuiCardDefinition } from './genui-card-node.ts'
import { genuiLiveDefinition } from './genui-live-node.ts'
import { GenuiToolRow } from './GenuiToolRow.tsx'
import { en, zh } from './locales.ts'
import { installStyles } from './styles.ts'
import { genuiRemote, type GenuiRemote } from '../remote.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** GenUI tool view labels. */
    genui: keyof typeof zh
  }
}

/** Required browser services: slots, locale, and the Remote gateway. */
export const inject = ['slots', 'locale', 'remote', 'uiConversation']

const NS = 'genui'

/**
 * Mount the genui Remote and register the genui_render tool view.
 * @param ctx - browser plugin context.
 */
export async function apply(ctx: Context): Promise<() => Promise<void>> {
  const unmountRemote = await ctx.remote.$mount(genuiRemote)
  const remote = ctx.get('remote.genui') as GenuiRemote | undefined
  if (remote === undefined) {
    await unmountRemote()
    throw new Error('a2ui-genui: mounted Remote namespace is unavailable')
  }
  try {
    installStyles(ctx)
    ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'a2ui-genui: copy')
    ctx.effect(() => ctx.slots.inject('tool.call.toolview', () =>
      ctx.slots.register({
        name: 'tool.call.toolview',
        key: 'genui_render',
        locale: NS,
      }, GenuiToolRow)), 'a2ui-genui: tool view')
    ctx.uiConversation.events.register(genuiCardDefinition)
    ctx.uiConversation.events.register(genuiLiveDefinition)
    const cardFace = (sessionId: SessionIdOf): GenuiCardInjected => ({
      onAction: async payload => {
        const result = await remote.action(sessionId, payload)
        return result.ok ? result.value : { status: 'failed', message: result.error.message }
      },
    })
    ctx.effect(() => ctx.slots.inject('conversation.chat.node', () =>
      ctx.slots.register({
        name: 'conversation.chat.node',
        key: 'genui-card',
        locale: NS,
        inject: cardFace,
      }, GenuiCardNodeView)), 'a2ui-genui: chat card node')
    ctx.effect(() => ctx.slots.inject('conversation.chat.node', () =>
      ctx.slots.register({
        name: 'conversation.chat.node',
        key: 'genui-live',
        locale: NS,
      }, GenuiLiveNodeView)), 'a2ui-genui: live card node')
    const t = ctx.locale.bind(NS)
    const dfxFace = (): DfxInjected => ({
      listSessions: async () => {
        const result = await remote.dfxSessions()
        return result.ok ? result.value : []
      },
      loadSummary: async sessionId => {
        const result = await remote.dfxSummary(sessionId)
        return result.ok ? result.value : { error: result.error.message }
      },
    })
    ctx.effect(() => ctx.slots.inject('settings.section', () =>
      ctx.slots.register({
        name: 'settings.section',
        id: 'a2ui-genui',
        order: 13,
        label: () => t('dfxTitle'),
        locale: NS,
        inject: dfxFace,
      }, DfxPanel)), 'a2ui-genui: DFX panel')
    return unmountRemote
  } catch (error) {
    await unmountRemote()
    throw error
  }
}