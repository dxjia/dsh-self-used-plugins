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

describe('DfxPanel session labels', () => {
  it('renders displayTitle for known sessions and falls back to the id', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => {
      root.render(<DfxPanel {...base} useSessions={useSessionsStub({ 's-known': { displayTitle: '航班对比卡片' } })} />)
    })
    await act(async () => {})
    expect(container.innerHTML).toContain('航班对比卡片')
    expect(container.innerHTML).toContain('s-gone')
    expect(container.innerHTML).toContain('dfxSessionId')
    await act(async () => { root.unmount() })
    container.remove()
  })
})
