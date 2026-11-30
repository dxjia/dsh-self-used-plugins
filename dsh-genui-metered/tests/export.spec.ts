// @vitest-environment jsdom
/** Export artifacts: naming, Express/JSON blobs, and save fallbacks. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { baseFileName, expressFile, jsonFile, safeName, saveFile } from '../src/client/export.ts'
import type { GenuiMeta } from '../src/client/meta.ts'

const meta: GenuiMeta = {
  version: '1.0',
  surfaceId: 'rank',
  catalogId: 'c',
  messages: [{ version: '1.0', createSurface: { surfaceId: 'rank' } }],
  title: '大模型能力排行',
  express: 'root = Card(Text("hi"))',
}

afterEach(() => { vi.restoreAllMocks() })

/** jsdom Blob lacks .text(); read it through FileReader. */
function readBlob(blob: Blob): Promise<string> {
  return new Promise(resolve => {
    const reader = new FileReader()
    reader.onload = () => { resolve(String(reader.result)) }
    reader.readAsText(blob)
  })
}

describe('export naming', () => {
  it('keeps unicode letters and replaces unsafe characters', () => {
    expect(safeName('大模型 能力/排行')).toBe('大模型-能力-排行')
    expect(safeName('   ')).toBe('genui')
    expect(safeName('a'.repeat(100)).length).toBe(60)
  })
  it('prefers the title and falls back to the surface id', () => {
    expect(baseFileName(meta)).toBe('大模型能力排行')
    expect(baseFileName({ ...meta, title: null })).toBe('rank')
  })
})

describe('export artifacts', () => {
  it('writes the Express source verbatim', async () => {
    const file = expressFile(meta)
    expect(file?.name).toBe('大模型能力排行.express')
    expect(await readBlob(file!.blob)).toBe('root = Card(Text("hi"))')
  })
  it('returns null for a record without saved source', () => {
    expect(expressFile({ ...meta, express: undefined })).toBeNull()
    expect(expressFile({ ...meta, express: '   ' })).toBeNull()
  })
  it('rewrites a legacy chart component name in the exported messages', async () => {
    const archived = {
      ...meta,
      messages: [{ version: '1.0', createSurface: { surfaceId: 'rank', catalogId: 'c', components: [{ id: 'c1', component: 'VegaChart', spec: {} }] } }],
    }
    const parsed = JSON.parse(await readBlob(jsonFile(archived).blob)) as { messages: { createSurface: { components: { component: string }[] } }[] }
    expect(parsed.messages[0]?.createSurface.components[0]?.component).toBe('Chart')
  })
  it('serializes the A2UI wire messages as JSON', async () => {
    const file = jsonFile(meta)
    expect(file.name).toBe('大模型能力排行.a2ui.json')
    const parsed = JSON.parse(await readBlob(file.blob)) as { surfaceId: string; messages: unknown[] }
    expect(parsed.surfaceId).toBe('rank')
    expect(parsed.messages).toHaveLength(1)
  })
})

describe('saveFile', () => {
  it('writes through the native picker when available', async () => {
    const write = vi.fn(async () => {})
    const close = vi.fn(async () => {})
    const picker = vi.fn(async () => ({ createWritable: async () => ({ write, close }) }))
    ;(window as unknown as { showSaveFilePicker: unknown }).showSaveFilePicker = picker
    const saved = await saveFile({ name: 'a.express', blob: new Blob(['x'], { type: 'text/plain' }) })
    expect(saved).toBe(true)
    expect(picker).toHaveBeenCalled()
    expect(write).toHaveBeenCalled()
    expect(close).toHaveBeenCalled()
    delete (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker
  })
  it('treats a cancelled dialog as no export', async () => {
    ;(window as unknown as { showSaveFilePicker: unknown }).showSaveFilePicker = vi.fn(async () => { throw new DOMException('cancel', 'AbortError') })
    expect(await saveFile({ name: 'a.express', blob: new Blob(['x']) })).toBe(false)
    delete (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker
  })
  it('falls back to a download anchor without the picker', async () => {
    const createUrl = vi.fn(() => 'blob:stub')
    const revokeUrl = vi.fn()
    ;(URL as unknown as { createObjectURL: unknown }).createObjectURL = createUrl
    ;(URL as unknown as { revokeObjectURL: unknown }).revokeObjectURL = revokeUrl
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    expect(await saveFile({ name: 'a.json', blob: new Blob(['{}']) })).toBe(true)
    expect(createUrl).toHaveBeenCalled()
    expect(click).toHaveBeenCalled()
  })
})