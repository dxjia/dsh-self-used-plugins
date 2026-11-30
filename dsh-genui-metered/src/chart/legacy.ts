/**
 * Migration aid: read the Vega-Lite maps persisted before the swap to ECharts
 * and express them as the neutral contract. This keeps old (pre-release) test
 * sessions viewable without shipping a second chart runtime.
 */
import type { ChartField, ChartKind, ChartSpec } from './spec.ts'

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Read one channel's plain field reference. */
function channelOf(encoding: Record<string, unknown>, channel: string): ChartField | undefined {
  const def = encoding[channel]
  if (!isObject(def)) return undefined
  const field = def.field
  if (typeof field !== 'string' || field === '') return undefined
  const type = def.type === 'nominal' || def.type === 'quantitative' ? def.type : undefined
  return type === undefined ? { field } : { field, type }
}

/** Translate a Vega-Lite sort spec into 'asc' | 'desc'. */
function sortOf(encoding: Record<string, unknown>): 'asc' | 'desc' | undefined {
  for (const channel of ['x', 'y'] as const) {
    const def = encoding[channel]
    if (!isObject(def)) continue
    const sort = def.sort
    if (sort === '-y' || sort === '-x' || sort === 'descending') return 'desc'
    if (sort === 'y' || sort === 'x' || sort === 'ascending') return 'asc'
  }
  return undefined
}

/**
 * Convert a legacy Vega-Lite chart map into a neutral spec.
 * @returns undefined when the map uses features the neutral contract cannot express.
 */
export function fromLegacyVega(spec: unknown): ChartSpec | undefined {
  if (!isObject(spec)) return undefined
  // layered specs (dual axis, candle wicks) have no neutral equivalent yet
  if (Array.isArray(spec.layer)) return undefined
  const data = isObject(spec.data) ? spec.data.values : undefined
  if (!Array.isArray(data) || data.length === 0) return undefined
  if (!data.every(isObject)) return undefined
  const encoding = isObject(spec.encoding) ? spec.encoding : {}
  const mark = typeof spec.mark === 'string' ? spec.mark : isObject(spec.mark) ? spec.mark.type : undefined
  if (typeof mark !== 'string') return undefined

  const x = channelOf(encoding, 'x')
  const y = channelOf(encoding, 'y')
  const series = channelOf(encoding, 'color')
  const size = channelOf(encoding, 'size')
  const sort = sortOf(encoding)
  const base = { data: data as Record<string, unknown>[] }

  const cartesian = (kind: ChartKind): ChartSpec | undefined => {
    if (x === undefined || y === undefined) return undefined
    return { kind, ...base, x, y, ...(series === undefined ? {} : { series }), ...(sort === undefined ? {} : { sort }) }
  }

  switch (mark) {
    case 'bar': return cartesian('bar')
    case 'line': return cartesian('line')
    case 'area': return cartesian('area')
    case 'tick': return cartesian('bar')
    case 'point':
    case 'square': {
      if (x === undefined || y === undefined) return undefined
      return size === undefined
        ? { kind: 'scatter', ...base, x, y, ...(series === undefined ? {} : { series }) }
        : { kind: 'bubble', ...base, x, y, size, ...(series === undefined ? {} : { series }) }
    }
    case 'circle': {
      if (x === undefined || y === undefined) return undefined
      return size === undefined
        ? { kind: 'scatter', ...base, x, y, ...(series === undefined ? {} : { series }) }
        : { kind: 'bubble', ...base, x, y, size, ...(series === undefined ? {} : { series }) }
    }
    case 'arc': {
      // polar charts encode the measure on theta and the category on color
      const value = channelOf(encoding, 'theta') ?? y
      const category = series ?? x
      if (value === undefined || category === undefined) return undefined
      return { kind: 'donut', ...base, value, series: category }
    }
    default:
      return undefined
  }
}
