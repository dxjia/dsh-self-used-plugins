/** VegaChart web component: registrable by both the React renderer and lit renderNode. */
import { css, html, type PropertyValues } from 'lit'
import { A2uiLitElement } from '@a2ui/web_core/v1_0'
import { compile } from 'vega-lite'
import vegaEmbed from 'vega-embed'
import * as echarts from 'echarts/core'
import { BarChart, CandlestickChart, LineChart, PieChart, ScatterChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import { toEchartsOption } from './adapters/echarts.ts'
import { chartConfig, readChartTheme, type ChartTheme } from './theme.ts'
import { isLegacyVegaSpec, parseChartSpec } from '../../chart/spec.ts'
import { toVegaLite } from './adapters/vega.ts'

echarts.use([
  BarChart, LineChart, PieChart, ScatterChart, CandlestickChart,
  GridComponent, TooltipComponent, LegendComponent, SVGRenderer,
])

/** Which adapter renders neutral charts; archived Vega-Lite records always use Vega. */
export const CHART_RENDERER: 'echarts' | 'vega' = 'echarts'

/** Default chart height when the surface does not specify one. */
const DEFAULT_HEIGHT = 290

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Normalised mark descriptor read from a string or object mark. */
function markOf(mark: unknown): { type: string | undefined; object: Record<string, unknown> } {
  if (typeof mark === 'string') return { type: mark, object: {} }
  if (isPlainObject(mark)) return { type: typeof mark.type === 'string' ? mark.type : undefined, object: mark }
  return { type: undefined, object: {} }
}

/** Rebuild a mark as an object carrying the given extra style properties. */
function withMark(mark: unknown, extra: Record<string, unknown>): Record<string, unknown> {
  const { type, object } = markOf(mark)
  return { ...object, ...(type === undefined ? {} : { type }), ...extra }
}

/** Channels present on one encoding, keyed by channel name. */
function channelMap(spec: Record<string, unknown>): Record<string, unknown> {
  return isPlainObject(spec.encoding) ? spec.encoding : {}
}

/** Plain field name of a channel, when it is a direct field reference. */
function fieldNameOf(encoding: Record<string, unknown>, channel: string): string | undefined {
  const def = encoding[channel]
  if (!isPlainObject(def)) return undefined
  return typeof def.field === 'string' ? def.field : undefined
}

/** Whether a channel definition is quantitative. */
function isQuant(encoding: Record<string, unknown>, channel: string): boolean {
  const def = encoding[channel]
  return isPlainObject(def) && def.type === 'quantitative'
}

/** Whether a channel definition is nominal or ordinal. */
function isDiscrete(encoding: Record<string, unknown>, channel: string): boolean {
  const def = encoding[channel]
  return isPlainObject(def) && (def.type === 'nominal' || def.type === 'ordinal')
}

/** Vertical gradient paint used for single-series fills. */
function gradientFill(stops: readonly [string, string]): Record<string, unknown> {
  return {
    gradient: 'linear',
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 1,
    stops: [
      { offset: 0, color: stops[0] },
      { offset: 1, color: stops[1] },
    ],
  }
}

/**
 * Style one bar chart: rounded ends, a gradient for a single series, and an
 * explicit baseline datum whenever the quantitative domain excludes zero (the
 * zero-offset stack would otherwise start bars at zero and push them off-canvas).
 */
function styleBar(spec: Record<string, unknown>, theme: ChartTheme): Record<string, unknown> {
  const encoding: Record<string, unknown> = { ...channelMap(spec) }
  const horizontal = isDiscrete(encoding, 'y') && isQuant(encoding, 'x')
  let changed = false
  for (const channel of ['x', 'y'] as const) {
    if (!isQuant(encoding, channel)) continue
    const def = encoding[channel]
    if (!isPlainObject(def)) continue
    const scale = isPlainObject(def.scale) ? def.scale : undefined
    const domain = scale?.domain
    const baselineChannel = channel === 'x' ? 'x2' : 'y2'
    if (Array.isArray(domain) && domain.length >= 2 && domain.every(v => typeof v === 'number') && !(baselineChannel in encoding)) {
      const min = domain[0] as number
      const max = domain[domain.length - 1] as number
      const baseline = min > 0 ? min : max < 0 ? max : 0
      if (baseline !== 0) {
        encoding[baselineChannel] = { datum: baseline }
        changed = true
      }
    }
  }
  const singleSeries = !('color' in encoding) && !('column' in encoding) && !('row' in encoding)
  // Rounding is applied to the compiled Vega rect instead: setting cornerRadius
  // here makes Vega-Lite wrap every bar in a group whose radius never renders.
  const markExtra: Record<string, unknown> = {}
  const nextEncoding: Record<string, unknown> = { ...encoding }
  const categoryField = fieldNameOf(nextEncoding, horizontal ? 'y' : 'x')
  if (singleSeries && horizontal && categoryField !== undefined) {
    // A ranked horizontal bar list reads better as one colour per entry, which
    // is what the reference set does; a vertical gradient would flatten them
    // into the same teal at these bar heights.
    nextEncoding.color = { field: categoryField, type: 'nominal', legend: null }
    changed = true
  } else if (singleSeries) {
    markExtra.fill = gradientFill(theme.primaryGradient)
  } else {
    markExtra.opacity = 0.92
  }
  return { ...spec, mark: withMark(spec.mark, markExtra), encoding: changed ? nextEncoding : spec.encoding }
}

/** Style one line/area chart: smooth interpolation, a light area wash under lines. */
function styleLine(spec: Record<string, unknown>, theme: ChartTheme): Record<string, unknown> {
  const { type } = markOf(spec.mark)
  const encoding: Record<string, unknown> = { ...channelMap(spec) }
  if (type === 'area') {
    return {
      ...spec,
      mark: withMark(spec.mark, { interpolate: 'monotone', opacity: 0.2, line: true, strokeWidth: 2, color: theme.palette[0] }),
    }
  }
  const layered = Array.isArray(spec.layer)
  const markExtra: Record<string, unknown> = { interpolate: 'monotone', strokeWidth: 2.5 }
  if (!('color' in encoding)) markExtra.color = theme.palette[0]
  if (!('point' in encoding) && !layered) {
    markExtra.point = { filled: true, size: 34, strokeWidth: 2, stroke: theme.surface }
  }
  const lines = { ...spec, mark: withMark(spec.mark, markExtra), encoding }
  const singleSeries = !('color' in encoding) && !('column' in encoding) && !('row' in encoding)
  // A soft wash under a single line is the strongest cue in the reference set.
  if (!layered && singleSeries && isQuant(encoding, 'y')) {
    const area = {
      mark: { type: 'area', interpolate: 'monotone', opacity: 0.16, line: false, clip: true, color: theme.palette[0] },
      encoding,
    }
    const { data, title, transform, ...rest } = spec
    void rest
    return { ...(data === undefined ? {} : { data }), ...(title === undefined ? {} : { title }), ...(transform === undefined ? {} : { transform }), layer: [area, lines] }
  }
  return lines
}

/** Style scatter and bubble marks: soft translucency, no outlines. */
function stylePoint(spec: Record<string, unknown>, theme: ChartTheme): Record<string, unknown> {
  const encoding = channelMap(spec)
  const markExtra: Record<string, unknown> = { opacity: 0.72, filled: true, strokeWidth: 0 }
  if (!('color' in encoding)) markExtra.color = theme.palette[0]
  if (!('size' in encoding)) markExtra.size = 110
  return { ...spec, mark: withMark(spec.mark, markExtra) }
}

/** Style a pie or donut: a thick ring with rounded, slightly separated segments. */
function styleArc(spec: Record<string, unknown>): Record<string, unknown> {
  const mark = markOf(spec.mark)
  const extra: Record<string, unknown> = { padAngle: 0.012, cornerRadius: 4 }
  if (mark.object.innerRadius === undefined && mark.object.radius === undefined) extra.innerRadius = 62
  return { ...spec, mark: withMark(spec.mark, extra) }
}

/** Style candle bodies and wicks: tight rounding, a hairline wick. */
function styleRect(spec: Record<string, unknown>, theme: ChartTheme): Record<string, unknown> {
  const encoding = channelMap(spec)
  if (!('y2' in encoding) && !('x2' in encoding)) return spec
  return {
    ...spec,
    mark: withMark(spec.mark, { cornerRadius: 2, stroke: theme.background, strokeWidth: 0 }),
  }
}

/** Style a wick rule for candle charts. */
function styleRule(spec: Record<string, unknown>): Record<string, unknown> {
  return { ...spec, mark: withMark(spec.mark, { strokeWidth: 1.5 }) }
}

/** Apply the style pass to one spec, recursing into layered and faceted specs. */
function styleOne(spec: Record<string, unknown>, theme: ChartTheme): Record<string, unknown> {
  if (Array.isArray(spec.layer)) {
    return { ...spec, layer: spec.layer.map(inner => isPlainObject(inner) ? styleOne(inner, theme) : inner) }
  }
  if (isPlainObject(spec.spec)) {
    return { ...spec, spec: styleOne(spec.spec, theme) }
  }
  const { type } = markOf(spec.mark)
  switch (type) {
    case 'bar': return styleBar(spec, theme)
    case 'line': return styleLine(spec, theme)
    case 'area': return styleLine(spec, theme)
    case 'point':
    case 'circle':
    case 'square': return stylePoint(spec, theme)
    case 'arc': return styleArc(spec)
    case 'rect': return styleRect(spec, theme)
    case 'rule': return styleRule(spec)
    default: return spec
  }
}

/**
 * Decorates a model-authored spec without mutating it: shapes, gradients, and
 * per-mark polish are applied here so the model only supplies data and
 * encodings. A theme is required for surface-aware colours.
 */
export function decorateSpec(spec: Record<string, unknown>, theme: ChartTheme = readChartTheme()): Record<string, unknown> {
  return styleOne(spec, theme)
}

/** Orientation and series shape of one bar chart, derived from its encoding. */
export interface ChartIntent {
  readonly kind: 'bar' | 'other'
  readonly horizontal: boolean
  readonly singleSeries: boolean
  readonly stacked: boolean
}

/** Inspect a Vega-Lite spec to decide what the compiled Vega marks should look like. */
export function chartIntent(spec: Record<string, unknown>): ChartIntent {
  const { type } = markOf(spec.mark)
  const encoding = channelMap(spec)
  const horizontal = isDiscrete(encoding, 'y') && isQuant(encoding, 'x')
  const singleSeries = !('color' in encoding) && !('column' in encoding) && !('row' in encoding)
  const stacked = Array.isArray(spec.layer)
    ? spec.layer.some(inner => isPlainObject(inner) && chartIntent(inner).stacked)
    : isPlainObject(encoding.y) && encoding.y.stack !== null && encoding.y.stack !== undefined
  return { kind: type === 'bar' ? 'bar' : 'other', horizontal, singleSeries, stacked }
}

/** Every mark of a compiled Vega spec, depth first. */
function vegaMarks(marks: unknown[]): Record<string, unknown>[] {
  const found: Record<string, unknown>[] = []
  for (const mark of marks) {
    if (!isPlainObject(mark)) continue
    found.push(mark)
    if (Array.isArray(mark.marks)) found.push(...vegaMarks(mark.marks))
  }
  return found
}

/** Set a literal encode value only when the author left it unset. */
function defaultEncode(mark: Record<string, unknown>, channel: string, value: unknown): void {
  const encode = isPlainObject(mark.encode) ? mark.encode : {}
  const update = isPlainObject(encode.update) ? encode.update as Record<string, unknown> : {}
  if (channel in update) return
  update[channel] = { value }
  encode.update = update
  mark.encode = encode
}

/**
 * Polish an already compiled Vega spec: rounding is written straight onto the
 * rect marks (Vega-Lite's own cornerRadius property wraps bars in a group where
 * the radius never paints), axis titles are hidden unless the author set one,
 * and gradient paints are flipped so the bright stop sits at the top.
 */
export function polishVegaSpec(vega: Record<string, unknown>, intent: ChartIntent, theme: ChartTheme): void {
  if (Array.isArray(vega.marks)) {
    for (const mark of vegaMarks(vega.marks)) {
      // Horizontal entries are rounded even when coloured per category; stacked
      // vertical bars stay square so the segments read as one column.
      if (mark.type === 'rect' && intent.kind === 'bar' && (intent.horizontal || intent.singleSeries)) {
        if (intent.horizontal) {
          // Rounded ends on a horizontal bar read as a pill.
          defaultEncode(mark, 'cornerRadiusTopRight', 8)
          defaultEncode(mark, 'cornerRadiusBottomRight', 8)
        } else {
          defaultEncode(mark, 'cornerRadiusTopLeft', 6)
          defaultEncode(mark, 'cornerRadiusTopRight', 6)
        }
      }
      if (mark.type === 'line' || mark.type === 'area') {
        defaultEncode(mark, 'stroke', theme.palette[0])
      }
      if (mark.type === 'symbol') {
        defaultEncode(mark, 'fill', theme.palette[0])
        defaultEncode(mark, 'stroke', theme.surface)
      }
      if (mark.type === 'group') {
        // Vega paints a grey frame around every group; an explicit transparent
        // stroke is required because a removed property falls back to #ddd.
        const encode = isPlainObject(mark.encode) ? mark.encode : {}
        const update = isPlainObject(encode.update) ? encode.update as Record<string, unknown> : {}
        update.stroke = { value: 'transparent' }
        update.strokeWidth = { value: 0 }
        encode.update = update
        mark.encode = encode
      }
    }
  }
  if (Array.isArray(vega.axes)) {
    for (const axis of vega.axes) {
      if (!isPlainObject(axis)) continue
      // Vega-Lite titles axes after their field name, which reads as noise,
      // and draws a domain line plus ticks the design does not use.
      axis.title = null
      axis.domain = false
      axis.ticks = false
    }
  }
  if (Array.isArray(vega.scales)) {
    const y = vega.scales.find(scale => isPlainObject(scale) && scale.name === 'y')
    if (isPlainObject(y) && intent.kind === 'bar' && !intent.singleSeries && y.zero === undefined) y.zero = true
  }
}

/** Renders one Vega-Lite spec from the surface node; embeds once measurable. */
export class GenuiChartElement extends A2uiLitElement {
  static readonly tagName = 'dsh-genui-chart'

  static override styles = css`
    :host { display: block; width: 100%; }
    .chart { width: 100%; overflow-x: auto; }
    .chart-fallback { font-size: 12px; padding: 8px; color: inherit; }
  `

  private view: { finalize: () => void } | undefined
  private chart: { setOption: (option: unknown) => void; resize: () => void; dispose: () => void } | undefined
  private resizeObserver: ResizeObserver | undefined
  private containerWidth = 0
  private hasValidDimensions = false
  /** Render generation; a stale async embed finalizes itself instead of writing. */
  private renderToken = 0

  private get resolvedSpec(): Record<string, unknown> | null {
    const raw = this.controller?.props?.spec
    return isPlainObject(raw) ? raw : null
  }

  private get resolvedHeight(): number {
    const raw = this.controller?.props?.height
    return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_HEIGHT
  }

  /** Usable pixel width of the chart container, with a sane floor. */
  private measuredWidth(container: HTMLElement): number {
    const width = container.getBoundingClientRect().width
    // Reserve room for axis labels and padding so content is never clipped.
    return width > 40 ? Math.max(240, Math.floor(width) - 14) : 560
  }

  private get container(): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>('.chart')
  }

  override render() {
    return html`<div class="chart" style="height: ${this.resolvedHeight}px; min-height: ${this.resolvedHeight}px;"></div>`
  }

  override firstUpdated(): void { this.observeContainer() }

  override connectedCallback(): void {
    super.connectedCallback()
    if (this.hasUpdated) this.observeContainer()
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback()
    this.resizeObserver?.disconnect()
    this.resizeObserver = undefined
    this.hasValidDimensions = false
    this.view?.finalize()
    this.view = undefined
    this.chart?.dispose()
    this.chart = undefined
    this.container?.replaceChildren()
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed)
    // Re-render on every controller update (node swap on tab switch reuses this
    // element instance without reconnecting it), independent of the size gate.
    void this.renderChart()
  }

  private observeContainer(): void {
    const container = this.container
    if (container === null) return
    this.resizeObserver?.disconnect()
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(entries => {
        for (const entry of entries) {
          const width = entry.contentRect.width
          if (width > 0) {
            const changed = Math.round(width) !== this.containerWidth
            this.containerWidth = Math.round(width)
            this.hasValidDimensions = true
            if (changed) void this.renderChart()
          } else {
            this.hasValidDimensions = false
          }
        }
      })
      this.resizeObserver.observe(container)
    }
    const check = (attempt: number): void => {
      if (!this.isConnected || this.hasValidDimensions) return
      const rect = container.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        this.containerWidth = Math.round(rect.width)
        this.hasValidDimensions = true
        void this.renderChart()
      } else if (attempt < 2) {
        requestAnimationFrame(() => { check(attempt + 1) })
      }
    }
    requestAnimationFrame(() => { check(0) })
  }

  /** Render one neutral chart with ECharts (synchronous, no async races). */
  private renderEcharts(spec: NonNullable<ReturnType<typeof parseChartSpec>>, theme: ChartTheme, container: HTMLElement): void {
    this.view?.finalize()
    this.view = undefined
    this.chart?.dispose()
    this.chart = undefined
    container.replaceChildren()
    const width = this.measuredWidth(container)
    try {
      const instance = echarts.init(container, undefined, { renderer: 'svg', width, height: this.resolvedHeight })
      instance.setOption(toEchartsOption(spec, theme))
      this.chart = instance as unknown as typeof this.chart
    } catch (error) {
      container.replaceChildren()
      const fallback = document.createElement('div')
      fallback.className = 'chart-fallback'
      fallback.textContent = 'chart render failed: ' + String(error)
      container.append(fallback)
    }
  }

  private async renderChart(): Promise<void> {
    const spec = this.resolvedSpec
    const container = this.container
    if (spec === null || container === null) return
    const generation = ++this.renderToken
    this.hasValidDimensions = true
    this.view?.finalize()
    this.view = undefined
    container.replaceChildren()
    const theme = readChartTheme()
    // Neutral specs render through ECharts; archived Vega-Lite maps keep the
    // Vega path so old cards still work.
    const neutral = parseChartSpec(spec)
    let baseSpec: Record<string, unknown> | undefined
    if (neutral !== undefined) {
      if (CHART_RENDERER === 'echarts') {
        this.renderEcharts(neutral, theme, container)
        return
      }
      baseSpec = toVegaLite(neutral, theme)
    } else if (isLegacyVegaSpec(spec)) {
      baseSpec = spec
    }
    if (baseSpec === undefined) {
      container.textContent = 'chart spec is neither a ChartSpec nor a Vega-Lite spec'
      return
    }
    const decorated = decorateSpec(baseSpec, theme)
    // Compile to Vega first so mark-level polish (bar rounding, series colour)
    // can be written where it actually paints; fall back to the Vega-Lite spec
    // when the model's spec does not compile.
    // An explicit width keeps Vega-Lite from emitting a step-based width
    // signal (category count × 20px), which would pin the plot to a sliver.
    const width = this.measuredWidth(container)
    let base: Record<string, unknown>
    try {
      const compiled = compile({ ...decorated, width } as never).spec as unknown as Record<string, unknown>
      polishVegaSpec(compiled, chartIntent(decorated), theme)
      base = compiled
    } catch {
      base = { ...decorated, width }
    }
    const authorConfig = isPlainObject(base.config) ? base.config : {}
    const resolved = {
      ...base,
      // A compiled Vega spec carries its own white background and a fixed
      // width; the card needs a transparent canvas that tracks the container.
      background: 'transparent',
      height: this.resolvedHeight,
      autosize: { type: 'fit', contains: 'padding' },
      config: {
        ...chartConfig(theme),
        ...authorConfig,
        axis: {
          ...(chartConfig(theme).axis as Record<string, unknown>),
          ...(isPlainObject(authorConfig.axis) ? authorConfig.axis : {}),
        },
        legend: {
          ...(chartConfig(theme).legend as Record<string, unknown>),
          ...(isPlainObject(authorConfig.legend) ? authorConfig.legend : {}),
        },
      },
    }
    try {
      const result = await vegaEmbed(container, resolved as unknown as Parameters<typeof vegaEmbed>[1], { actions: false, renderer: 'svg' })
      if (generation !== this.renderToken || !this.isConnected) { result.view.finalize(); return }
      this.view = { finalize: () => { result.view.finalize() } }
    } catch (error) {
      if (generation !== this.renderToken) return
      container.replaceChildren()
      const fallback = document.createElement('div')
      fallback.className = 'chart-fallback'
      fallback.textContent = 'chart render failed: ' + String(error)
      container.append(fallback)
    }
  }
}