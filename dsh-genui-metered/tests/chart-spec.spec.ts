/** Neutral chart contract and its Vega adapter. */
import { describe, expect, it } from 'vitest'
import { CHART_KINDS, describeChartSpec, isLegacyVegaSpec, parseChartSpec } from '../src/chart/spec.ts'
import { toVegaLite } from '../src/client/chart/adapters/vega.ts'
import type { ChartTheme } from '../src/client/chart/theme.ts'

const theme: ChartTheme = {
  mode: 'light',
  background: 'transparent',
  surface: '#ffffff',
  text: '#101828',
  textMuted: '#667085',
  grid: 'rgba(16,24,40,0.08)',
  palette: ['#2ec4b6', '#7c6cf0'],
  primaryGradient: ['#8ae6dc', '#1f9d95'],
  positive: '#1f9d95',
  negative: '#e5533d',
  tooltipBackground: '#101828',
  tooltipText: '#f4f6fb',
}

const rows = [{ m: 'A', v: 3 }, { m: 'B', v: 5 }]

describe('parseChartSpec', () => {
  it('accepts a minimal bar chart', () => {
    const spec = parseChartSpec({ kind: 'bar', data: rows, x: { field: 'm', type: 'nominal' }, y: { field: 'v', type: 'quantitative' } })
    expect(spec?.kind).toBe('bar')
    expect(spec?.x?.field).toBe('m')
  })
  it('rejects an unknown kind so a typo cannot silently render nothing', () => {
    expect(parseChartSpec({ kind: 'histogram', data: rows, x: { field: 'm' }, y: { field: 'v' } })).toBeUndefined()
  })
  it('rejects a chart missing a required channel', () => {
    expect(parseChartSpec({ kind: 'bar', data: rows, x: { field: 'm' } })).toBeUndefined()
    expect(parseChartSpec({ kind: 'donut', data: rows })).toBeUndefined()
    expect(parseChartSpec({ kind: 'bubble', data: rows, x: { field: 'm' }, y: { field: 'v' } })).toBeUndefined()
  })
  it('rejects empty or non-object data', () => {
    expect(parseChartSpec({ kind: 'bar', data: [], x: { field: 'm' }, y: { field: 'v' } })).toBeUndefined()
    expect(parseChartSpec({ kind: 'bar', data: [1, 2], x: { field: 'm' }, y: { field: 'v' } })).toBeUndefined()
  })
  it('requires numeric OHLC columns for candles', () => {
    const ok = parseChartSpec({ kind: 'candle', data: [{ d: 'D1', open: 1, high: 2, low: 0, close: 1.5 }], x: { field: 'd' } })
    expect(ok?.kind).toBe('candle')
    const bad = parseChartSpec({ kind: 'candle', data: [{ d: 'D1', open: 1 }], x: { field: 'd' } })
    expect(bad).toBeUndefined()
  })
  it('ignores library-specific keys instead of passing them through', () => {
    const spec = parseChartSpec({ kind: 'bar', data: rows, x: { field: 'm' }, y: { field: 'v' }, mark: 'bar', encoding: {}, cornerRadius: 8 })
    expect(spec).toBeDefined()
    expect(Object.keys(spec ?? {})).not.toContain('mark')
    expect(Object.keys(spec ?? {})).not.toContain('cornerRadius')
  })
})

describe('format detection', () => {
  it('recognises a legacy Vega-Lite record', () => {
    expect(isLegacyVegaSpec({ mark: 'bar', encoding: {} })).toBe(true)
    expect(isLegacyVegaSpec({ layer: [] })).toBe(true)
    expect(isLegacyVegaSpec({ kind: 'bar', data: rows })).toBe(false)
    expect(isLegacyVegaSpec('nope')).toBe(false)
  })
  it('summarises a spec for diagnostics', () => {
    const spec = parseChartSpec({ kind: 'bar', data: rows, x: { field: 'm' }, y: { field: 'v' } })!
    expect(describeChartSpec(spec)).toBe('bar(m, v)')
  })
})

describe('vega adapter', () => {
  const parse = (input: Record<string, unknown>) => parseChartSpec(input)!

  it('maps every kind onto a mark or layer', () => {
    expect((toVegaLite(parse({ kind: 'bar', data: rows, x: { field: 'm' }, y: { field: 'v' } }), theme).mark)).toBe('bar')
    expect((toVegaLite(parse({ kind: 'line', data: rows, x: { field: 'm' }, y: { field: 'v' } }), theme).mark)).toBe('line')
    expect((toVegaLite(parse({ kind: 'area', data: rows, x: { field: 'm' }, y: { field: 'v' } }), theme).mark)).toBe('area')
    expect((toVegaLite(parse({ kind: 'scatter', data: rows, x: { field: 'm' }, y: { field: 'v' } }), theme).mark)).toBe('point')
    expect((toVegaLite(parse({ kind: 'bubble', data: rows, x: { field: 'm' }, y: { field: 'v' }, size: { field: 'v' } }), theme).mark)).toBe('circle')
    const donut = toVegaLite(parse({ kind: 'donut', data: rows, value: { field: 'v' }, series: { field: 'm' } }), theme)
    expect((donut.mark as Record<string, unknown>).innerRadius).toBe(62)
    const pie = toVegaLite(parse({ kind: 'pie', data: rows, value: { field: 'v' }, series: { field: 'm' } }), theme)
    expect((pie.mark as Record<string, unknown>).innerRadius).toBe(0)
    const candle = toVegaLite(parse({ kind: 'candle', data: [{ d: 'D1', open: 1, high: 2, low: 0, close: 1.5 }], x: { field: 'd' } }), theme)
    expect(Array.isArray(candle.layer)).toBe(true)
  })
  it('keeps the data order unless a sort is requested', () => {
    const unsorted = toVegaLite(parse({ kind: 'line', data: rows, x: { field: 'm' }, y: { field: 'v' } }), theme)
    const x = (unsorted.encoding as Record<string, Record<string, unknown>>).x
    expect(x.sort).toBeNull()
    const ranked = toVegaLite(parse({ kind: 'bar', data: rows, x: { field: 'v', type: 'quantitative' }, y: { field: 'm', type: 'nominal' }, sort: 'desc' }), theme)
    const y = (ranked.encoding as Record<string, Record<string, unknown>>).y
    expect(y.sort).toBe('-x')
  })
  it('hides the bubble size legend and colours candle bodies by direction', () => {
    const bubble = toVegaLite(parse({ kind: 'bubble', data: rows, x: { field: 'm' }, y: { field: 'v' }, size: { field: 'v' } }), theme)
    expect((bubble.encoding as Record<string, Record<string, unknown>>).size.legend).toBeNull()
    const candle = toVegaLite(parse({ kind: 'candle', data: [{ d: 'D1', open: 1, high: 2, low: 0, close: 1.5 }], x: { field: 'd' } }), theme)
    const body = (candle.layer as Record<string, Record<string, unknown>>[])[1]!
    const color = (body.encoding as Record<string, unknown>).color as Record<string, unknown>
    expect(color.condition).toBeDefined()
  })
  it('declares a kind list long enough for the documented gallery', () => {
    expect(CHART_KINDS.length).toBeGreaterThanOrEqual(8)
  })
})