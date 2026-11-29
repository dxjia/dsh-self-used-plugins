// @vitest-environment jsdom
/** Async-embed race: a tab switch fires renderChart twice; the latest generation must win. */
import { expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

let resolveEmbed: (() => void) | undefined
let pending = 0
const embed = vi.fn(async (container: HTMLElement) => {
  pending += 1
  await new Promise<void>(resolve => { resolveEmbed = resolve })
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('data-gen', String(pending))
  container.append(svg)
  return { view: { finalize: vi.fn() } }
})
vi.mock('vega-embed', () => ({ default: embed }))

it('keeps the latest async embed after a rapid tab switch', async () => {
  const { readFileSync } = await import('node:fs')
  const { join } = await import('node:path')
  const meta = JSON.parse(readFileSync(join(import.meta.dirname, '../output/real-meta-a877.json'), 'utf8'))
  const { SurfaceHost } = await import('../src/client/SurfaceHost.tsx')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => { root.render(<SurfaceHost meta={meta} onAction={() => {}} />) })
  await act(async () => { await new Promise(r => setTimeout(r, 50)) })
  // Initial chart embed is pending (async). Switch tabs before it resolves.
  const buttons = [...container.querySelectorAll('[role="tab"]')] as HTMLElement[]
  await act(async () => { buttons[1]?.click() })
  await act(async () => { await new Promise(r => setTimeout(r, 50)) })
  // Release every pending embed; stale generations must finalize and not write.
  while (resolveEmbed !== undefined) {
    const release = resolveEmbed
    resolveEmbed = undefined
    await act(async () => { release(); await new Promise(r => setTimeout(r, 20)) })
  }
  const chart = container.querySelector('dsh-genui-vega-chart')
  const svgs = chart ? [...chart.querySelectorAll('svg')] : []
  expect(svgs.length).toBe(1)
  await act(async () => { root.unmount() })
  container.remove()
}, 60000)
