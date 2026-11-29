/** Thin lazy gate: the A2UI renderer lives in a self-contained chunk. */
import { Suspense, lazy } from 'react'
import type { GenuiActionPayload } from '../remote.ts'
import type { GenuiMeta } from './meta.ts'

/** Props of the surface host: durable meta plus the bound action callback. */
export interface SurfaceHostProps {
  readonly meta: GenuiMeta
  readonly onAction: (payload: GenuiActionPayload) => void
}

const SurfaceRenderer = lazy(() => import('./chart/support.tsx').then(m => ({ default: m.SurfaceRenderer })))

/** Render one surface; renderer and chart runtime load in self-contained chunks. */
export function SurfaceHost({ meta, onAction }: SurfaceHostProps) {
  return (
    <Suspense fallback={<div className="dsh-a2ui-genui-row">rendering…</div>}>
      <SurfaceRenderer meta={meta} onAction={onAction} />
    </Suspense>
  )
}

export type { GenuiMeta } from './meta.ts'
