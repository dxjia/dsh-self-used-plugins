// @vitest-environment jsdom
/** Loader simulation: execute the real bundles, apply, and render the real session card. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

if (typeof CSSStyleSheet !== 'undefined' && CSSStyleSheet.prototype.replaceSync === undefined) {
  CSSStyleSheet.prototype.replaceSync = function replaceSync(): void {}
}

const LIB = join(import.meta.dirname, '../lib')

interface Registration { id: string; chunk?: string; factory: (require: unknown) => unknown }

async function materializeBundle() {
  const registrations = new Map<string, Registration>()
  ;(window as unknown as { __ModuleLoader__: { load: (r: Registration) => void } }).__ModuleLoader__ = {
    load: (r) => { registrations.set(r.chunk ? r.id + '/' + r.chunk : r.id, r) },
  }
  const react = await import('react')
  const jsx = await import('react/jsx-runtime')
  const zod4 = await import('zod4')
  const reactDom = await import('react-dom')
  const table: Record<string, unknown> = { react, 'react/jsx-runtime': jsx, 'react-dom': reactDom, zod: zod4 }
  const materialized = new Map<string, unknown>()
  const makeRequire = () => {
    const require = (spec: string): unknown => {
      if (spec in table) return table[spec]
      if (materialized.has(spec)) return materialized.get(spec)
      throw new Error('simulation: require missed: ' + spec)
    }
    ;(require as unknown as { async: (spec: string) => Promise<unknown> }).async = async (spec: string) => {
      const fileName = spec.slice(2)
      const id = 'dsh-genui-metered/' + fileName
      if (!registrations.has(id)) {
        const code = readFileSync(join(LIB, fileName), 'utf8')
        new Function(code)()
      }
      const reg = registrations.get(id)
      if (!reg) throw new Error('simulation: chunk not registered: ' + id)
      if (!materialized.has(id)) materialized.set(id, reg.factory(makeRequire()))
      return materialized.get(id)
    }
    return require
  }
  new Function(readFileSync(join(LIB, 'client.js'), 'utf8'))()
  const entry = registrations.get('dsh-genui-metered')
  if (!entry) throw new Error('simulation: entry not registered')
  return entry.factory(makeRequire()) as { apply: (ctx: unknown) => Promise<unknown> }
}

describe('bundle loader simulation', () => {
  it('registers, applies, and renders the real triangle card from persisted meta', async () => {
    const plugin = await materializeBundle()
    const captured = new Map<string, { spec: { key?: string; inject?: (id: string) => unknown }; Component: unknown }>()
    const ctx = {
      remote: { $mount: async () => async () => {} },
      uiConversation: { events: { register: () => () => {} } },
      get: (name: string) => name === 'remote.genui' ? { action: async () => ({ ok: true, value: { status: 'sent' } }) } : undefined,
      effect: (fn: () => unknown) => { fn(); return () => {} },
      locale: { register: () => () => {}, bind: () => (k: string) => k },
      slots: {
        inject: (_name: string, cb: () => unknown) => { cb(); return () => {} },
        register: (spec: { name: string; key?: string }, Component: unknown) => { captured.set(spec.name + ':' + (spec.key ?? ''), { spec, Component }); return () => {} },
      },
    }
    await plugin.apply(ctx)
    const row = captured.get('conversation.chat.node:genui-card')
    expect(row).toBeDefined()
    const meta = JSON.parse(readFileSync(join(import.meta.dirname, '../output/real-meta.json'), 'utf8'))
    const face = (row!.spec.inject as (id: string) => { onAction: (p: unknown) => Promise<unknown> })('s1')
    const Component = row!.Component as (props: unknown) => unknown
    const node = { key: 'genui-card', kind: 'genui-card', id: 'c1', target: 'chat', data: { callId: 'c1', meta, time: 0 } }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => { root.render(<Component node={node} t={(k: string) => k} onAction={face.onAction} />) })
    await act(async () => {})
    await act(async () => {})
    const html = container.innerHTML
    console.log('SIM RENDERED LENGTH:', html.length)
    console.log('SIM RENDERED HEAD:', html.slice(0, 400))
    expect(html).toContain('为什么三角形内角和是 180°')
    await act(async () => { root.unmount() })
    container.remove()
  }, 30000)
})