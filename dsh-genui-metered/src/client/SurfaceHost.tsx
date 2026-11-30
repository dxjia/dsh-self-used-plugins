/** Self-contained lazy renderer chunk: basic catalog, chart element, echarts runtime. */
import { useEffect, useState } from 'react'
import { Catalog, MessageProcessor } from '@a2ui/web_core'
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1'
import { A2uiSurface, MarkdownContext, type ReactCatalogComponent } from '@a2ui/react'
import { renderMarkdown } from '@a2ui/markdown-it'
import type { GenuiActionPayload } from '../remote.ts'
import type { GenuiMeta } from './meta.ts'
import { CHART_CATALOG_ID, LEGACY_CHART_CATALOG_ID, ChartApi, LegacyChartApi } from '../chart/api.ts'
import { GenuiChartElement } from './chart/element.ts'

if (typeof customElements !== 'undefined' && !customElements.get(GenuiChartElement.tagName)) {
  customElements.define(GenuiChartElement.tagName, GenuiChartElement)
}

/** Implementation entries for both the current and pre-rename component names. */
const chartComponents = [ChartApi, LegacyChartApi].map(api => ({
  ...api,
  tagName: GenuiChartElement.tagName,
  element: GenuiChartElement,
}))

const catalogMeta = (catalogId: string) => ({
  schemaUri: 'https://json-schema.org/draft/2020-12/schema',
  schemaId: catalogId,
  title: 'Chart Catalog',
  description: 'Catalog for rendering neutral chart specs in A2UI surfaces.',
})

/** Current chart catalog; a web component so tabs and columns can host it. */
const chartCatalog = new Catalog(CHART_CATALOG_ID, '1.0', chartComponents, [], catalogMeta(CHART_CATALOG_ID))

/** Same renderer under the legacy id, so pre-rename cards still resolve. */
const legacyChartCatalog = new Catalog(LEGACY_CHART_CATALOG_ID, '1.0', chartComponents, [], catalogMeta(LEGACY_CHART_CATALOG_ID))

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
    const instance = new MessageProcessor<ReactCatalogComponent>([basicCatalog, chartCatalog, legacyChartCatalog], (action: RendererAction) => {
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
      <div className="dsh-genui-metered-surface">
        <A2uiSurface surface={surface} />
      </div>
    </MarkdownContext.Provider>
  )
}

export type { GenuiMeta } from './meta.ts'