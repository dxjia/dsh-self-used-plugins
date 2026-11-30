// @vitest-environment jsdom
/** DFX panel session labels prefer durable titles over raw ids. */
import { describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { DfxPanel } from '../src/client/DfxPanel.tsx'

const t = (key: string): string => key
const base = {
  t,
  listSessions: async () => [{ id: 's-known', archived: false }, { id: 's-gone', archived: true }],
  loadSummary: async () => ({ error: 'unused' }),
}
function useSessionsStub(rows: Record<string, { displayTitle: string }>) {
  return ((sel: (s: { byId: Record<string, { displayTitle: string }> }) => unknown) => sel({ byId: rows })) as never
}

/** Minimal summary carrying the one number the assertions look at. */
function summaryFor(sessionId: string, extraInput: number) {
  return {
    sessionId,
    renders: 1,
    renderSteps: 1,
    skillLoads: 0,
    validationFailures: 0,
    retrySteps: 0,
    actionFollowups: 0,
    actionSteers: 0,
    silentActions: 0,
    extraSteps: 0,
    turns: 1,
    steps: 1,
    measured: { inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0, reasoningTokens: 0, stepsWithUsage: 0, stepsMissingUsage: 0 },
    estimated: { residentPerStep: 1, skillBody: 0, skillCarrySteps: 0, dslOutput: 0, resultRender: 0, renderCarrySteps: 0, actionMessages: 0, extraInput, extraOutput: 0 },
  }
}

describe('DfxPanel session switching', () => {
  it('keeps the previous numbers visible until the next session resolves', async () => {
    let release: ((value: unknown) => void) | undefined
    const loadSummary = vi.fn((id: string) => {
      if (id === 's-b') return new Promise(resolve => { release = resolve })
      return Promise.resolve(summaryFor(id, 111))
    })
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => {
      root.render(<DfxPanel {...base} listSessions={async () => [{ id: 's-a', archived: false }, { id: 's-b', archived: false }]} loadSummary={loadSummary as never} useSessions={useSessionsStub({})} />)
    })
    await act(async () => { await new Promise(r => setTimeout(r, 10)) })
    expect(container.textContent).toContain('111')

    // switch to the second session: its promise is still pending
    const input = container.querySelector('.dsh-genui-metered-dfx__search') as HTMLInputElement
    await act(async () => { input.focus() })
    await act(async () => {})
    const target = [...container.querySelectorAll('.dsh-genui-metered-dfx__item')].find(el => el.textContent === 's-b') as HTMLButtonElement
    await act(async () => { target.click() })
    await act(async () => { await new Promise(r => setTimeout(r, 10)) })

    // nothing blanked out: the old value is still on screen, dimmed while loading
    expect(container.textContent).toContain('111')
    expect(container.querySelector('.dsh-genui-metered-dfx__panels--loading')).not.toBeNull()

    await act(async () => { release?.(summaryFor('s-b', 222)) })
    await act(async () => { await new Promise(r => setTimeout(r, 10)) })
    expect(container.textContent).toContain('222')
    expect(container.querySelector('.dsh-genui-metered-dfx__panels--loading')).toBeNull()

    await act(async () => { root.unmount() })
    container.remove()
  })
})

describe('DfxPanel picker cycle', () => {
  it('reopens the list when the input is clicked again after a selection', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const stub = useSessionsStub({ 's-known': { displayTitle: '航班对比卡片' } })
    await act(async () => {
      root.render(<DfxPanel {...base} useSessions={stub} />)
    })
    await act(async () => {})
    const input = container.querySelector('.dsh-genui-metered-dfx__search') as HTMLInputElement
    // open, pick an entry
    await act(async () => { input.focus() })
    await act(async () => {})
    const item = [...container.querySelectorAll('.dsh-genui-metered-dfx__item')].find(el => (el.textContent ?? '').startsWith('s-gone')) as HTMLButtonElement
    await act(async () => { item.click() })
    await act(async () => {})
    expect(container.querySelector('.dsh-genui-metered-dfx__dropdown')).toBeNull()
    expect(input.value).toBe('s-gone')
    // the input must have really lost focus, so a second click reopens it
    expect(document.activeElement).not.toBe(input)
    await act(async () => { input.focus() })
    await act(async () => {})
    expect(container.querySelector('.dsh-genui-metered-dfx__dropdown')).not.toBeNull()
    expect(input.value).toBe('')
    await act(async () => { root.unmount() })
    container.remove()
  })
})

describe('DfxPanel session labels', () => {
  it('renders displayTitle for known sessions and falls back to the id', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => {
      root.render(<DfxPanel {...base} useSessions={useSessionsStub({ 's-known': { displayTitle: '航班对比卡片' } })} />)
    })
    await act(async () => {})
    // the first session auto-selects: the input shows its durable title, the id line shows its id
    const input = container.querySelector('.dsh-genui-metered-dfx__search') as HTMLInputElement
    expect(input.value).toBe('航班对比卡片')
    expect(container.innerHTML).toContain('s-known')
    // focusing clears the search text and opens the dropdown listing both sessions
    await act(async () => { input.dispatchEvent(new FocusEvent('focusin', { bubbles: true })) })
    await act(async () => {})
    expect(input.value).toBe('')
    expect(container.innerHTML).toContain('s-gone')
    // picking the unknown-title session falls back to its id in the input
    const item = [...container.querySelectorAll('.dsh-genui-metered-dfx__item')].find(el => (el.textContent ?? '').startsWith('s-gone')) as HTMLButtonElement
    await act(async () => { item.click() })
    await act(async () => {})
    expect(input.value).toBe('s-gone')
    expect(container.querySelector('.dsh-genui-metered-dfx__dropdown')).toBeNull()
    await act(async () => { root.unmount() })
    container.remove()
  })
})