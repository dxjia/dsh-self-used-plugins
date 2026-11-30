/**
 * ECharts adapter: translates the neutral ChartSpec into an ECharts option.
 * Marks, gradients, and rounding are configured directly here because ECharts
 * supports them natively, with no post-compilation patching.
 */
import { graphic } from 'echarts/core'
import type { ChartField, ChartSpec } from '../../../chart/spec.ts'
import type { ChartTheme } from '../theme.ts'

/** One ECharts option object; kept loose because the library types are huge. */
type Option = Record<string, unknown>

/** Value of a field on one data row as a number. */
function numberOf(row: Record<string, unknown>, field: string): number | undefined {
  const value = row[field]
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}

/** Label of a field on one data row as a string. */
function labelOf(row: Record<string, unknown>, field: string): string {
  const value = row[field]
  return value === undefined || value === null ? '' : String(value)
}

/** Distinct category order, preserving first appearance. */
function categoriesOf(spec: ChartSpec, field: ChartField): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const row of spec.data) {
    const key = labelOf(row, field.field)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(key)
  }
  return out
}

/** Distinct series names, preserving first appearance. */
function seriesOf(spec: ChartSpec): string[] {
  if (spec.series === undefined) return ['']
  return categoriesOf(spec, spec.series)
}

/** Palette entry for a series index, wrapping around. */
function paletteAt(theme: ChartTheme, index: number): string {
  const palette = theme.palette
  const picked = palette[index % palette.length]
  return picked ?? palette[0] ?? '#2ec4b6'
}

/** Linear gradient builder; offset 0 is the top of the shape. */
function verticalGradient(stops: readonly [string, string]): unknown {
  return new graphic.LinearGradient(0, 0, 0, 1, [
    { offset: 0, color: stops[0] },
    { offset: 1, color: stops[1] },
  ])
}

/** Area wash under a line: the series colour fading to transparent. */
function areaGradient(color: string): unknown {
  return new graphic.LinearGradient(0, 0, 0, 1, [
    { offset: 0, color: hexAlpha(color, 0.28) },
    { offset: 1, color: hexAlpha(color, 0) },
  ])
}

/** Append an alpha suffix to a hex colour; non-hex input is returned untouched. */
function hexAlpha(color: string, alpha: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(color)
  if (match === null) return color
  const value = Math.round(Math.max(0, Math.min(1, alpha)) * 255).toString(16).padStart(2, '0')
  return '#' + match[1] + value
}

/** Shared cartesian chrome: quiet axes, faint grid, muted labels. */
function axes(theme: ChartTheme, horizontal: boolean, categories: string[]): Option {
  const categoryAxis: Option = {
    type: 'category',
    data: categories,
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { color: theme.textMuted, fontSize: 11 },
    splitLine: { show: false },
  }
  const valueAxis: Option = {
    type: 'value',
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { color: theme.textMuted, fontSize: 11 },
    splitLine: { show: true, lineStyle: { color: theme.grid, width: 1 } },
  }
  return horizontal ? { yAxis: categoryAxis, xAxis: valueAxis } : { xAxis: categoryAxis, yAxis: valueAxis }
}

/** Base option shared by every kind. */
function base(theme: ChartTheme): Option {
  return {
    backgroundColor: 'transparent',
    textStyle: { color: theme.text, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif' },
    grid: { left: 4, right: 12, top: 12, bottom: 4, containLabel: true },
    tooltip: {
      trigger: 'axis',
      backgroundColor: theme.tooltipBackground,
      borderWidth: 0,
      textStyle: { color: theme.tooltipText, fontSize: 12 },
      axisPointer: { type: 'shadow', shadowStyle: { color: theme.grid } },
    },
    legend: {
      show: false,
      icon: 'roundRect',
      itemWidth: 10,
      itemHeight: 10,
      textStyle: { color: theme.textMuted, fontSize: 11 },
    },
    color: [...theme.palette],
  }
}

/** Bar charts: rounded ends, gradient for one series, palette for many. */
function barOption(spec: ChartSpec, theme: ChartTheme): Option {
  const xField = spec.x!
  const yField = spec.y!
  const horizontal = xField.type !== 'nominal' && yField.type === 'nominal'
  const categoryField = horizontal ? yField : xField
  const measureField = horizontal ? xField : yField
  const categories = categoriesOf(spec, categoryField)
  const names = seriesOf(spec)
  const single = names.length === 1

  const series = names.map((name, index) => ({
    type: 'bar',
    name: name === '' ? undefined : name,
    barMaxWidth: 34,
    data: categories.map((category, categoryIndex) => {
      let total = 0
      let found = false
      for (const row of spec.data) {
        if (labelOf(row, categoryField.field) !== category) continue
        if (name !== '' && labelOf(row, spec.series!.field) !== name) continue
        const value = numberOf(row, measureField.field)
        if (value !== undefined) { total += value; found = true }
      }
      if (!found) return undefined
      // A ranked horizontal list reads better with one colour per entry, the way
      // the reference set does it, so the point carries its own style.
      if (single && horizontal) {
        return { value: total, itemStyle: { color: paletteAt(theme, categoryIndex), borderRadius: [0, 8, 8, 0] } }
      }
      return total
    }),
    itemStyle: single
      ? {
          // One series gets a gradient along the bar; several share the palette.
          color: horizontal ? paletteAt(theme, index) : verticalGradient(theme.primaryGradient),
          borderRadius: horizontal ? [0, 8, 8, 0] : [6, 6, 0, 0],
        }
      : {
          color: paletteAt(theme, index),
          borderRadius: horizontal ? [0, 6, 6, 0] : [5, 5, 0, 0],
        },
  }))

  const option: Option = { ...base(theme), ...axes(theme, horizontal, categories), series }
  if (names.length > 1) {
    option.legend = { ...(option.legend as Option), show: true, top: 0, left: 'center' }
    option.grid = { ...(option.grid as Option), top: 30 }
  }
  return option
}

/** Line and area charts: smoothed stroke plus a fading wash. */
function lineOption(spec: ChartSpec, theme: ChartTheme): Option {
  const categories = categoriesOf(spec, spec.x!)
  const names = seriesOf(spec)
  const series = names.map((name, index) => ({
    type: 'line',
    name: name === '' ? undefined : name,
    smooth: true,
    symbol: 'circle',
    symbolSize: 6,
    showSymbol: names.length === 1,
    lineStyle: { width: 2.5, color: paletteAt(theme, index) },
    itemStyle: { color: paletteAt(theme, index), borderWidth: 2, borderColor: theme.surface },
    areaStyle: { color: areaGradient(paletteAt(theme, index)) },
    data: categories.map(category => {
      for (const row of spec.data) {
        if (labelOf(row, spec.x!.field) !== category) continue
        if (name !== '' && labelOf(row, spec.series!.field) !== name) continue
        const value = numberOf(row, spec.y!.field)
        if (value !== undefined) return value
      }
      return undefined
    }),
  }))
  const option: Option = { ...base(theme), ...axes(theme, false, categories), series }
  if (names.length > 1) {
    option.legend = { ...(option.legend as Option), show: true, top: 0, left: 'center' }
    option.grid = { ...(option.grid as Option), top: 30 }
  }
  return option
}

/** Scatter and bubble: translucent discs, no outlines. */
function scatterOption(spec: ChartSpec, theme: ChartTheme): Option {
  const names = seriesOf(spec)
  const grouped = names.map((name, index) => ({
    type: 'scatter',
    name: name === '' ? undefined : name,
    symbolSize: spec.size === undefined
      ? 11
      : (value: number[]) => Math.max(7, Math.min(38, Math.sqrt(Math.abs(value[2] ?? 0)) * 2.6)),
    itemStyle: { color: paletteAt(theme, index), opacity: 0.72 },
    data: spec.data
      .filter(row => name === '' || labelOf(row, spec.series!.field) === name)
      .map(row => [numberOf(row, spec.x!.field) ?? 0, numberOf(row, spec.y!.field) ?? 0, spec.size === undefined ? 0 : numberOf(row, spec.size.field) ?? 0]),
  }))
  const option: Option = { ...base(theme), ...axes(theme, false, []), series: grouped }
  option.xAxis = { type: 'value', axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: theme.textMuted, fontSize: 11 }, splitLine: { show: true, lineStyle: { color: theme.grid } } }
  if (names.length > 1) (option.legend as Option).show = true
  return option
}

/** Pie and donut: thick ring, separated segments, rounded edges. */
function pieOption(spec: ChartSpec, theme: ChartTheme, donut: boolean): Option {
  const categoryField = spec.series ?? spec.x!
  return {
    ...base(theme),
    tooltip: { ...(base(theme).tooltip as Option), trigger: 'item', axisPointer: undefined },
    series: [{
      type: 'pie',
      radius: donut ? ['62%', '96%'] : ['0%', '96%'],
      center: ['50%', '50%'],
      avoidLabelOverlap: true,
      padAngle: 1.2,
      itemStyle: { borderRadius: 4, borderColor: theme.surface, borderWidth: 2 },
      label: { show: false },
      emphasis: { scale: true, scaleSize: 4 },
      data: spec.data.map(row => ({ name: labelOf(row, categoryField.field), value: numberOf(row, spec.value!.field) ?? 0 })),
    }],
  }
}

/** Candles: up/down colours on the body, hairline wicks. */
function candleOption(spec: ChartSpec, theme: ChartTheme): Option {
  const categories = categoriesOf(spec, spec.x!)
  const data = categories.map(category => {
    for (const row of spec.data) {
      if (labelOf(row, spec.x!.field) !== category) continue
      return [
        numberOf(row, 'open') ?? 0,
        numberOf(row, 'close') ?? 0,
        numberOf(row, 'low') ?? 0,
        numberOf(row, 'high') ?? 0,
      ]
    }
    return [0, 0, 0, 0]
  })
  return {
    ...base(theme),
    ...axes(theme, false, categories),
    series: [{
      type: 'candlestick',
      barMaxWidth: 18,
      itemStyle: { color: theme.positive, color0: theme.negative, borderColor: theme.positive, borderColor0: theme.negative },
      data,
    }],
  }
}

/**
 * Translate a neutral chart into an ECharts option.
 * @param spec - validated neutral chart.
 * @param theme - resolved light/dark design tokens.
 */
export function toEchartsOption(spec: ChartSpec, theme: ChartTheme): Option {
  switch (spec.kind) {
    case 'bar': return barOption(spec, theme)
    case 'line':
    case 'area': return lineOption(spec, theme)
    case 'scatter':
    case 'bubble': return scatterOption(spec, theme)
    case 'pie': return pieOption(spec, theme, false)
    case 'donut': return pieOption(spec, theme, true)
    case 'candle': return candleOption(spec, theme)
  }
}