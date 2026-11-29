/** Vega-Lite chart view: mounts vega-embed; only react and vega in this chunk. */
import { useEffect, useRef, useState } from 'react'
import vegaEmbed from 'vega-embed'

/** Props of one chart: resolved Vega-Lite spec and optional pixel height. */
export interface VegaViewProps {
  readonly spec: Record<string, unknown>
  readonly height?: number | undefined
}

/** Distinct categorical palette for multi-series charts. */
const CATEGORY_PALETTE = ['#5b8ff9', '#61ddaa', '#65789b', '#f6bd16', '#7262fd', '#78d3f8', '#9661bc', '#f6903d', '#008685', '#f08bb4']

/** Read the mark type from a string or mark object. */
function markType(mark: unknown): string | undefined {
  if (typeof mark === 'string') return mark
  if (mark !== null && typeof mark === 'object') {
    const type = (mark as { type?: unknown }).type
    return typeof type === 'string' ? type : undefined
  }
  return undefined
}

/**
 * Decorates the model-authored spec without mutating it: a single-series bar
 * chart without an explicit color channel gets a quantitative gradient so the
 * bars are not monotonous; multi-series charts keep a distinct palette.
 */
function decorateSpec(spec: Record<string, unknown>): Record<string, unknown> {
  const encoding = (spec.encoding as Record<string, unknown> | undefined) ?? {}
  if (markType(spec.mark) === 'bar' && !('color' in encoding)) {
    let quantitative: string | undefined
    let categorical: string | undefined
    for (const channel of ['x', 'y'] as const) {
      const def = encoding[channel] as { type?: unknown; field?: unknown } | undefined
      if (def === undefined) continue
      if (def.type === 'quantitative') quantitative = typeof def.field === 'string' ? def.field : undefined
      else if (def.type === 'nominal' || def.type === 'ordinal') categorical = typeof def.field === 'string' ? def.field : undefined
    }
    if (quantitative !== undefined && categorical !== undefined) {
      return {
        ...spec,
        encoding: {
          ...encoding,
          color: { field: quantitative, type: 'quantitative', scale: { scheme: 'turbo' }, legend: null },
        },
      }
    }
  }
  return spec
}

/** Embed one spec; re-embed on spec change or when the container becomes visible. */
export function VegaView({ spec, height }: VegaViewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  /** A chart inside a hidden tab mounts at width 0; embed only once measurable. */
  const [visible, setVisible] = useState(typeof ResizeObserver === 'undefined')
  useEffect(() => {
    const container = containerRef.current
    if (container === null || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(entries => {
      const width = entries[0]?.contentRect.width ?? 0
      setVisible(previous => {
        const next = width > 8
        return previous === next ? previous : next
      })
    })
    observer.observe(container)
    return () => { observer.disconnect() }
  }, [])
  useEffect(() => {
    if (!visible) return
    const container = containerRef.current
    if (container === null) return
    let view: { finalize: () => void } | undefined
    let alive = true
    const css = getComputedStyle(document.documentElement)
    const token = (name: string, fallback: string): string => css.getPropertyValue(name).trim() || fallback
    const label = token('--dsw-alias-label-secondary', '#5f6368')
    const title = token('--dsw-alias-label-primary', '#202124')
    const grid = token('--dsw-alias-border-l2', '#e0e0e0')
    const decorated = decorateSpec(spec)
    const resolved = {
      ...decorated,
      width: (decorated as { width?: unknown }).width ?? 'container',
      height: typeof height === 'number' ? height : (decorated as { height?: unknown }).height ?? 290,
      autosize: (decorated as { autosize?: unknown }).autosize ?? { type: 'fit', contains: 'padding' },
      config: {
        background: 'transparent',
        range: { category: CATEGORY_PALETTE },
        axis: { labelColor: label, titleColor: title, gridColor: grid, domainColor: grid, labelFontSize: 11, titleFontSize: 12 },
        legend: { labelColor: label, titleColor: title },
        ...(decorated as { config?: object }).config,
      },
    }
    void vegaEmbed(container, resolved as Parameters<typeof vegaEmbed>[1], { actions: false, renderer: 'svg' })
      .then(result => {
        if (!alive) { result.view.finalize(); return }
        view = result.view
      })
      .catch(error => {
        if (!alive) return
        container.textContent = 'chart render failed: ' + String(error)
      })
    return () => {
      alive = false
      view?.finalize()
    }
  }, [spec, height, visible])
  return <div ref={containerRef} style={{ width: '100%', overflowX: 'auto' }} />
}