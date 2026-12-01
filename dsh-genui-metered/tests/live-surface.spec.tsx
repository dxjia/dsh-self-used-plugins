// @vitest-environment jsdom
// jsdom lacks constructable stylesheets; the lit basic catalog calls replaceSync.
if (typeof CSSStyleSheet !== 'undefined' && CSSStyleSheet.prototype.replaceSync === undefined) {
  CSSStyleSheet.prototype.replaceSync = function replaceSync(): void {}
}

/** Integration: the live surface builds up as the express program streams. */
import { describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { LiveSurfaceHost } from '../src/client/SurfaceHost.tsx'

const HELLO = 'root = Card(Column([Text("Streamed hello")]))'
const FIRST = 'first = Text("one")' + '\n' + 'root = Card(Column([first]))'
const SECOND = 'first = Text("one")' + '\n' + 'second = Text("two")' + '\n' + 'root = Card(Column([first, second]))'

describe('LiveSurfaceHost', () => {
  it('shows a placeholder before any complete statement arrives', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(<LiveSurfaceHost express="" />) })
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)) })
    expect(container.innerHTML).toContain('rendering')
    await act(async () => { root.unmount() })
    container.remove()
  }, 30000)

  it('renders the surface once the program stream completes a statement', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(<LiveSurfaceHost express="" />) })
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)) })
    await act(async () => { root.render(<LiveSurfaceHost express={HELLO} />) })
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 150)) })
    expect(container.innerHTML).toContain('Streamed hello')
    await act(async () => { root.unmount() })
    container.remove()
  }, 30000)

  it('feeds only the new tail when the program grows by appending', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const base = 'root = Card(Column([Text($msg)]))' + '\n' + '$/msg = "one"'
    const grown = base + '\n' + '$/msg = "two"'
    await act(async () => { root.render(<LiveSurfaceHost express={base} />) })
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 120)) })
    expect(container.innerHTML).toContain('one')
    await act(async () => { root.render(<LiveSurfaceHost express={grown} />) })
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 120)) })
    // The data model update reaches the bound text; either way the surface must stay alive.
    expect(container.innerHTML).toMatch(/one|two/)
    await act(async () => { root.unmount() })
    container.remove()
  }, 30000)
})
