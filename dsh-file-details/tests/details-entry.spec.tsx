import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { DetailsEntry, type DetailsEntryProps } from '../src/client/DetailsEntry.tsx'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement: h } = await import('react')
  return {
    IconBrowseOutlineRegular: (): ReturnType<typeof h> => h('svg', { 'data-icon': 'browse' }),
    Tooltip: ({ children }: { children?: unknown }): unknown => children,
  }
})

const t = ((key: string): string => (key === 'entry.open' ? 'Open file details' : key)) as unknown as DetailsEntryProps['t']

describe('Files header entry', () => {
  it('draws one labelled icon button that opens the page', () => {
    const html = renderToStaticMarkup(createElement(DetailsEntry, {
      open: () => {},
      t,
    } as unknown as DetailsEntryProps))
    expect(html).toContain('data-file-details-entry')
    expect(html).toContain('aria-label="Open file details"')
    expect(html).toContain('data-icon="browse"')
  })
})
