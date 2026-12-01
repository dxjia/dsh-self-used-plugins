/** Chat-flow renderer for the streaming genui live preview. */
import { Suspense, lazy } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'

const LazyLiveSurfaceHost = lazy(() => import('./SurfaceHost.tsx').then(m => ({ default: m.LiveSurfaceHost })))

type Props = PropsRuntime<'conversation.chat.node', 'genui-live'>

/** Render the surface as it streams, inside the process group. */
export function GenuiLiveNodeView({ node }: Props) {
  return (
    <div className="dsh-genui-metered-live">
      <Suspense fallback={<div className="dsh-genui-metered-row">…</div>}>
        <LazyLiveSurfaceHost express={node.data.express} />
      </Suspense>
    </div>
  )
}
