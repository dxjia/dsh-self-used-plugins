// @vitest-environment jsdom
/** Zoom affordance opens a floating enlarged dialog. */
import { describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { GenuiCardSurface } from '../src/client/GenuiCardSurface.tsx'

const meta = { version: '1.0', surfaceId: 's', catalogId: 'c', messages: [{ version: '1.0', createSurface: { surfaceId: 's', catalogId: 'c', components: [] } }], title: 'Demo' }
const t = (key: string): string => key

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
    const close = document.body.querySelector('.dsh-genui-metered-zoom__close') as HTMLButtonElement
    await act(async () => { close.click() })
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
    await act(async () => { root.unmount() })
    container.remove()
  })
})
