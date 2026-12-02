// @vitest-environment jsdom
/** Card skeleton: a shimmer placeholder dwells, then the surface cross-fades in. */
import { describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { GenuiCardSurface } from '../src/client/GenuiCardSurface.tsx'
import { GenuiCompiler } from '../src/compile.ts'

const compiled = new GenuiCompiler().compile('root = Card(Column([Text("hello")]))', 's', { maxDslChars: 8000, maxComponents: 64 })
const meta = { version: '1.0', surfaceId: compiled.surfaceId, catalogId: compiled.catalogId, messages: JSON.parse(JSON.stringify(compiled.messages)), title: 'Form' }
const t = (key: string): string => key

describe('card skeleton', () => {
  it('dwells on a skeleton before revealing the surface', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(<GenuiCardSurface meta={meta} onAction={() => {}} t={t} />) })

    // Before the dwell the surface is not revealed and a skeleton overlay is up.
    expect(container.querySelector('.dsh-genui-metered-card__surface')?.className).not.toContain('is-revealed')
    expect(container.querySelector('.dsh-genui-metered-card__skeleton')).not.toBeNull()

    await act(async () => { await new Promise(resolve => setTimeout(resolve, 300)) })

    // After the dwell the surface reveals; the overlay stays mounted but fades out.
    const surface = container.querySelector('.dsh-genui-metered-card__surface')
    expect(surface?.className).toContain('is-revealed')
    expect(container.querySelector('.dsh-genui-metered-card__skeleton')).not.toBeNull()

    await act(async () => { root.unmount() })
    container.remove()
  }, 10000)
})
