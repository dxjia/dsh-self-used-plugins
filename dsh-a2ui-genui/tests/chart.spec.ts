/** VegaChart compile validation and element embed behavior. */
import { describe, expect, it, vi } from 'vitest'
import { GenuiCompiler } from '../src/compile.ts'

const compiler = new GenuiCompiler()
const LIMITS = { maxDslChars: 8000, maxComponents: 64 }
const chartDsl = 'root = Card(Column([Text("Revenue"), VegaChart({data: {values: [{m: "Jan", v: 3}, {m: "Feb", v: 5}]}, mark: "bar", encoding: {x: {field: "m", type: "nominal"}, y: {field: "v", type: "quantitative"}}}, 240)]))'

describe('VegaChart compile', () => {
  it('accepts a Vega-Lite spec map and height', () => {
    const result = compiler.compile(chartDsl, 'revenue', LIMITS)
    expect(result.componentCount).toBe(4)
    const message = result.messages[0]
    if (!('createSurface' in message)) throw new Error('expected createSurface')
    const chart = (message.createSurface.components ?? []).find((c: { component?: string }) => c.component === 'VegaChart') as { spec?: { mark?: string }; height?: number } | undefined
    expect(chart?.spec?.mark).toBe('bar')
    expect(chart?.height).toBe(240)
  })
  it('rejects a missing spec', () => {
    expect(() => compiler.compile('root = VegaChart(height=200)', undefined, LIMITS)).toThrow(/spec/)
  })
})