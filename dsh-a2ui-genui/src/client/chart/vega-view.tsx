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
    const resolved = typeof height === 'number' ? { ...spec, height } : spec
    void vegaEmbed(container, resolved, { actions: false, renderer: 'svg' })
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
