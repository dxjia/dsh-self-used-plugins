/** Self-contained lazy renderer chunk: basic catalog, VegaChart element, vega runtime. */
import { useEffect, useState } from 'react'
import { Catalog, MessageProcessor } from '@a2ui/web_core'
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1'
import { A2uiSurface, MarkdownContext, type ReactCatalogComponent } from '@a2ui/react'
import { renderMarkdown } from '@a2ui/markdown-it'
import type { GenuiActionPayload } from '../remote.ts'
import type { GenuiMeta } from './meta.ts'
import { VegaChartApi, VEGACHART_CATALOG_ID } from '../chart/api.ts'
import { GenuiVegaChartElement } from './chart/element.ts'

if (typeof customElements !== 'undefined' && !customElements.get(GenuiVegaChartElement.tagName)) {
  customElements.define(GenuiVegaChartElement.tagName, GenuiVegaChartElement)
}

/** Renderer-face VegaChart catalog; a web component so tabs and columns can host it. */
const vegaCatalog = new Catalog(
  VEGACHART_CATALOG_ID,
  '1.0',
  [{ ...VegaChartApi, tagName: GenuiVegaChartElement.tagName, element: GenuiVegaChartElement }],
  [],
  {
    schemaUri: 'https://json-schema.org/draft/2020-12/schema',
    schemaId: VEGACHART_CATALOG_ID,
    title: 'A2UI VegaChart Catalog',
    description: 'Catalog for rendering Vega-Lite charts in A2UI surfaces.',
  },
)

/** Read one action payload from the renderer's action listener shape. */
interface RendererAction {
  name: string
  surfaceId: string
  sourceComponentId: string
  timestamp: string
  context: Record<string, unknown>
}

/** Props of the surface renderer: durable meta plus the bound action callback. */
export interface SurfaceHostProps {
  readonly meta: GenuiMeta
  readonly onAction: (payload: GenuiActionPayload) => void
}

/** Render one surface from persisted wire messages; replay needs no host state. */
export function SurfaceHost({ meta, onAction }: SurfaceHostProps) {
  const [processor] = useState(() => {
    const instance = new MessageProcessor<ReactCatalogComponent>([basicCatalog, vegaCatalog], (action: RendererAction) => {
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
    sync()
    const created = processor.onSurfaceCreated(sync)
    const deleted = processor.onSurfaceDeleted(sync)
    return () => { created.unsubscribe(); deleted.unsubscribe() }
  }, [processor, meta.surfaceId])
  if (surface === undefined) return null
  return (
    <MarkdownContext.Provider value={renderMarkdown}>
      <A2uiSurface surface={surface} />
    </MarkdownContext.Provider>
  )
}

export type { GenuiMeta } from './meta.ts'