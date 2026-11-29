// @vitest-environment jsdom
import { expect, it } from 'vitest'

if (typeof CSSStyleSheet !== 'undefined' && CSSStyleSheet.prototype.replaceSync === undefined) {
  CSSStyleSheet.prototype.replaceSync = function replaceSync(): void {}
}
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { SurfaceHost } from '../src/client/SurfaceHost.tsx'

it('resolves relative @path bindings inside templated rows', async () => {
  const meta = { version: '1.0', surfaceId: 't', catalogId: 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json', title: null, messages: [{ version: '1.0', createSurface: { surfaceId: 't', catalogId: 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json', components: [
    { id: 'root', component: 'Column', children: ['lst'] },
    { id: 'lst', component: 'Column', children: { path: '/items', componentId: 'row' } },
    { id: 'row', component: 'Text', text: { '@path': 'name' } },
  ], dataModel: { items: [{ name: 'alpha' }, { name: 'beta' }] } } }] }
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => { root.render(<SurfaceHost meta={meta as never} onAction={() => {}} />) })
  await act(async () => { await new Promise(r => setTimeout(r, 80)) })
  await act(async () => { await new Promise(r => setTimeout(r, 80)) })
  expect(container.textContent).toContain('alpha')
  expect(container.textContent).toContain('beta')
  expect(container.textContent).not.toContain('$name')
  await act(async () => { root.unmount() })
  container.remove()
}, 30000)