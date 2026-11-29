// @vitest-environment jsdom
// jsdom lacks constructable stylesheets; the lit basic catalog calls replaceSync.
if (typeof CSSStyleSheet !== 'undefined' && CSSStyleSheet.prototype.replaceSync === undefined) {
  CSSStyleSheet.prototype.replaceSync = function replaceSync(): void {}
}

/** Integration: real compiled messages render through the React surface host. */
import { describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { GenuiCompiler } from '../src/compile.ts'
import { SurfaceHost } from '../src/client/SurfaceHost.tsx'
import type { GenuiMeta } from '../src/client/meta.ts'

const compiler = new GenuiCompiler()

describe('SurfaceHost integration', () => {
  it('renders the triangle card surface with real wire messages', async () => {
    const compiled = compiler.compile('root = Card(Column([Text("Angle sum proof"), Button(Text("Go"), action=Event("go"))]))', 'proof', { maxDslChars: 8000, maxComponents: 64 })
    const meta: GenuiMeta = { version: '1.0', surfaceId: compiled.surfaceId, catalogId: compiled.catalogId, messages: JSON.parse(JSON.stringify(compiled.messages)), title: 'Proof' }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(<SurfaceHost meta={meta} onAction={() => {}} />) })
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)) })
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)) })
    const html = container.innerHTML
    console.log('RENDERED LENGTH:', html.length)
    console.log('RENDERED HEAD:', html.slice(0, 600))
    expect(html.length).toBeGreaterThan(0)
    expect(html).toContain('Angle sum proof')
    await act(async () => { root.unmount() })
    container.remove()
  }, 20000)
})