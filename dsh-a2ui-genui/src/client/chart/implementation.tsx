/** React implementation of VegaChart; the vega runtime loads per chart. */
import { Suspense, lazy } from 'react'
import { useNodeView, type NodeViewProps, type ReactComponentImplementation } from '@a2ui/react'
import { VegaChartApi } from '../../chart/api.ts'

const VegaView = lazy(() => import('./vega-view.tsx').then(m => ({ default: m.VegaView })))

/** Catalog entry: schema plus a React view that lazy-loads the vega chunk. */
export const VegaChartImplementation = {
  ...VegaChartApi,
  render: () => null,
  view: ({ node, buildChild }: NodeViewProps) => {
    const { viewProps } = useNodeView(node, buildChild)
    const spec = viewProps.spec as Record<string, unknown> | undefined
    const height = typeof viewProps.height === 'number' ? viewProps.height : undefined
    if (spec === undefined || typeof spec !== 'object') {
      return <div className="dsh-a2ui-genui-row">chart: missing spec</div>
    }
    return (
      <Suspense fallback={<div className="dsh-a2ui-genui-row">chart loading…</div>}>
        <VegaView spec={spec} height={height} />
      </Suspense>
    )
  },
} satisfies ReactComponentImplementation