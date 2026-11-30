/** Chart styling: per-mark polish, compiled-Vega corrections, and theming. */
import { describe, expect, it } from 'vitest'
import { chartIntent, decorateSpec, polishVegaSpec } from '../src/client/chart/element.ts'
import { chartConfig, readChartTheme, type ChartTheme } from '../src/client/chart/theme.ts'

const theme: ChartTheme = {
  mode: 'dark',
  background: 'transparent',
  surface: '#161c2b',
  text: '#e8edf7',
  textMuted: '#8b97ad',
  grid: 'rgba(255,255,255,0.07)',
  palette: ['#2ec4b6', '#7c6cf0', '#f5b942', '#f4695f'],
  primaryGradient: ['#39d3c3', '#0f6e78'],
  positive: '#2ec4b6',
  negative: '#f4695f',
  tooltipBackground: '#f4f6fb',
  tooltipText: '#101828',
}

const bar = {
  data: { values: [{ q: 'Q1', v: 38 }] },
  mark: 'bar',
  encoding: { x: { field: 'q', type: 'nominal' }, y: { field: 'v', type: 'quantitative' } },
}

describe('bar decoration', () => {
  it('paints a single series with a vertical gradient', () => {
    const styled = decorateSpec(bar, theme)
    const mark = styled.mark as Record<string, unknown>
    expect(mark.fill).toMatchObject({ gradient: 'linear' })
  })
  it('never sets cornerRadius at the Vega-Lite layer (it would wrap bars in a group)', () => {
    const styled = decorateSpec(bar, theme)
    const mark = styled.mark as Record<string, unknown>
    expect(mark.cornerRadius).toBeUndefined()
    expect(mark.cornerRadiusEnd).toBeUndefined()
  })
  it('colours each horizontal entry instead of flattening them into one gradient', () => {
    const horizontal = { data: bar.data, mark: 'bar', encoding: { y: { field: 'q', type: 'nominal' }, x: { field: 'v', type: 'quantitative' } } }
    const styled = decorateSpec(horizontal, theme)
    const encoding = styled.encoding as Record<string, unknown>
    expect(encoding.color).toMatchObject({ field: 'q', type: 'nominal', legend: null })
    expect((styled.mark as Record<string, unknown>).fill).toBeUndefined()
  })
  it('keeps multi-series bars flat so the palette shows', () => {
    const stacked = { ...bar, encoding: { ...bar.encoding, color: { field: 'k', type: 'nominal' } } }
    const mark = decorateSpec(stacked, theme).mark as Record<string, unknown>
    expect(mark.fill).toBeUndefined()
    expect(mark.opacity).toBeDefined()
  })
})

describe('line decoration', () => {
  it('smooths the stroke and adds an area wash beneath it', () => {
    const line = { data: bar.data, mark: 'line', encoding: { x: { field: 'q', type: 'nominal' }, y: { field: 'v', type: 'quantitative' } } }
    const styled = decorateSpec(line, theme) as Record<string, unknown>
    const layer = styled.layer as { mark: Record<string, unknown> }[]
    expect(Array.isArray(layer)).toBe(true)
    expect(layer[0]?.mark.type).toBe('area')
    expect(layer[0]?.mark.clip).toBe(true)
    expect(layer[1]?.mark.interpolate).toBe('monotone')
    expect(layer[1]?.mark.color).toBe(theme.palette[0])
  })
})

describe('compiled Vega polish', () => {
  const vega = () => ({
    marks: [
      { type: 'group', encode: { update: { stroke: { value: '#ddd' } } } },
      { type: 'rect', encode: { update: {} } },
      { type: 'line', encode: { update: {} } },
      { type: 'symbol', encode: { update: {} } },
    ],
    axes: [{ scale: 'x', title: 'q' }, { scale: 'y' }],
  })

  it('rounds the compiled rect and drops the plot frame', () => {
    const spec = vega()
    polishVegaSpec(spec, { kind: 'bar', horizontal: false, singleSeries: true, stacked: false }, theme)
    const marks = spec.marks as Record<string, unknown>[]
    const rect = marks.find(m => m.type === 'rect') as { encode: { update: Record<string, unknown> } }
    expect(rect.encode.update.cornerRadiusTopLeft).toMatchObject({ value: 6 })
    const group = marks.find(m => m.type === 'group') as { encode: { update: Record<string, unknown> } }
    expect(group.encode.update.stroke).toMatchObject({ value: 'transparent' })
  })
  it('rounds the trailing end of a horizontal bar', () => {
    const spec = vega()
    polishVegaSpec(spec, { kind: 'bar', horizontal: true, singleSeries: true, stacked: false }, theme)
    const rect = (spec.marks as Record<string, unknown>[]).find(m => m.type === 'rect') as { encode: { update: Record<string, unknown> } }
    expect(rect.encode.update.cornerRadiusTopRight).toMatchObject({ value: 8 })
  })
  it('leaves multi-series bars square and hides axis titles', () => {
    const spec = vega()
    polishVegaSpec(spec, { kind: 'bar', horizontal: false, singleSeries: false, stacked: true }, theme)
    const rect = (spec.marks as Record<string, unknown>[]).find(m => m.type === 'rect') as { encode: { update: Record<string, unknown> } }
    expect(rect.encode.update.cornerRadiusTopLeft).toBeUndefined()
    for (const axis of spec.axes as Record<string, unknown>[]) {
      expect(axis.title).toBeNull()
      expect(axis.domain).toBe(false)
    }
  })
})

describe('intent detection', () => {
  it('recognises horizontal and stacked bars', () => {
    const horizontal = { data: bar.data, mark: 'bar', encoding: { y: { field: 'q', type: 'nominal' }, x: { field: 'v', type: 'quantitative' } } }
    expect(chartIntent(horizontal)).toMatchObject({ kind: 'bar', horizontal: true, singleSeries: true })
    const stacked = { ...bar, encoding: { ...bar.encoding, color: { field: 'k', type: 'nominal' } } }
    expect(chartIntent(stacked).singleSeries).toBe(false)
  })
})

describe('theme resolution', () => {
  it('opens up the bands so dense category lists stay readable', () => {
    const config = chartConfig(theme) as Record<string, unknown>
    expect(config.bandPaddingInner).toBeGreaterThanOrEqual(0.3)
  })
  it('exposes a cell style without a border and no axis domain', () => {
    const config = chartConfig(theme) as Record<string, Record<string, unknown>>
    expect(config.style?.cell).toMatchObject({ stroke: 'transparent' })
    expect(config.axis?.domain).toBe(false)
    expect(config.view?.stroke).toBe('transparent')
  })
  it('always resolves a palette long enough for categorical series', () => {
    expect(readChartTheme().palette.length).toBeGreaterThanOrEqual(6)
  })
})