/** Tool view branch behavior: running, error, malformed fallback, lazy surface. */
import { describe, expect, it } from 'vitest'
import { renderToString } from 'react-dom/server'
import { GenuiToolRow } from '../src/client/GenuiToolRow.tsx'

const t = (key: string): string => key
const onAction = async () => ({ status: 'sent' as const })
const common = { callId: 'c1', toolName: 'genui_render', t, onAction, useDisclosure: () => ({ open: false, toggle: () => {} }), openFile: () => {}, loadImage: async () => '' }

describe('GenuiToolRow', () => {
  it('shows a compact running row before the result', () => {
    const html = renderToString(<GenuiToolRow {...common} phase="preparing" block={{ phase: 'preparing', callId: 'c1', name: 'genui_render', turn: 1, step: 1, time: 0, subCalls: [], args: {} } as never} />)
    expect(html).toContain('generating')
  })
  it('shows the failure reason on an error result', () => {
    const block = { kind: 'tool-result', callId: 'c1', name: 'genui_render', isError: true, error: { name: 'GenuiSpecError', code: 'GENUI_INVALID_SPEC', reason: 'bad component' }, content: [], meta: undefined, args: {}, call: null, callTime: null, subCalls: [], seq: 1, time: 0 }
    const html = renderToString(<GenuiToolRow {...common} phase="result" block={block as never} />)
    expect(html).toContain('failed')
    expect(html).toContain('bad component')
  })
  it('falls back to text when meta is malformed', () => {
    const block = { kind: 'tool-result', callId: 'c1', name: 'genui_render', isError: false, content: [{ type: 'text', text: 'plain fallback text' }], meta: { broken: true }, args: {}, call: null, callTime: null, subCalls: [], seq: 1, time: 0 }
    const html = renderToString(<GenuiToolRow {...common} phase="result" block={block as never} />)
    expect(html).toContain('malformed')
    expect(html).toContain('plain fallback text')
  })
  it('renders a compact reference row for valid meta', () => {
    const meta = { version: '1.0', surfaceId: 'main', catalogId: 'cat', messages: [{ version: '1.0', createSurface: { surfaceId: 'main', catalogId: 'cat', components: [] } }], title: 'Card' }
    const block = { kind: 'tool-result', callId: 'c1', name: 'genui_render', isError: false, content: [], meta, args: {}, call: null, callTime: null, subCalls: [], seq: 1, time: 0 }
    const html = renderToString(<GenuiToolRow {...common} phase="result" block={block as never} />)
    expect(html).toContain('cardRow')
  })
})