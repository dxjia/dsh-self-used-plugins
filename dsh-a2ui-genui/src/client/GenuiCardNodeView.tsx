/** Chat-flow renderer for one genui card node. */
import { useState } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { GenuiActionPayload, GenuiActionResult } from '../remote.ts'
import { GenuiCardSurface } from './GenuiCardSurface.tsx'

/** Inject face bound to one session by the registration. */
export interface GenuiCardInjected {
  readonly onAction: (payload: GenuiActionPayload) => Promise<GenuiActionResult>
}

type Props = PropsRuntime<'conversation.chat.node', 'genui-card'> & PropsLocale<'genui'> & GenuiCardInjected

/** Render the card at its conversation position, outside the collapsed process group. */
export function GenuiCardNodeView({ node, t, onAction }: Props) {
  const [note, setNote] = useState<string | undefined>(undefined)
  const [consumedSignal, setConsumedSignal] = useState(0)
  const handleAction = (payload: GenuiActionPayload): void => {
    void onAction(payload).then(result => {
      setNote(result.status === 'failed' ? t('actionFailed', { message: result.message }) : t('actionSent', { name: payload.name }))
      if (result.status === 'sent' || result.status === 'steered') setConsumedSignal(previous => previous + 1)
    })
  }
  return <GenuiCardSurface meta={node.data.meta} onAction={handleAction} t={t} note={note} consumedSignal={consumedSignal} />
}