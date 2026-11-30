/**
 * Library-neutral chart contract: the only chart shape the model is asked to
 * produce. Adapters translate it to a concrete library, so swapping the
 * renderer never changes the model-facing format or persisted records.
 */

/** Chart shapes the contract understands. */
export type ChartKind = 'bar' | 'line' | 'area' | 'scatter' | 'bubble' | 'pie' | 'donut' | 'candle'

/** Every supported kind, used for validation and documentation. */
export const CHART_KINDS: readonly ChartKind[] = ['bar', 'line', 'area', 'scatter', 'bubble', 'pie', 'donut', 'candle']

/** One encoded field reference. */
export interface ChartField {
  readonly field: string
  /** Categorical unless stated otherwise; adapters infer a default per kind. */
  readonly type?: 'nominal' | 'quantitative'
}

/** A chart expressed independently of any rendering library. */
export interface ChartSpec {
  readonly kind: ChartKind
  /** Row objects; inline values only. */
  readonly data: readonly Record<string, unknown>[]
  /** Category or continuous axis. */
  readonly x?: ChartField
  /** Measure axis for cartesian kinds. */
  readonly y?: ChartField
  /** Measure for pie/donut, where there is no cartesian axis. */
  readonly value?: ChartField
  /** Second category that splits the data into coloured series. */
  readonly series?: ChartField
  /** Bubble radius measure. */
  readonly size?: ChartField
  /** Category order; 'desc' ranks largest first. */
  readonly sort?: 'asc' | 'desc'
  readonly title?: string
}

/** Component name written by releases before the rename; accepted and rewritten. */
export const LEGACY_CHART_COMPONENT = 'VegaChart'

/** Candle rows use these fixed column names. */
export const CANDLE_FIELDS = ['open', 'high', 'low', 'close'] as const

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Narrow one field reference, rejecting anything the adapters cannot honour. */
function readField(value: unknown): ChartField | undefined {
  if (!isObject(value)) return undefined
  const field = value.field
  if (typeof field !== 'string' || field === '') return undefined
  const type = value.type === 'nominal' || value.type === 'quantitative' ? value.type : undefined
  return type === undefined ? { field } : { field, type }
}

/** Kind preset: which channels a kind requires. */
const REQUIRED: Record<ChartKind, readonly ('x' | 'y' | 'value' | 'size')[]> = {
  bar: ['x', 'y'],
  line: ['x', 'y'],
  area: ['x', 'y'],
  scatter: ['x', 'y'],
  bubble: ['x', 'y', 'size'],
  pie: ['value'],
  donut: ['value'],
  candle: ['x'],
}

/**
 * Validate a model-supplied chart map against the neutral contract.
 * Unknown keys are ignored; missing required channels yield undefined so the
 * caller can surface a clear error instead of rendering something wrong.
 */
export function parseChartSpec(value: unknown): ChartSpec | undefined {
  if (!isObject(value)) return undefined
  const kind = value.kind
  if (typeof kind !== 'string' || !CHART_KINDS.includes(kind as ChartKind)) return undefined
  const typedKind = kind as ChartKind
  const data = value.data
  if (!Array.isArray(data) || data.length === 0) return undefined
  if (!data.every(isObject)) return undefined
  const x = readField(value.x)
  const y = readField(value.y)
  const measure = readField(value.value)
  const series = readField(value.series)
  const size = readField(value.size)
  const channels = { x, y, value: measure, size } as const
  for (const channel of REQUIRED[typedKind]) {
    if (channels[channel] === undefined) return undefined
  }
  if (typedKind === 'candle') {
    const first = data[0]!
    for (const name of CANDLE_FIELDS) {
      if (typeof first[name] !== 'number') return undefined
    }
  }
  const sort = value.sort === 'asc' || value.sort === 'desc' ? value.sort : undefined
  return {
    kind: typedKind,
    data: data as Record<string, unknown>[],
    ...(x === undefined ? {} : { x }),
    ...(y === undefined ? {} : { y }),
    ...(measure === undefined ? {} : { value: measure }),
    ...(series === undefined ? {} : { series }),
    ...(size === undefined ? {} : { size }),
    ...(sort === undefined ? {} : { sort }),
    ...(typeof value.title === 'string' ? { title: value.title } : {}),
  }
}

/** True when a persisted spec predates the neutral contract (raw Vega-Lite). */
export function isLegacyVegaSpec(value: unknown): boolean {
  if (!isObject(value)) return false
  if (typeof value.kind === 'string') return false
  return 'mark' in value || 'layer' in value || 'encoding' in value
}

/** One-line summary for diagnostics and error messages. */
export function describeChartSpec(spec: ChartSpec): string {
  const channels = [spec.x, spec.y, spec.value, spec.series, spec.size]
    .filter((field): field is ChartField => field !== undefined)
    .map(field => field.field)
  return spec.kind + '(' + channels.join(', ') + ')'
}