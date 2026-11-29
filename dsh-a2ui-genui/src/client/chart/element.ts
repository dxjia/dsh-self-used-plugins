/** VegaChart web component: registrable by both the React renderer and lit renderNode. */
import { css, html, type PropertyValues } from 'lit'
import { A2uiLitElement } from '@a2ui/web_core/v1_0'
import vegaEmbed from 'vega-embed'

/** Default chart height when the surface does not specify one. */
const DEFAULT_HEIGHT = 290

/** Distinct categorical palette for multi-series charts. */
const CATEGORY_PALETTE = ['#5b8ff9', '#61ddaa', '#65789b', '#f6bd16', '#7262fd', '#78d3f8', '#9661bc', '#f6903d', '#008685', '#f08bb4']

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function markType(mark: unknown): string | undefined {
  if (typeof mark === 'string') return mark
  if (isPlainObject(mark)) return typeof mark.type === 'string' ? mark.type : undefined
  return undefined
}

/**
 * Decorates bar charts without mutating the model spec. A quantitative axis
 * whose explicit domain excludes zero needs an explicit baseline datum: the
 * Vega-Lite zero-offset stack otherwise starts bars at zero, producing huge
 * offscreen coordinates and invisible marks after fitting.
 */
export function decorateSpec(spec: Record<string, unknown>): Record<string, unknown> {
  const encoding = isPlainObject(spec.encoding) ? spec.encoding : {}
  if (markType(spec.mark) !== 'bar') return spec
  const nextEncoding: Record<string, unknown> = { ...encoding }
  let changed = false
  let quantitative: string | undefined
  let categorical: string | undefined
  for (const channel of ['x', 'y'] as const) {
    const def = encoding[channel] as { type?: unknown; field?: unknown; scale?: { domain?: unknown } } | undefined
    if (def === null || typeof def !== 'object') continue
    if (def.type === 'quantitative') {
      quantitative = typeof def.field === 'string' ? def.field : undefined
      const domain = def.scale?.domain
      const endChannel = channel === 'x' ? 'x2' : 'y2'
      if (Array.isArray(domain) && domain.length >= 2 && domain.every(value => typeof value === 'number') && !(endChannel in nextEncoding)) {
        const min = domain[0] as number
        const max = domain[domain.length - 1] as number
        const baseline = min > 0 ? min : max < 0 ? max : 0
        if (baseline !== 0) {
          nextEncoding[endChannel] = { datum: baseline }
          changed = true
        }
      }
    } else if (def.type === 'nominal' || def.type === 'ordinal') {
      categorical = typeof def.field === 'string' ? def.field : undefined
    }
  }
  if (quantitative !== undefined && categorical !== undefined && !('color' in nextEncoding)) {
    nextEncoding.color = { field: quantitative, type: 'quantitative', scale: { scheme: 'turbo' }, legend: null }
    changed = true
  }
  return changed ? { ...spec, encoding: nextEncoding } : spec
}

/** Renders one Vega-Lite spec from the surface node; embeds once measurable. */
export class GenuiVegaChartElement extends A2uiLitElement {
  static readonly tagName = 'dsh-genui-vega-chart'

  static override styles = css`
    :host { display: block; width: 100%; }
    .chart { width: 100%; overflow-x: auto; }
    .chart-fallback { font-size: 12px; padding: 8px; color: inherit; }
  `

  private view: { finalize: () => void } | undefined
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

  private async renderChart(): Promise<void> {
    const spec = this.resolvedSpec
    const container = this.container
    if (spec === null || container === null) return
    const generation = ++this.renderToken
    this.hasValidDimensions = true
    this.view?.finalize()
    this.view = undefined
    container.replaceChildren()
    const css = getComputedStyle(document.documentElement)
    const token = (name: string, fallback: string): string => css.getPropertyValue(name).trim() || fallback
    const label = token('--dsw-alias-label-secondary', '#5f6368')
    const title = token('--dsw-alias-label-primary', '#202124')
    const grid = token('--dsw-alias-border-l2', '#e0e0e0')
    const decorated = decorateSpec(spec)
    const resolved = {
      ...decorated,
      width: decorated.width ?? 'container',
      height: this.resolvedHeight,
      autosize: decorated.autosize ?? { type: 'fit', contains: 'padding' },
      config: {
        background: 'transparent',
        range: { category: CATEGORY_PALETTE },
        axis: { labelColor: label, titleColor: title, gridColor: grid, domainColor: grid, labelFontSize: 11, titleFontSize: 12 },
        legend: { labelColor: label, titleColor: title },
        ...(decorated.config !== null && typeof decorated.config === 'object' ? decorated.config as object : {}),
      },
    }
    try {
      const result = await vegaEmbed(container, resolved as Parameters<typeof vegaEmbed>[1], { actions: false, renderer: 'svg' })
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