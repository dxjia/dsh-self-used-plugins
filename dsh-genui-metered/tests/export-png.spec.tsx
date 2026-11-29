// @vitest-environment jsdom
/** PNG export: surface-only capture that never mutates the live card. */
import { describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

const toPng = vi.fn(async (_node: HTMLElement, _options?: Record<string, unknown>) => 'data:image/png;base64,AAA')
vi.mock('html-to-image', () => ({ toPng }))

const meta = {
  version: '1.0',
  surfaceId: 's',
  catalogId: 'c',
  messages: [{ version: '1.0', createSurface: { surfaceId: 's', catalogId: 'c', components: [] } }],
  title: 'Demo',
  express: 'root = Text("x")',
}
const t = (key: string): string => key

/** Style snapshot taken while the mocked capture runs. */
let styleDuringCapture = ''

describe('png export', () => {
  it('captures the surface without touching its live styles', async () => {
    toPng.mockImplementationOnce(async (node: HTMLElement) => {
      styleDuringCapture = node.style.cssText
      return 'data:image/png;base64,AAA'
    })
    const write = vi.fn(async () => {})
    const picker = vi.fn(async () => ({ createWritable: async () => ({ write, close: async () => {} }) }))
    ;(window as unknown as { showSaveFilePicker: unknown }).showSaveFilePicker = picker
    const { GenuiCardSurface } = await import('../src/client/GenuiCardSurface.tsx')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(<GenuiCardSurface meta={meta as never} onAction={() => {}} t={t} />) })
    const trigger = container.querySelector('.dsh-genui-metered-card__export') as HTMLButtonElement
    await act(async () => { trigger.click() })
    const items = [...container.querySelectorAll('.dsh-genui-metered-card__menu-item')] as HTMLButtonElement[]
    await act(async () => { items[2]?.click() })
    await act(async () => { await new Promise(r => setTimeout(r, 50)) })

    const captured = toPng.mock.calls[0]?.[0] as unknown as HTMLElement
    // the surface is captured, never the card chrome
    expect(captured.querySelector('.dsh-genui-metered-card__title')).toBeNull()
    expect(captured.querySelector('.dsh-genui-metered-card__toggle')).toBeNull()
    // no live style mutation at any point: that is what caused the flicker
    expect(styleDuringCapture).toBe('')
    expect(captured.style.cssText).toBe('')
    // background is resolved from the page rather than left transparent
    const background = (toPng.mock.calls[0]?.[1] as { backgroundColor?: unknown } | undefined)?.backgroundColor
    expect(typeof background).toBe('string')
    expect(String(background).length).toBeGreaterThan(0)
    expect(write).toHaveBeenCalled()

    delete (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker
    await act(async () => { root.unmount() })
    container.remove()
  })
})
