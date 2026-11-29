// @vitest-environment jsdom
/** Regression: charts in non-initial tabs render after a tab switch. */
import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { SurfaceHost } from '../src/client/SurfaceHost.tsx'

if (typeof CSSStyleSheet !== 'undefined' && CSSStyleSheet.prototype.replaceSync === undefined) {
  CSSStyleSheet.prototype.replaceSync = function replaceSync(): void {}
}

it('renders the chart of a non-initial tab after switching tabs', async () => {
  const meta = JSON.parse(readFileSync(join(import.meta.dirname, '../output/real-meta-a877.json'), 'utf8'))
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => { root.render(<SurfaceHost meta={meta} onAction={() => {}} />) })
  await act(async () => { await new Promise(r => setTimeout(r, 300)) })
  expect(container.querySelectorAll('svg').length).toBeGreaterThan(0)
  const buttons = [...container.querySelectorAll('[role="tab"]')] as HTMLElement[]
  await act(async () => { buttons[1]?.click() })
  await act(async () => { await new Promise(r => setTimeout(r, 400)) })
  expect(buttons[1]?.getAttribute('aria-selected')).toBe('true')
  const chart = container.querySelector('dsh-genui-vega-chart')
  expect(chart).not.toBeNull()
  expect(chart?.querySelector('svg')).not.toBeNull()
  expect(chart?.querySelector('.chart-fallback')).toBeNull()
  await act(async () => { root.unmount() })
  container.remove()
}, 60000)
