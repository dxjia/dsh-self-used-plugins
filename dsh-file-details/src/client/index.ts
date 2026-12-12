/**
 * Browser half of the file-details view: mounts the `fileDetails` Remote
 * namespace, registers the `file-details` tab type (its guide entry, its
 * shortcut, and its page body), and hands the body one listing callback.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { ShortcutCommandId } from '@deepseek-ai/dsh-client-shortcuts/client'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-context-menu/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-session/types'
import { GuideArtworkFiles } from '@deepseek-ai/dsh-client-ui-primitives'
import { fileDetailsRemote, type FileDetailsRemote } from '../remote.ts'
import { DetailsBody } from './DetailsBody.tsx'
import { DetailsEntry, type DetailsEntryInjected } from './DetailsEntry.tsx'
import { detailsFace, type DetailsInjected } from './face.ts'
import { en, zh } from './locales.ts'
import { installStyles } from './styles.ts'
import { watchDirectory } from './watch.ts'

/** This package's copy namespace. */
const NS = 'fileDetails'

/** The page type discriminator this plugin owns. */
export const KIND = 'file-details'

/** This implementation's identity in the tab system, and the key its body registers under. */
export const ID = 'dsh-file-details'

/** Required browser services: the tab registry, the column controller, Remote, and copy. */
export const inject = ['slots', 'locale', 'remote', 'remote.workspaceFiles', 'sidebarRightTabs', 'sidebarRight']

/**
 * Register the tab type and its page, and mount the Remote namespace.
 * @param ctx - client root context carrying the registry, the slots, and the Remote face.
 * @returns the mounted namespace's disposer, run when the plugin unloads.
 */
export async function apply(ctx: Context): Promise<() => Promise<void>> {
  const unmountRemote = await ctx.remote.$mount(fileDetailsRemote)
  const remote = ctx.get('remote.fileDetails') as FileDetailsRemote | undefined
  if (remote === undefined) {
    await unmountRemote()
    throw new Error('file-details: mounted Remote namespace is unavailable')
  }
  try {
    installStyles(ctx)
    ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'file-details: copy')
    const t = ctx.locale.bind(NS)
    const watch = watchDirectory(ctx.remote)
    const face = (): DetailsInjected => detailsFace(remote, watch)
    const entryFace = (): DetailsEntryInjected => ({ open: () => { ctx.sidebarRight.openTab(KIND) } })

    ctx.effect(() => ctx.sidebarRightTabs.register({
      id: ID,
      kind: KIND,
      // A visited page keeps its directory and ordering while the tab is hidden.
      keepMounted: true,
      title: () => t('type.label'),
      guide: [{
        id: 'details',
        order: 11,
        title: () => t('guide.title'),
        description: () => t('guide.description'),
        icon: GuideArtworkFiles,
        commandId: 'fileDetails.open' as ShortcutCommandId,
      }],
    }), 'file-details: tab type')

    ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
      name: 'sidebar.right.pane.tab',
      key: ID,
      locale: NS,
      inject: face,
    }, DetailsBody)), 'file-details: page body')

    ctx.effect(() => ctx.slots.inject('sidebar.right.tab.files.actions', () => ctx.slots.register({
      name: 'sidebar.right.tab.files.actions',
      id: 'file-details',
      locale: NS,
      inject: entryFace,
    }, DetailsEntry)), 'file-details: Files header entry')

    ctx.inject(['shortcuts'], (ctx) => {
      ctx.effect(() => ctx.shortcuts.register({
        id: 'fileDetails.open' as ShortcutCommandId,
        label: () => t('shortcut.label'),
        aliases: ['file details', 'open file details', '文件详情'],
        defaults: {
          'desktop:macos': { code: 'KeyD', modifiers: ['primary', 'alt'] },
          'desktop:windows': { code: 'KeyD', modifiers: ['primary', 'alt'] },
          'desktop:linux': { code: 'KeyD', modifiers: ['primary', 'alt'] },
          'web:macos': { code: 'KeyD', modifiers: ['primary', 'alt'] },
          'web:windows': { code: 'KeyD', modifiers: ['primary', 'alt'] },
        },
        regions: ['page', 'editable', 'terminal'],
        modals: [],
        resolve: () => {
          if (ctx.sidebarRight.mounted.getSnapshot() === undefined) {
            return { status: 'blocked', reason: t('shortcut.noSession') }
          }
          return {
            status: 'handled',
            run: () => { ctx.sidebarRight.openTab(KIND) },
          }
        },
      }), 'file-details: shortcut')
    })

    return unmountRemote
  } catch (error) {
    await unmountRemote()
    throw error
  }
}
