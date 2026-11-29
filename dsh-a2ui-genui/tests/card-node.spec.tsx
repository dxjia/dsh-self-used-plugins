/** Card node matches plugin surface records; nested PTC results degrade to a summary row. */
import { describe, expect, it } from 'vitest'
import { renderToString } from 'react-dom/server'
import { genuiCardDefinition } from '../src/client/genui-card-node.ts'
import { GenuiToolRow } from '../src/client/GenuiToolRow.tsx'
import { GENUI_RECORD_TYPE } from '../src/record.ts'

const meta = { version: '1.0', surfaceId: 's', catalogId: 'c', messages: [{ version: '1.0', createSurface: { surfaceId: 's', catalogId: 'c', components: [] } }], title: 'T' }
const record = { type: GENUI_RECORD_TYPE, ignorable: true, seq: 7, time: 1, data: { callId: 'call-1', meta } }

describe('genuiCardDefinition', () => {
  it('matches only ignorable surface records with valid meta', () => {
    expect(genuiCardDefinition.match(record as never)).toEqual({ id: 'call-1', role: 'start' })
    expect(genuiCardDefinition.match({ ...record, ignorable: false } as never)).toBeNull()
    expect(genuiCardDefinition.match({ ...record, type: 'tool/result' } as never)).toBeNull()
    expect(genuiCardDefinition.match({ ...record, data: { callId: 'x', meta: { broken: 1 } } } as never)).toBeNull()
  })
  it('builds a turn-level visible node anchored at the record', () => {
    const match = { event: record, role: 'start', location: { kind: 'unresolved' } }
    const state = genuiCardDefinition.start({} as never, match as never, {} as never)
    const node = genuiCardDefinition.buildViewNode!({ key: 'k', kind: 'genui-card', id: 'call-1', matches: [match], start: match, state, current: new Map() } as never)
    expect(node).toMatchObject({ kind: 'genui-card', groupTree: 'turn', visibility: 'visible', anchorSeq: 7.1 })
  })
})

describe('GenuiToolRow nested PTC result', () => {
  it('shows the render summary when meta is absent (nested dispatch)', () => {
    const block = { kind: 'tool-result', callId: 'c', name: 'genui_render', isError: false, content: [{ type: 'text', text: 'Rendered UI surface "s" (3 components).' }], meta: undefined, args: {}, call: null, callTime: null, subCalls: [], seq: 1, time: 0 }
    const html = renderToString(<GenuiToolRow phase='result' block={block as never} callId='c' toolName='genui_render' t={(k: string) => k} useDisclosure={() => ({ open: false, toggle: () => {} })} openFile={() => {}} loadImage={async () => ''} />)
    expect(html).toContain('Rendered UI surface')
    expect(html).not.toContain('malformed')
  })
})
