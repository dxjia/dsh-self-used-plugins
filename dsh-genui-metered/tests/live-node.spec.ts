/** Live node folds streaming tool-call deltas into a partial express program. */
import { describe, expect, it } from 'vitest'
import { genuiLiveDefinition } from '../src/client/genui-live-node.ts'

function delta(id: string, argumentsDelta: string, name?: string) {
  return {
    type: 'assistant/live-chunk',
    seq: 1.5,
    time: 1,
    data: {
      attemptId: 'attempt-1',
      turn: 0,
      step: 0,
      chunk: { type: 'tool-call-delta', index: 0, id, argumentsDelta, ...(name === undefined ? {} : { name }) },
    },
  }
}

function context(state: unknown, start?: unknown) {
  return { key: 'k', kind: 'genui-live', id: 'call-1', matches: [], start, state, current: new Map() }
}

describe('genuiLiveDefinition', () => {
  it('matches every tool-call delta by call id, so later deltas fold', () => {
    expect(genuiLiveDefinition.match(delta('c1', 'x', 'genui_render') as never)).toEqual({ id: 'c1', role: 'start' })
    expect(genuiLiveDefinition.match(delta('c1', 'y') as never)).toEqual({ id: 'c1', role: 'start' })
    expect(genuiLiveDefinition.match({ type: 'tool/result' } as never)).toBeNull()
    expect(genuiLiveDefinition.match({ type: 'assistant/live-chunk', data: { chunk: { type: 'text-delta', index: 0, text: 'x' } } } as never)).toBeNull()
  })

  it('activates only when the first delta names genui_render', () => {
    const match = { event: delta('c1', '', 'genui_render'), role: 'start', location: { kind: 'unresolved' } }
    const active = genuiLiveDefinition.start({} as never, match as never, {} as never) as { active: boolean }
    expect(active.active).toBe(true)

    const other = genuiLiveDefinition.start({} as never, { event: delta('c1', '', 'other_tool'), role: 'start', location: { kind: 'unresolved' } } as never, {} as never) as { active: boolean }
    expect(other.active).toBe(false)
  })

  it('folds arguments into the decoded express prefix', () => {
    const start = { event: delta('c1', '', 'genui_render'), role: 'start', location: { kind: 'unresolved' } }
    let state = genuiLiveDefinition.start({} as never, start as never, {} as never)

    const fragments = ['{"expr', 'ess": "root', ' = Card()"', '}']
    for (const fragment of fragments) {
      state = genuiLiveDefinition.update(context(state), { event: delta('c1', fragment), role: 'update', location: { kind: 'unresolved' } } as never)
    }
    expect((state as { express: string }).express).toBe('root = Card()')
  })

  it('does not fold deltas for an inactive context', () => {
    const start = { event: delta('c1', '', 'other_tool'), role: 'start', location: { kind: 'unresolved' } }
    const inactive = genuiLiveDefinition.start({} as never, start as never, {} as never)
    const next = genuiLiveDefinition.update(context(inactive), { event: delta('c1', 'x'), role: 'update', location: { kind: 'unresolved' } } as never)
    expect((next as { express: string }).express).toBe('')
  })

  it('publishes a visible live node only once express has content', () => {
    const start = { event: delta('c1', '', 'genui_render'), role: 'start', location: { kind: 'unresolved' } }
    const empty = genuiLiveDefinition.start({} as never, start as never, {} as never)
    expect(genuiLiveDefinition.buildViewNode!(context(empty) as never)).toBeNull()

    const folded = genuiLiveDefinition.update(context(empty), { event: delta('c1', '{"express": "root = Card()"}'), role: 'update', location: { kind: 'unresolved' } } as never)
    const node = genuiLiveDefinition.buildViewNode!(context(folded, start) as never) as { kind: string; visibility: string; data: { callId: string; express: string } }
    expect(node.kind).toBe('genui-live')
    expect(node.visibility).toBe('visible')
    expect(node.data.express).toContain('root = Card')
  })

  it('requests animation-frame publication for live chunks', () => {
    const match = { event: delta('c1', 'x'), role: 'start' as const, location: { kind: 'unresolved' } }
    expect(genuiLiveDefinition.publication?.(match as never)).toBe('animation-frame')
  })
})
