/** Vega-Lite chart view: mounts vega-embed; only react and vega in this chunk. */
import { useEffect, useRef } from 'react'
import vegaEmbed from 'vega-embed'

/** Props of one chart: resolved Vega-Lite spec and optional pixel height. */
export interface VegaViewProps {
  readonly spec: Record<string, unknown>
  readonly height?: number | undefined
}

/** Embed one spec; re-embed on spec change; finalize on unmount. */
export function VegaView({ spec, height }: VegaViewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const container = containerRef.current
    if (container === null) return
    let view: { finalize: () => void } | undefined
    let alive = true
    const css = getComputedStyle(document.documentElement)
    const token = (name: string, fallback: string): string => css.getPropertyValue(name).trim() || fallback
    const label = token('--dsw-alias-label-secondary', '#5f6368')
    const title = token('--dsw-alias-label-primary', '#202124')
    const grid = token('--dsw-alias-border-l2', '#e0e0e0')
    const resolved = {
      ...spec,
      width: (spec as { width?: unknown }).width ?? 'container',
      height: typeof height === 'number' ? height : (spec as { height?: unknown }).height ?? 290,
      autosize: (spec as { autosize?: unknown }).autosize ?? { type: 'fit', contains: 'padding' },
      config: {
        background: 'transparent',
        axis: { labelColor: label, titleColor: title, gridColor: grid, domainColor: grid, labelFontSize: 11, titleFontSize: 12 },
        legend: { labelColor: label, titleColor: title },
        ...(spec as { config?: object }).config,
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
  }, [spec, height])
  return <div ref={containerRef} style={{ width: '100%', overflowX: 'auto' }} />
}