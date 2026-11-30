/** ECharts adapter: neutral chart to option mapping. */
import { describe, expect, it } from 'vitest'
import { toEchartsOption } from '../src/client/chart/adapters/echarts.ts'
import type { ChartTheme } from '../src/client/chart/theme.ts'
import type { ChartSpec } from '../src/chart/spec.ts'

const theme: ChartTheme = {
  mode: 'light',
  background: 'transparent',
  surface: '#ffffff',
  text: '#101828',
  textMuted: '#667085',
  grid: 'rgba(16,24,40,0.08)',
  palette: ['#2ec4b6', '#7c6cf0', '#f5b942', '#f4695f'],
  primaryGradient: ['#8ae6dc', '#1f9d95'],
  positive: '#1f9d95',
  negative: '#e5533d',
  tooltipBackground: '#101828',
  tooltipText: '#f4f6fb',
}

type Option = Record<string, unknown>
const seriesOf = (option: Option): Option[] => option.series as Option[]

const rows = [{ m: 'A', v: 3 }, { m: 'B', v: 5 }]

describe('echarts adapter', () => {
  it('maps bar with rounded ends and a gradient for one series', () => {
    const option = toEchartsOption({ kind: 'bar', data: rows, x: { field: 'm', type: 'nominal' }, y: { field: 'v', type: 'quantitative' } } as ChartSpec, theme)
    const series = seriesOf(option)[0]!
    expect(series.type).toBe('bar')
    const style = series.itemStyle as Option
    expect(style.borderRadius).toEqual([6, 6, 0, 0])
    expect(style.color).toBeDefined()
  })
  it('colours each entry of a ranked horizontal bar', () => {
    const option = toEchartsOption({ kind: 'bar', data: rows, x: { field: 'v', type: 'quantitative' }, y: { field: 'm', type: 'nominal' } } as ChartSpec, theme)
    const data = seriesOf(option)[0]!.data as { itemStyle: { color: string } }[]
    expect(data[0]?.itemStyle.color).not.toBe(data[1]?.itemStyle.color)
  })
  it('shows a legend above the plot when series split the data', () => {
    const stacked = [
      { m: 'A', k: 'x', v: 1 }, { m: 'A', k: 'y', v: 2 },
      { m: 'B', k: 'x', v: 3 }, { m: 'B', k: 'y', v: 4 },
    ]
    const option = toEchartsOption({ kind: 'bar', data: stacked, x: { field: 'm', type: 'nominal' }, y: { field: 'v', type: 'quantitative' }, series: { field: 'k' } } as ChartSpec, theme)
    expect(seriesOf(option)).toHaveLength(2)
    expect((option.legend as Option).show).toBe(true)
    expect((option.legend as Option).top).toBe(0)
    expect((option.grid as Option).top).toBe(30)
  })
  it('smooths lines and adds an area wash', () => {
    const option = toEchartsOption({ kind: 'line', data: rows, x: { field: 'm', type: 'nominal' }, y: { field: 'v', type: 'quantitative' } } as ChartSpec, theme)
    const series = seriesOf(option)[0]!
    expect(series.type).toBe('line')
    expect(series.smooth).toBe(true)
    expect(series.areaStyle).toBeDefined()
  })
  it('builds a donut ring with a hole and a pie without one', () => {
    const donut = seriesOf(toEchartsOption({ kind: 'donut', data: rows, value: { field: 'v' }, series: { field: 'm' } } as ChartSpec, theme))[0]!
    expect(donut.radius).toEqual(['62%', '96%'])
    expect((donut.itemStyle as Option).borderRadius).toBe(4)
    const pie = seriesOf(toEchartsOption({ kind: 'pie', data: rows, value: { field: 'v' }, series: { field: 'm' } } as ChartSpec, theme))[0]!
    expect(pie.radius).toEqual(['0%', '96%'])
  })
  it('sizes bubbles by their measure', () => {
    const bubbles = [{ x: 1, y: 2, s: 30 }]
    const option = toEchartsOption({ kind: 'bubble', data: bubbles, x: { field: 'x', type: 'quantitative' }, y: { field: 'y', type: 'quantitative' }, size: { field: 's' } } as ChartSpec, theme)
    const series = seriesOf(option)[0]!
    expect(series.type).toBe('scatter')
    expect(typeof series.symbolSize).toBe('function')
  })
  it('uses up and down colours for candles', () => {
    const candles = [{ d: 'D1', open: 1, high: 2, low: 0, close: 1.5 }]
    const option = toEchartsOption({ kind: 'candle', data: candles, x: { field: 'd' } } as ChartSpec, theme)
    const series = seriesOf(option)[0]!
    expect(series.type).toBe('candlestick')
    const style = series.itemStyle as Option
    expect(style.color).toBe(theme.positive)
    expect(style.color0).toBe(theme.negative)
    expect((series.data as number[][])[0]).toEqual([1, 1.5, 0, 2])
  })
})
