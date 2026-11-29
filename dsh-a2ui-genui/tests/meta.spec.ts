/** Persisted meta narrowing and action formatting bounds. */
import { describe, expect, it } from 'vitest'
import { readGenuiMeta } from '../src/client/meta.ts'
import { formatAction } from '../src/service.ts'

describe('readGenuiMeta', () => {
  const valid = { version: '1.0', surfaceId: 'main', catalogId: 'cat', messages: [{ version: '1.0', createSurface: {} }], title: 'T' }
  it('accepts well-formed meta', () => {
    expect(readGenuiMeta(valid)?.surfaceId).toBe('main')
    expect(readGenuiMeta({ ...valid, title: null })?.title).toBeNull()
  })
  it('rejects malformed meta for generic fallback', () => {
    expect(readGenuiMeta(undefined)).toBeUndefined()
    expect(readGenuiMeta({})).toBeUndefined()
    expect(readGenuiMeta({ ...valid, version: '0.9' })).toBeUndefined()
    expect(readGenuiMeta({ ...valid, messages: [] })).toBeUndefined()
    expect(readGenuiMeta({ ...valid, surfaceId: 3 })).toBeUndefined()
  })
})

describe('formatAction', () => {
  const base = { name: 'pick', surfaceId: 'main', sourceComponentId: 'b1', timestamp: '2026-11-29T00:00:00Z', context: { flight: 'MU5101' } }
  it('renders a bounded data-only message', () => {
    const text = formatAction(base)
    expect(text).toContain('[genui-action]')
    expect(text).toContain('action=pick')
    expect(text).toContain('MU5101')
  })
  it('truncates oversized context', () => {
    const text = formatAction({ ...base, context: { blob: 'x'.repeat(9000) } })
    expect(text.length).toBeLessThan(4500)
    expect(text).toContain('truncated')
  })
})
