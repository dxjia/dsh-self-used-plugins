/** Chart compile validation: neutral component, plus the pre-rename alias. */
import { describe, expect, it } from 'vitest'
import { GenuiCompiler } from '../src/compile.ts'

const compiler = new GenuiCompiler()
const LIMITS = { maxDslChars: 8000, maxComponents: 64 }
const neutralDsl = 'root = Card(Column([Text("Revenue"), Chart({kind: "bar", data: [{m: "Jan", v: 3}, {m: "Feb", v: 5}], x: {field: "m", type: "nominal"}, y: {field: "v", type: "quantitative"}}, 240)]))'
const legacyDsl = 'root = Card(Column([Text("Revenue"), VegaChart({data: {values: [{m: "Jan", v: 3}]}, mark: "bar", encoding: {x: {field: "m", type: "nominal"}, y: {field: "v", type: "quantitative"}}}, 240)]))'

type Surface = { createSurface: { catalogId?: string; components?: { component?: string; spec?: Record<string, unknown>; height?: number }[] } }

describe('Chart compile', () => {
  it('accepts a neutral chart map and height', () => {
    const result = compiler.compile(neutralDsl, 'revenue', LIMITS)
    expect(result.componentCount).toBe(4)
    const message = result.messages[0] as unknown as Surface
    const chart = (message.createSurface.components ?? []).find(c => c.component === 'Chart')
    expect(chart?.spec?.kind).toBe('bar')
    expect(chart?.height).toBe(240)
  })
  it('rewrites the pre-rename component name so new records stay neutral', () => {
    const result = compiler.compile(legacyDsl, 'legacy', LIMITS)
    const message = result.messages[0] as unknown as Surface
    const charts = (message.createSurface.components ?? []).filter(c => c.component === 'Chart')
    expect(charts).toHaveLength(1)
    // nothing library-bound may survive into a persisted record
    expect((message.createSurface.components ?? []).some(c => c.component === 'VegaChart')).toBe(false)
    expect(charts[0]?.height).toBe(240)
  })
  it('rejects a missing spec', () => {
    expect(() => compiler.compile('root = Chart(height=200)', undefined, LIMITS)).toThrow(/spec/)
  })
})