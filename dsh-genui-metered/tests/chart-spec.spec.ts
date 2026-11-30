/** Neutral chart contract and the legacy Vega-Lite converter. */
import { describe, expect, it } from 'vitest'
import { CHART_KINDS, describeChartSpec, isLegacyVegaSpec, parseChartSpec } from '../src/chart/spec.ts'
import { fromLegacyVega } from '../src/chart/legacy.ts'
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

describe('legacy vega conversion', () => {
  it('maps the shapes the model actually wrote', () => {
    const bar = fromLegacyVega({ data: { values: rows }, mark: 'bar', encoding: { x: { field: 'm', type: 'nominal' }, y: { field: 'v', type: 'quantitative' } } })
    expect(bar?.kind).toBe('bar')
    expect(bar?.x?.field).toBe('m')
    const line = fromLegacyVega({ data: { values: rows }, mark: { type: 'line', point: true }, encoding: { x: { field: 'm', type: 'nominal' }, y: { field: 'v', type: 'quantitative' } } })
    expect(line?.kind).toBe('line')
    const arc = fromLegacyVega({ data: { values: rows }, mark: 'arc', encoding: { theta: { field: 'v', type: 'quantitative' }, color: { field: 'm', type: 'nominal' } } })
    expect(arc?.kind).toBe('donut')
    expect(arc?.value?.field).toBe('v')
    const bubble = fromLegacyVega({ data: { values: rows }, mark: 'circle', encoding: { x: { field: 'm', type: 'nominal' }, y: { field: 'v', type: 'quantitative' }, size: { field: 'v', type: 'quantitative' } } })
    expect(bubble?.kind).toBe('bubble')
  })
  it('translates a descending sort', () => {
    const ranked = fromLegacyVega({ data: { values: rows }, mark: 'bar', encoding: { x: { field: 'm', type: 'nominal', sort: '-y' }, y: { field: 'v', type: 'quantitative' } } })
    expect(ranked?.sort).toBe('desc')
  })
  it('declines layered or unknown specs instead of guessing', () => {
    expect(fromLegacyVega({ data: { values: rows }, layer: [] })).toBeUndefined()
    expect(fromLegacyVega({ data: { values: rows }, mark: 'heatmap', encoding: {} })).toBeUndefined()
    expect(fromLegacyVega({ mark: 'bar' })).toBeUndefined()
  })
})
