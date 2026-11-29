/** Bottom-follow assist for action-triggered turns, via stable chat DOM markers. */

/** Scroll the chat scrollport to its floor so the new turn stays in view. */
export function scrollChatToBottom(): void {
  const column = document.querySelector('[data-chat-flow]')
  if (column === null) return
  let scroller: HTMLElement | null = column.parentElement
  while (scroller !== null) {
    const style = getComputedStyle(scroller)
    if (/(auto|scroll)/.test(style.overflowY) && scroller.scrollHeight > scroller.clientHeight) break
    scroller = scroller.parentElement
  }
  if (scroller === null) return
  const land = (): void => { scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' }) }
  land()
  setTimeout(land, 250)
  setTimeout(land, 900)
}
