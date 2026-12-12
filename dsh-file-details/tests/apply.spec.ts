import { describe, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { apply } from '../src/client/index.ts'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement: h } = await import('react')
  const Icon = (): ReturnType<typeof h> => h('svg')
  return {
    FileTypeIcon: Icon,
    GuideArtworkFiles: Icon,
    IconBrowseOutlineRegular: Icon,
    Tooltip: ({ children }: { children?: unknown }): unknown => children,
    classifyFileType: (): string => 'other',
    IconChevronLeftOutlineRegular: Icon,
    IconEyeOffOutlineRegular: Icon,
    IconEyeOutlineRegular: Icon,
    IconFolderCloseRegular: Icon,
    IconRefreshOutlineRegular: Icon,
  }
})

interface Recorded {
  readonly tabs: { id?: string; kind?: string; keepMounted?: boolean; guide?: { id: string; commandId?: string }[] }[]
  readonly bodies: {
    name?: string
    key?: string
    id?: string
    locale?: string
    inject?: () => unknown
  }[]
  readonly locales: { ns: string; dicts: Record<string, unknown> }[]
  readonly shortcuts: { id?: string; resolve?: () => unknown }[]
  readonly opened: string[]
  mounted: number
}

interface Harness {
  readonly ctx: Context
  readonly recorded: Recorded
  /** The on-screen Session the shortcut command reads. */
  session: string | undefined
  /** Whether the mounted namespace lookup succeeds. */
  namespace: boolean
}

function harness(): Harness {
  const recorded: Recorded = { tabs: [], bodies: [], locales: [], shortcuts: [], opened: [], mounted: 0 }
  const state = { session: 'session-1' as string | undefined, namespace: true }
  const ctx = {
    effect(fn: () => unknown) {
      const value = fn()
      return typeof value === 'function' ? value as () => void : () => {}
    },
    locale: {
      register(ns: string, dicts: Record<string, unknown>) {
        recorded.locales.push({ ns, dicts })
        return () => {}
      },
      bind: () => (key: string) => key,
    },
    sidebarRightTabs: {
      register(definition: unknown) {
        recorded.tabs.push(definition as Recorded['tabs'][number])
        return () => {}
      },
    },
    slots: {
      inject(_name: string, contribute: () => () => void) { return contribute() },
      register(options: unknown) {
        recorded.bodies.push(options as Recorded['bodies'][number])
        return () => {}
      },
    },
    remote: {
      async $mount() {
        recorded.mounted += 1
        return async () => { recorded.mounted -= 1 }
      },
    },
    get: (name: string) => (name === 'remote.fileDetails' && state.namespace
      ? { list: async () => ({ ok: false, error: { code: 'file-details/io-failed', message: 'no' } }) }
      : undefined),
    sidebarRight: {
      mounted: { getSnapshot: () => state.session },
      openTab(kind: string) { recorded.opened.push(kind) },
    },
    inject(_services: string[], run: (child: unknown) => void) {
      const child = {
        ...ctx,
        shortcuts: {
          register(command: unknown) {
            recorded.shortcuts.push(command as Recorded['shortcuts'][number])
            return () => {}
          },
        },
      }
      run(child)
    },
  }
  return {
    ctx: ctx as unknown as Context,
    recorded,
    get session() { return state.session },
    set session(value) { state.session = value },
    get namespace() { return state.namespace },
    set namespace(value) { state.namespace = value },
  }
}

describe('file details browser registration', () => {
  it('registers the tab type, its guide entry, its body, and its copy', async () => {
    const harnessed = harness()
    const dispose = await apply(harnessed.ctx)
    const { recorded } = harnessed
    expect(recorded.tabs[0]).toMatchObject({ id: 'dsh-file-details', kind: 'file-details', keepMounted: true })
    expect(recorded.tabs[0]?.guide?.[0]?.id).toBe('details')
    expect(recorded.tabs[0]?.guide?.[0]?.commandId).toBe('fileDetails.open')
    expect(recorded.bodies[0]).toMatchObject({
      name: 'sidebar.right.pane.tab',
      key: 'dsh-file-details',
      locale: 'fileDetails',
    })
    // The doorway in the built-in Files page header.
    expect(recorded.bodies[1]).toMatchObject({
      name: 'sidebar.right.tab.files.actions',
      id: 'file-details',
      locale: 'fileDetails',
    })
    expect(recorded.locales[0]?.ns).toBe('fileDetails')
    expect(recorded.locales[0]?.dicts).toHaveProperty('zh')
    expect(recorded.locales[0]?.dicts).toHaveProperty('en')
    expect(recorded.mounted).toBe(1)
    await dispose()
    expect(recorded.mounted).toBe(0)
  })

  it('opens the page from the Files header entry', async () => {
    const harnessed = harness()
    await apply(harnessed.ctx)
    const face = harnessed.recorded.bodies[1]?.inject?.() as { open: () => void } | undefined
    face?.open()
    expect(harnessed.recorded.opened).toEqual(['file-details'])
  })

  it('opens the page from its shortcut only while a Session is on screen', async () => {
    const harnessed = harness()
    await apply(harnessed.ctx)
    const command = harnessed.recorded.shortcuts[0]
    expect(command?.id).toBe('fileDetails.open')
    const handled = command?.resolve?.() as { status: string; run?: () => void }
    expect(handled.status).toBe('handled')
    handled.run?.()
    expect(harnessed.recorded.opened).toEqual(['file-details'])
    harnessed.session = undefined
    expect(command?.resolve?.()).toMatchObject({ status: 'blocked' })
  })

  it('unmounts the namespace when the Remote lookup is unavailable', async () => {
    const harnessed = harness()
    harnessed.namespace = false
    await expect(apply(harnessed.ctx)).rejects.toThrow('mounted Remote namespace is unavailable')
    expect(harnessed.recorded.mounted).toBe(0)
  })
})
