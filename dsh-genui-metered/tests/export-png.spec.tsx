// @vitest-environment jsdom
/** PNG export: surface-only capture, temporary padding, and style restoration. */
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

async function mountAndExportPng(): Promise<{ captured: HTMLElement; paddedDuringCapture: string; restoredAfter: string; background: unknown }> {
  const { GenuiCardSurface } = await import('../src/client/GenuiCardSurface.tsx')
  const picker = vi.fn(async () => ({ createWritable: async () => ({ write: async () => {}, close: async () => {} }) }))
  ;(window as unknown as { showSaveFilePicker: unknown }).showSaveFilePicker = picker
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
  // The mock runs while padding is applied, so read it back from the call args.
  const paddedDuringCapture = String(paddedSnapshot)
  const restoredAfter = captured.style.padding
  const background = (toPng.mock.calls[0]?.[1] as { backgroundColor?: unknown } | undefined)?.backgroundColor
  delete (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker
  await act(async () => { root.unmount() })
  container.remove()
  return { captured, paddedDuringCapture, restoredAfter, background }
}

/** Captured during the mocked toPng call to inspect the in-flight padding. */
let paddedSnapshot = ''

describe('png export scope', () => {
  it('captures only the surface, pads it while capturing, then restores the style', async () => {
    toPng.mockImplementationOnce(async (node: HTMLElement) => {
      paddedSnapshot = node.style.padding
      return 'data:image/png;base64,AAA'
    })
    const { captured, paddedDuringCapture, restoredAfter, background } = await mountAndExportPng()
    expect(captured.querySelector('.dsh-genui-metered-card__title')).toBeNull()
    expect(captured.querySelector('.dsh-genui-metered-card__toggle')).toBeNull()
    expect(paddedDuringCapture).toBe('16px')
    expect(restoredAfter).toBe('')
    expect(typeof background).toBe('string')
    expect(String(background).length).toBeGreaterThan(0)
  })
})
