// @vitest-environment jsdom
// jsdom lacks constructable stylesheets; the lit basic catalog calls replaceSync.
if (typeof CSSStyleSheet !== 'undefined' && CSSStyleSheet.prototype.replaceSync === undefined) {
  CSSStyleSheet.prototype.replaceSync = function replaceSync(): void {}
}

/** Integration: Timeline and Steps compile and render through the real surface host. */
import { describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { GenuiCompiler } from '../src/compile.ts'
import { SurfaceHost } from '../src/client/SurfaceHost.tsx'
import type { GenuiMeta } from '../src/client/meta.ts'

const compiler = new GenuiCompiler()

const PROGRAM = 'root = Card(Column([' +
  'Timeline({title: "Incident", items: [' +
  '{at: "09:12", title: "Alert fired", status: "warn"}, ' +
  '{at: "09:19", title: "Connections raised", status: "ok"}]}), ' +
  'Steps({title: "Pipeline", current: 1, steps: [' +
  '{title: "Type check"}, {title: "Build"}, {title: "Packaging"}]})' +
  ']))'

describe('sequence surface', () => {
  it('keeps both components in one surface', () => {
    const compiled = compiler.compile(PROGRAM, 'seq', { maxDslChars: 8000, maxComponents: 64 })
    const names = compiled.messages
      .flatMap(message => 'createSurface' in message ? message.createSurface.components ?? [] : [])
      .map(component => component.component)
    expect(names).toContain('Timeline')
    expect(names).toContain('Steps')
  })

  it('rejects a Timeline without items and Steps without steps', () => {
    expect(() => compiler.compile('root = Timeline({title: "x"})', 'a', { maxDslChars: 8000, maxComponents: 64 }))
      .toThrow(/Timeline requires a spec map/)
    expect(() => compiler.compile('root = Steps({title: "x"})', 'b', { maxDslChars: 8000, maxComponents: 64 }))
      .toThrow(/Steps requires a spec map/)
  })

  it('renders both elements with their resolved states', async () => {
    const compiled = compiler.compile(PROGRAM, 'seq', { maxDslChars: 8000, maxComponents: 64 })
    const meta: GenuiMeta = {
      version: '1.0',
      surfaceId: compiled.surfaceId,
      catalogId: compiled.catalogId,
      messages: JSON.parse(JSON.stringify(compiled.messages)),
      title: 'Sequence',
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(<SurfaceHost meta={meta} onAction={() => {}} />) })
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 100)) })

    const timeline = container.querySelector('dsh-genui-timeline')
    const steps = container.querySelector('dsh-genui-steps')
    expect(timeline).not.toBeNull()
    expect(steps).not.toBeNull()
    const html = container.innerHTML
    expect(html).toContain('Alert fired')
    expect(html).toContain('09:12')
    expect(html).toContain('Packaging')
    expect(html).toContain('1 / 3')
    expect(timeline?.querySelectorAll('.tl__item')).toHaveLength(2)
    expect(steps?.querySelectorAll('.st__item')).toHaveLength(3)
    expect(steps?.querySelector('.st__item[data-state="running"]')).not.toBeNull()
    expect(timeline?.querySelector('.tl__item[data-state="warn"]')).not.toBeNull()

    await act(async () => { root.unmount() })
    container.remove()
  }, 30000)
})
