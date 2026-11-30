/** Chart element: renders a neutral ChartSpec with ECharts, sized to its box. */
import { css, html, type PropertyValues } from 'lit'
import { A2uiLitElement } from '@a2ui/web_core/v1_0'
import * as echarts from 'echarts/core'
import { BarChart, CandlestickChart, LineChart, PieChart, ScatterChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import { parseChartSpec } from '../../chart/spec.ts'
import { fromLegacyVega } from '../../chart/legacy.ts'
import { toEchartsOption } from './adapters/echarts.ts'
import { readChartTheme } from './theme.ts'

echarts.use([
  BarChart, LineChart, PieChart, ScatterChart, CandlestickChart,
  GridComponent, TooltipComponent, LegendComponent, SVGRenderer,
])

/** Default chart height when the surface does not specify one. */
const DEFAULT_HEIGHT = 290

/** The slice of the ECharts instance this element uses. */
interface ChartInstance {
  setOption: (option: unknown) => void
  resize: () => void
  dispose: () => void
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Renders one chart from the surface node; remeasures on container resize. */
export class GenuiChartElement extends A2uiLitElement {
  static readonly tagName = 'dsh-genui-chart'

  static override styles = css`
    :host { display: block; width: 100%; }
    .chart { width: 100%; }
    .chart-fallback { font-size: 12px; padding: 8px; color: inherit; }
  `

  private chart: ChartInstance | undefined
  private resizeObserver: ResizeObserver | undefined
  private containerWidth = 0
  private hasValidDimensions = false
  /** Identity of the currently drawn spec, so a resize does not rebuild it. */
  private renderedKey: string | undefined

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
    this.chart?.dispose()
    this.chart = undefined
    this.container?.replaceChildren()
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed)
    // Re-render on every controller update: a tab switch swaps the node without
    // reconnecting the element, so nothing else would trigger a redraw.
    this.renderChart()
  }

  private observeContainer(): void {
    const container = this.container
    if (container === null) return
    this.resizeObserver?.disconnect()
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(entries => {
        for (const entry of entries) {
          const width = entry.contentRect.width
          if (width <= 0) { this.hasValidDimensions = false; continue }
          const changed = Math.round(width) !== this.containerWidth
          this.containerWidth = Math.round(width)
          this.hasValidDimensions = true
          if (changed) this.renderChart()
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
        this.renderChart()
      } else if (attempt < 2) {
        requestAnimationFrame(() => { check(attempt + 1) })
      }
    }
    requestAnimationFrame(() => { check(0) })
  }

  /** Usable pixel width of the chart container, with a sane floor. */
  private measuredWidth(container: HTMLElement): number {
    const width = container.getBoundingClientRect().width
    // Reserve room for axis labels and padding so content is never clipped.
    return width > 40 ? Math.max(240, Math.floor(width) - 14) : 560
  }

  private renderChart(): void {
    const container = this.container
    if (container === null) return
    const raw = this.resolvedSpec
    if (raw === null) return
    // Neutral specs render directly; records persisted before the swap are
    // translated on the fly so no second chart runtime is needed.
    const spec = parseChartSpec(raw) ?? fromLegacyVega(raw)
    const key = spec === undefined ? undefined : JSON.stringify(spec) + '|' + String(this.resolvedHeight)
    if (spec !== undefined && this.chart !== undefined && key === this.renderedKey) {
      // Only the box changed: resizing keeps the chart and skips the animation.
      try { this.chart.resize(); return } catch { /* fall through and rebuild */ }
    }
    this.chart?.dispose()
    this.chart = undefined
    this.renderedKey = undefined
    container.replaceChildren()
    if (spec === undefined) {
      const fallback = document.createElement('div')
      fallback.className = 'chart-fallback'
      fallback.textContent = 'chart: unsupported spec'
      container.append(fallback)
      return
    }
    const theme = readChartTheme()
    const width = this.measuredWidth(container)
    try {
      const instance = echarts.init(container, undefined, { renderer: 'svg', width, height: this.resolvedHeight })
      instance.setOption(toEchartsOption(spec, theme) as never)
      this.chart = instance as unknown as ChartInstance
      this.renderedKey = key
    } catch (error) {
      container.replaceChildren()
      const fallback = document.createElement('div')
      fallback.className = 'chart-fallback'
      fallback.textContent = 'chart render failed: ' + String(error)
      container.append(fallback)
    }
  }
}