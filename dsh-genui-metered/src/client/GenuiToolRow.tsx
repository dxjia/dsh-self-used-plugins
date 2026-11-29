/** The genui_render tool row: compact reference; the full card lives in the chat flow. */
import type { ToolCallViewProps } from '@deepseek-ai/dsh-client-ui-tool/client'
import { readGenuiMeta } from './meta.ts'
import type { zh } from './locales.ts'

type Props = ToolCallViewProps & {
  readonly t: (key: keyof typeof zh, params?: Record<string, string>) => string
}

/** Render one genui_render call at its current phase as a compact process row. */
export function GenuiToolRow(props: Props) {
  const { phase, block, t } = props
  if (phase !== 'result') {
    return <div className="dsh-genui-metered-row">{t('generating')}</div>
  }
  if (block.isError) {
    const reason = block.error?.reason ?? ''
    return <div className="dsh-genui-metered-row dsh-genui-metered-row--error">{t('failed')}{reason !== '' ? ': ' + reason : ''}</div>
  }
  const meta = readGenuiMeta(block.meta)
  const text = block.content.map((item: { type?: string; text?: string }) => item.type === 'text' ? String(item.text ?? '') : '').join('')
  if (meta === undefined) {
    if (text.includes('Rendered UI surface')) {
      return <div className="dsh-genui-metered-row">{text}</div>
    }
    return <div className="dsh-genui-metered-row">{t('malformed')}{text !== '' ? ' ' + text : ''}</div>
  }
  const label = meta.title !== null ? meta.title : meta.surfaceId
  return <div className="dsh-genui-metered-row">{t('cardRow', { title: label })}</div>
}