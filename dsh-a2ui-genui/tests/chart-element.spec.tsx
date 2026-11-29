// @vitest-environment jsdom
/** The chart view mounts vega-embed with the resolved spec. */
import { describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

const embed = vi.fn(async () => ({ view: { finalize: vi.fn() } }))
vi.mock('vega-embed', () => ({ default: embed }))

describe('VegaView', () => {
  it('embeds the spec with the requested height', async () => {
    const { VegaView } = await import('../src/client/chart/vega-view.tsx')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => {
      root.render(<VegaView spec={{ mark: 'bar', data: { values: [{ a: 1 }] } }} height={200} />)
    })
    expect(embed).toHaveBeenCalled()
    const specArg = embed.mock.calls[0]?.[1] as { mark?: string; height?: number }
    expect(specArg.mark).toBe('bar')
    expect(specArg.height).toBe(200)
    await act(async () => { root.unmount() })
    container.remove()
  })
})
