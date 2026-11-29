// @vitest-environment jsdom
/** PNG export must capture the surface only, never the card chrome. */
import { describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

const toPng = vi.fn(async () => 'data:image/png;base64,AAA')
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

describe('png export scope', () => {
  it('captures the surface element, not the card title or toggle', async () => {
    const { GenuiCardSurface } = await import('../src/client/GenuiCardSurface.tsx')
    const write = vi.fn(async () => {})
    const picker = vi.fn(async () => ({ createWritable: async () => ({ write, close: async () => {} }) }))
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
    expect(toPng).toHaveBeenCalled()
    const captured = toPng.mock.calls[0]?.[0] as HTMLElement
    expect(captured.querySelector('.dsh-genui-metered-card__title')).toBeNull()
    expect(captured.querySelector('.dsh-genui-metered-card__toggle')).toBeNull()
    expect(write).toHaveBeenCalled()
    delete (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker
    await act(async () => { root.unmount() })
    container.remove()
  })
})
