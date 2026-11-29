/** A2UI surface rendering for one settled genui_render result. */
import { useEffect, useState } from 'react'
import { MessageProcessor } from '@a2ui/web_core'
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1'
import { A2uiSurface, type ReactCatalogComponent } from '@a2ui/react'
import type { GenuiActionPayload } from '../remote.ts'
import type { GenuiMeta } from './meta.ts'

/** Props of the surface host: durable meta plus the bound action callback. */
export interface SurfaceHostProps {
  readonly meta: GenuiMeta
  readonly onAction: (payload: GenuiActionPayload) => void
}

/** Read one action payload from the renderer's action listener shape. */
interface RendererAction {
  name: string
  surfaceId: string
  sourceComponentId: string
  timestamp: string
  context: Record<string, unknown>
}

/**
 * Render one surface from persisted wire messages. The processor is local to
 * this card: replay reconstructs the view without any host transient state.
 */
export function SurfaceHost({ meta, onAction }: SurfaceHostProps) {
  const [processor] = useState(() => {
    const instance = new MessageProcessor<ReactCatalogComponent>([basicCatalog], (action: RendererAction) => {
      onAction({
        name: action.name,
        surfaceId: action.surfaceId,
        sourceComponentId: action.sourceComponentId,
        timestamp: action.timestamp,
        context: action.context,
      })
    })
    instance.processMessages(meta.messages as Parameters<MessageProcessor['processMessages']>[0])
    return instance
  })
  const [surface, setSurface] = useState(() => processor.model.surfacesMap.get(meta.surfaceId))
  useEffect(() => {
    const sync = () => { setSurface(processor.model.surfacesMap.get(meta.surfaceId)) }
    const created = processor.onSurfaceCreated(sync)
    const deleted = processor.onSurfaceDeleted(sync)
    return () => { created.unsubscribe(); deleted.unsubscribe() }
  }, [processor, meta.surfaceId])
  if (surface === undefined) return null
  return <A2uiSurface surface={surface} />
}

export type { GenuiMeta } from './meta.ts'
