import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { FileDetailEntry } from '../src/remote.ts'
import { DetailsView, type DetailsViewProps } from '../src/client/DetailsView.tsx'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement: h } = await import('react')
  const Icon = (): ReturnType<typeof h> => h('svg', { 'data-icon': 'glyph' })
  return {
    FileTypeIcon: (): ReturnType<typeof h> => h('svg', { 'data-icon': 'file' }),
    classifyFileType: (): string => 'other',
    IconChevronLeftOutlineRegular: Icon,
    IconChevronRightOutlineRegular: (): ReturnType<typeof h> => h('svg', { 'data-icon': 'chevron' }),
    IconEyeOffOutlineRegular: Icon,
    IconEyeOutlineRegular: Icon,
    IconFolderCloseRegular: Icon,
    IconRefreshOutlineRegular: Icon,
  }
})

const dict: Record<string, string> = {
  'table.label': 'File list',
  'column.name': 'Name',
  'column.size': 'Size',
  'column.modified': 'Modified',
  'column.type': 'Type',
  'sort.hint': 'Click a column header to sort',
  'action.up': 'Parent directory',
  'action.refresh': 'Refresh',
  'action.showHidden': 'Show hidden entries',
  'action.hideHidden': 'Hide hidden entries',
  'state.loading': 'Loading…',
  'state.empty': 'Empty directory',
  'state.emptyHidden': 'Only hidden entries',
  'state.truncated': 'Too many entries; only part is shown.',
  'state.failed': 'Could not read: {message}',
  'state.retry': 'Retry',
  'type.directory': 'Folder',
  'type.other': 'Other',
  'type.none': '—',
}

const t = ((key: string, params?: Record<string, string>): string => {
  const template = dict[key] ?? key
  return template.replace('{message}', params?.message ?? '')
}) as unknown as DetailsViewProps['t']

const now = new Date(2026, 5, 15, 12, 0, 0).getTime()

const entry = (name: string, patch: Partial<FileDetailEntry> = {}): FileDetailEntry =>
  ({ name, type: 'file', ...patch })

function render(overrides: Partial<DetailsViewProps> = {}): string {
  const props: DetailsViewProps = {
    root: '/home/me/project',
    path: '',
    state: { status: 'ready', entries: [], truncated: false },
    sort: { key: 'name', descending: false },
    showHidden: false,
    now,
    t,
    onNavigate: () => {},
    onRefresh: () => {},
    onToggleHidden: () => {},
    onSort: () => {},
    onOpen: () => {},
    rowTriggerProps: () => undefined,
    ...overrides,
  }
  return renderToStaticMarkup(createElement(DetailsView, props))
}

describe('file details view', () => {
  it('draws the column row and one row per entry', () => {
    const html = render({
      state: {
        status: 'ready',
        truncated: false,
        entries: [
          entry('src', { type: 'directory' }),
          entry('index.ts', { size: 1536, mtimeMs: new Date(2026, 5, 15, 10, 30, 0).getTime() }),
          entry('logo.png', { size: 2048, mtimeMs: new Date(2025, 0, 2, 10, 30, 0).getTime() }),
        ],
      },
    })
    for (const header of ['Name', 'Size', 'Modified', 'Type']) expect(html).toContain(header)
    expect(html).toContain('data-file-details')
    expect(html).toContain('index.ts')
    expect(html).toContain('1.5 KB')
    expect(html).toContain('2 KB')
    expect(html).toContain('06-15 10:30')
    expect(html).toContain('2025-01-02')
    expect(html).toContain('TS')
    expect(html).toContain('PNG')
    expect(html).toContain('Folder')
    expect(html).toContain('data-file-details-row="directory"')
    // A directory row shows the drill-in glyph; a file row does not.
    expect(html).toContain('data-icon="chevron"')
    expect(html.split('data-file-details-row="file"')[0]?.includes('data-icon="chevron"')).toBe(true)
  })

  it('hides dot entries until they are shown', () => {
    const state = { status: 'ready' as const, truncated: false, entries: [entry('.env'), entry('main.ts')] }
    expect(render({ state })).not.toContain('.env')
    expect(render({ state, showHidden: true })).toContain('.env')
  })

  it('orders rows by the active column and marks its header', () => {
    const state = {
      status: 'ready' as const,
      truncated: false,
      entries: [entry('small.bin', { size: 10 }), entry('large.bin', { size: 999_999 })],
    }
    const html = render({ state, sort: { key: 'size', descending: true } })
    expect(html.indexOf('large.bin')).toBeLessThan(html.indexOf('small.bin'))
    expect(html).toContain('data-sort-active')
    expect(html).toContain('data-sort-direction="descending"')
  })

  it('reports loading, failure, empty, and cut listings', () => {
    expect(render({ state: { status: 'loading' } })).toContain('Loading…')
    const failed = render({ state: { status: 'failed', message: 'boom' } })
    expect(failed).toContain('Could not read: boom')
    expect(failed).toContain('Retry')
    expect(render({ state: { status: 'ready', entries: [] } })).toContain('Empty directory')
    expect(render({ state: { status: 'ready', entries: [entry('.only')] } })).toContain('Only hidden entries')
    expect(render({ state: { status: 'ready', truncated: true, entries: [entry('a.txt')] } }))
      .toContain('Too many entries')
  })

  it('draws one page of a large listing until the list scrolls', () => {
    const entries = Array.from({ length: 500 }, (_, index) => entry(`file-${String(index).padStart(4, '0')}.ts`))
    const html = render({ state: { status: 'ready', entries } })
    const rows = html.split('data-file-details-row=').length - 1
    expect(rows).toBe(200)
    expect(html).toContain('file-0000.ts')
    expect(html).not.toContain('file-0499.ts')
  })

  it('keeps the rows drawn while a reread is in flight', () => {
    const html = render({ state: { status: 'ready', entries: [entry('a.txt')], refreshing: true } })
    expect(html).toContain('a.txt')
    expect(html).toContain('data-refreshing')
    expect(html).toContain('aria-busy="true"')
    expect(html).not.toContain('Loading…')
  })

  it('draws the breadcrumb from the workspace root', () => {
    const html = render({
      path: 'src/client',
      state: { status: 'ready', entries: [] },
    })
    expect(html).toContain('title="/home/me/project"')
    expect(html).toContain('project')
    expect(html).toContain('client')
    expect(html).toContain('project')
  })
})
