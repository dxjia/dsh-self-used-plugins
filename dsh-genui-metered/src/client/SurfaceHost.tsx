/** Self-contained lazy renderer chunk: basic catalog, sequence elements, chart element, streaming compiler. */
import { useEffect, useRef, useState } from 'react'
import { Catalog, MessageProcessor } from '@a2ui/web_core'
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1'
import { A2uiSurface, MarkdownContext, type ReactCatalogComponent } from '@a2ui/react'
import { renderMarkdown } from '@a2ui/markdown-it'
import { A2uiGenerator, CatalogConfig, ExpressFormatFactory } from '@a2ui/agent'
import type { GenuiActionPayload } from '../remote.ts'
import type { GenuiMeta } from './meta.ts'
import { CHART_CATALOG_ID, LEGACY_CHART_CATALOG_ID, VISUAL_CATALOG_ID, VISUAL_COMPONENTS, SUPPORTED_CATALOG_IDS, createVisualCatalog } from '../catalog.ts'
import { GenuiChartElement } from './chart/element.ts'
import { GenuiStepsElement, GenuiTimelineElement } from './sequence/element.ts'

/** Element that draws one contributed component; legacy names reuse the chart element. */
const ELEMENT_BY_COMPONENT: Readonly<Record<string, typeof GenuiChartElement | typeof GenuiTimelineElement | typeof GenuiStepsElement>> = {
  Chart: GenuiChartElement,
  VegaChart: GenuiChartElement,
  Timeline: GenuiTimelineElement,
  Steps: GenuiStepsElement,
}

for (const element of [GenuiChartElement, GenuiTimelineElement, GenuiStepsElement]) {
  if (typeof customElements !== 'undefined' && !customElements.get(element.tagName)) customElements.define(element.tagName, element)
}

/** Implementation entries: a schema signature bound to the element that draws it. */
const visualComponents = VISUAL_COMPONENTS.map(api => {
  const element = ELEMENT_BY_COMPONENT[api.name]
  if (element === undefined) throw new Error('no element registered for component ' + api.name)
  return { ...api, tagName: element.tagName, element }
})

const catalogMeta = (catalogId: string) => ({
  schemaUri: 'https://json-schema.org/draft/2020-12/schema',
  schemaId: catalogId,
  title: 'Visual Catalog',
  description: 'Catalog for rendering neutral charts and sequences in A2UI surfaces.',
})

/** Current catalog; web components so tabs and columns can host them. */
const visualCatalog = new Catalog(VISUAL_CATALOG_ID, '1.0', visualComponents, [], catalogMeta(VISUAL_CATALOG_ID))

/** Pre-sequence catalog id, kept so records persisted earlier still resolve. */
const chartCatalog = new Catalog(CHART_CATALOG_ID, '1.0', visualComponents, [], catalogMeta(CHART_CATALOG_ID))

/** Vega-era catalog id, kept so archived cards still resolve. */
const legacyChartCatalog = new Catalog(LEGACY_CHART_CATALOG_ID, '1.0', visualComponents, [], catalogMeta(LEGACY_CHART_CATALOG_ID))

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
    const instance = new MessageProcessor<ReactCatalogComponent>([basicCatalog, visualCatalog, chartCatalog, legacyChartCatalog], (action: RendererAction) => {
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

/** Streaming compile-side processor, mirroring the host GenuiCompiler catalogs. */
function createLiveProcessor() {
  const basic = new CatalogConfig(basicCatalog)
  const visual = new CatalogConfig(createVisualCatalog())
  const generator = new A2uiGenerator([basic, visual])
  return generator.createProcessor(
    { '1.0': { supportedCatalogIds: [basicCatalog.id, ...SUPPORTED_CATALOG_IDS] } },
    new ExpressFormatFactory(),
  )
}

/** Surface id of a compiled part, or undefined when the part carries none. */
function createdSurfaceId(message: unknown): string | undefined {
  if (typeof message !== 'object' || message === null) return undefined
  const body = (message as { createSurface?: { surfaceId?: unknown } }).createSurface
  return typeof body?.surfaceId === 'string' ? body.surfaceId : undefined
}

/**
 * Render the surface as the model writes the express argument. Nothing settles
 * here: the live surface is process-local and is replaced by the durable card.
 */
export function LiveSurfaceHost({ express }: { readonly express: string }) {
  const [engine] = useState(() => {
    const processor = createLiveProcessor()
    const renderer = new MessageProcessor<ReactCatalogComponent>([basicCatalog, visualCatalog, chartCatalog, legacyChartCatalog], () => {})
    const stream = processor.openStream({ wrapped: false, afterRejectedBlock: 'continue' })
    return { renderer, stream }
  })
  const [, setTick] = useState(0)
  const fedRef = useRef(0)
  const surfaceIdRef = useRef('main')

  useEffect(() => {
    const delta = express.slice(fedRef.current)
    fedRef.current = express.length
    if (delta !== '') {
      try {
        for (const part of engine.stream.feed(delta)) {
          if (part.type !== 'a2ui') continue
          for (const message of part.a2ui) {
            const surfaceId = createdSurfaceId(message)
            if (surfaceId !== undefined) surfaceIdRef.current = surfaceId
          }
          engine.renderer.processMessages(part.a2ui as Parameters<MessageProcessor['processMessages']>[0])
        }
      } catch {
        // The stream ends at a rejected block; the live preview simply stops.
      }
    }
    setTick(previous => previous + 1)
  }, [express, engine])

  const surface = engine.renderer.model.surfacesMap.get(surfaceIdRef.current)
  if (surface === undefined) {
    return <div className="dsh-genui-metered-note">rendering…</div>
  }
  return (
    <MarkdownContext.Provider value={renderMarkdown}>
      <div className="dsh-genui-metered-surface">
        <A2uiSurface surface={surface} />
      </div>
    </MarkdownContext.Provider>
  )
}

export type { GenuiMeta } from './meta.ts'
