/**
 * Vega adapter: translates the neutral ChartSpec into a bare Vega-Lite spec.
 * Styling stays in the Vega-specific theme/decorate/polish pass, so this file
 * only decides marks and encodings.
 */
import type { ChartField, ChartSpec } from '../../../chart/spec.ts'
import type { ChartTheme } from '../theme.ts'

/** One field reference as a Vega-Lite channel, defaulting its measurement type. */
function channel(field: ChartField | undefined, fallback: 'nominal' | 'quantitative'): Record<string, unknown> | undefined {
  if (field === undefined) return undefined
  return { field: field.field, type: field.type ?? fallback }
}

/**
 * Order the category axis. Without an explicit request the data order is kept,
 * because Vega-Lite otherwise sorts nominal axes alphabetically, which scrambles
 * time series and any deliberately ordered list.
 */
function withSort(encoding: Record<string, unknown>, spec: ChartSpec): Record<string, unknown> {
  // Decide the orientation from the resolved encoding (which already carries
  // default measurement types), not from the raw spec.
  const horizontal = (encoding.y as { type?: string } | undefined)?.type === 'nominal'
    && (encoding.x as { type?: string } | undefined)?.type === 'quantitative'
  const discrete = horizontal ? 'y' : 'x'
  const measure = horizontal ? 'x' : 'y'
  const current = encoding[discrete]
  if (current === undefined || typeof current !== 'object') return encoding
  const sort = spec.sort === undefined ? null : spec.sort === 'desc' ? '-' + measure : measure
  return { ...encoding, [discrete]: { ...current, sort } }
}

/** Cartesian kinds share one encoding shape. */
function cartesian(spec: ChartSpec, mark: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const encoding: Record<string, unknown> = {}
  const x = channel(spec.x, 'nominal')
  const y = channel(spec.y, 'quantitative')
  if (x !== undefined) encoding.x = x
  if (y !== undefined) encoding.y = y
  const series = channel(spec.series, 'nominal')
  if (series !== undefined) encoding.color = series
  const size = channel(spec.size, 'quantitative')
  if (size !== undefined) encoding.size = { ...size, legend: null }
  return { data: { values: spec.data }, mark, encoding: withSort(encoding, spec), ...extra }
}

/** Pie and donut differ only by a hole. */
function radial(spec: ChartSpec, innerRadius: number): Record<string, unknown> {
  const value = channel(spec.value, 'quantitative')
  const encoding: Record<string, unknown> = { theta: value }
  const category = channel(spec.series, 'nominal') ?? channel(spec.x, 'nominal')
  if (category !== undefined) encoding.color = category
  return {
    data: { values: spec.data },
    mark: { type: 'arc', ...(innerRadius > 0 ? { innerRadius } : { innerRadius: 0 }) },
    encoding,
  }
}

/** Candle charts layer a wick rule under a body bar coloured by direction. */
function candle(spec: ChartSpec, theme: ChartTheme): Record<string, unknown> {
  const x = channel(spec.x, 'nominal')
  const encoding = (y: Record<string, unknown>) => ({ x, ...y })
  return {
    data: { values: spec.data },
    layer: [
      {
        mark: 'rule',
        encoding: encoding({
          y: { field: 'low', type: 'quantitative' },
          y2: { field: 'high' },
          color: {
            condition: { test: 'datum.close >= datum.open', value: theme.positive },
            value: theme.negative,
          },
        }),
      },
      {
        mark: 'bar',
        encoding: encoding({
          y: { field: 'open', type: 'quantitative' },
          y2: { field: 'close' },
          color: {
            condition: { test: 'datum.close >= datum.open', value: theme.positive },
            value: theme.negative,
          },
        }),
      },
    ],
  }
}

/**
 * Translate a neutral chart into a bare Vega-Lite spec.
 * @param spec - validated neutral chart.
 * @param theme - supplies the up/down colours candle bodies need.
 */
export function toVegaLite(spec: ChartSpec, theme: ChartTheme): Record<string, unknown> {
  switch (spec.kind) {
    case 'bar': return cartesian(spec, 'bar')
    case 'line': return cartesian(spec, 'line')
    case 'area': return cartesian(spec, 'area')
    case 'scatter': return cartesian(spec, 'point')
    case 'bubble': return cartesian(spec, 'circle')
    case 'pie': return radial(spec, 0)
    case 'donut': return radial(spec, 62)
    case 'candle': return candle(spec, theme)
  }
}