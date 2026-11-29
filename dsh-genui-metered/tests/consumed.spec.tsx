// @vitest-environment jsdom
/** Consumed-card collapse and bottom-follow assist behavior. */
import { describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { GenuiCardSurface } from '../src/client/GenuiCardSurface.tsx'
import { scrollChatToBottom } from '../src/client/scroll.ts'

const meta = { version: '1.0', surfaceId: 's', catalogId: 'c', messages: [{ version: '1.0', createSurface: { surfaceId: 's', catalogId: 'c', components: [] } }], title: 'Form' }
const t = (key: string): string => key

describe('consumed card', () => {
  it('collapses to a summary with a reopen toggle after an action turn', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => {
      root.render(<GenuiCardSurface meta={meta} onAction={() => {}} t={t} consumedSignal={1} />)
    })
    expect(container.innerHTML).toContain('cardConsumed')
    expect(container.innerHTML).toContain('cardReopen')
    expect(container.innerHTML).not.toContain('dsh-genui-metered-card__surface')
    await act(async () => { root.unmount() })
    container.remove()
  })
})

describe('scrollChatToBottom', () => {
  it('scrolls the chat scrollport ancestor to its floor', () => {
    const scroller = document.createElement('div')
    scroller.style.overflowY = 'auto'
    Object.defineProperty(scroller, 'scrollHeight', { value: 1200, configurable: true })
    Object.defineProperty(scroller, 'clientHeight', { value: 400, configurable: true })
    const column = document.createElement('div')
    column.setAttribute('data-chat-flow', '')
    scroller.append(column)
    document.body.append(scroller)
    let target: number | undefined
    scroller.scrollTo = ((options: { top?: number }) => { target = options.top }) as typeof scroller.scrollTo
    scrollChatToBottom()
    expect(target).toBe(1200)
    scroller.remove()
  })
})
