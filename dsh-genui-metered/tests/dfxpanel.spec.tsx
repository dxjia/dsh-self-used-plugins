// @vitest-environment jsdom
/** DFX panel session labels prefer durable titles over raw ids. */
import { describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { DfxPanel } from '../src/client/DfxPanel.tsx'

const t = (key: string): string => key
const base = {
  t,
  listSessions: async () => ['s-known', 's-gone'],
  loadSummary: async () => ({ error: 'unused' }),
}
function useSessionsStub(rows: Record<string, { displayTitle: string }>) {
  return ((sel: (s: { byId: Record<string, { displayTitle: string }> }) => unknown) => sel({ byId: rows })) as never
}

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
    const item = [...container.querySelectorAll('.dsh-genui-metered-dfx__item')].find(el => el.textContent === 's-gone') as HTMLButtonElement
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
    const item = [...container.querySelectorAll('.dsh-genui-metered-dfx__item')].find(el => el.textContent === 's-gone') as HTMLButtonElement
    await act(async () => { item.click() })
    await act(async () => {})
    expect(input.value).toBe('s-gone')
    expect(container.querySelector('.dsh-genui-metered-dfx__dropdown')).toBeNull()
    await act(async () => { root.unmount() })
    container.remove()
  })
})