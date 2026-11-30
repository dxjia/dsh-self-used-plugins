// @vitest-environment jsdom
/** Zoom affordance opens a floating enlarged dialog. */
import { describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { GenuiCardSurface } from '../src/client/GenuiCardSurface.tsx'

const meta = { version: '1.0', surfaceId: 's', catalogId: 'c', messages: [{ version: '1.0', createSurface: { surfaceId: 's', catalogId: 'c', components: [] } }], title: 'Demo' }
const t = (key: string): string => key

describe('export menu', () => {
  it('opens the menu, exports JSON through the picker, and disables Express without source', async () => {
    const { GenuiCardSurface } = await import('../src/client/GenuiCardSurface.tsx')
    const write = vi.fn(async () => {})
    const picker = vi.fn(async () => ({ createWritable: async () => ({ write, close: async () => {} }) }))
    ;(window as unknown as { showSaveFilePicker: unknown }).showSaveFilePicker = picker
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const legacy = { ...meta, express: undefined }
    await act(async () => { root.render(<GenuiCardSurface meta={legacy as never} onAction={() => {}} t={t} />) })
    const trigger = container.querySelector('.dsh-genui-metered-card__export') as HTMLButtonElement
    await act(async () => { trigger.click() })
    const items = [...container.querySelectorAll('.dsh-genui-metered-card__menu-item')] as HTMLButtonElement[]
    expect(items).toHaveLength(3)
    expect(items[0]?.disabled).toBe(true)
    await act(async () => { items[1]?.click() })
    await act(async () => {})
    expect(picker).toHaveBeenCalled()
    expect(String(write.mock.calls.length)).not.toBe('0')
    delete (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker
    await act(async () => { root.unmount() })
    container.remove()
  })
})

describe('zoom affordance', () => {
  it('opens an enlarged dialog and closes it via the close button', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(<GenuiCardSurface meta={meta} onAction={() => {}} t={t} />) })
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
    const zoom = container.querySelector('.dsh-genui-metered-card__zoom')
    expect(zoom).not.toBeNull()
    await act(async () => { (zoom as HTMLButtonElement).click() })
    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull()
    expect(document.body.querySelector('.dsh-genui-metered-zoom__title')?.textContent).toBe('Demo')
    // zooming is an overlay: the inline card must stay exactly as it was
    expect(container.querySelector('.dsh-genui-metered-card__surface')).not.toBeNull()
    const close = document.body.querySelector('.dsh-genui-metered-zoom__close') as HTMLButtonElement
    await act(async () => { close.click() })
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
    await act(async () => { root.unmount() })
    container.remove()
  })
})