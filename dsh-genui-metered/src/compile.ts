/** Server-side Express DSL compilation and validation over the A2UI agent SDK. */
import { A2uiError, A2uiGenerator, CatalogConfig, ExpressFormatFactory } from '@a2ui/agent'
import type { AgentToRendererMessage } from '@a2ui/agent'
import { basicCatalog } from '@a2ui/web_core/catalogs/basic/v1'
import { LEGACY_CHART_COMPONENT } from './chart/api.ts'
import { CHART_CATALOG_ID, LEGACY_CHART_CATALOG_ID, SUPPORTED_CATALOG_IDS, VISUAL_CATALOG_ID, createVisualCatalog } from './catalog.ts'
import { parseStepsSpec, parseTimelineSpec } from './sequence/spec.ts'
import { HarnessError } from '@deepseek-ai/dsh-error'

/** Expected invalid-spec failure; keeps a stable code on the tool result. */
export class GenuiSpecError extends HarnessError {
  /** @param message - bounded model-facing diagnostic. */
  constructor(message: string, options?: ErrorOptions) {
    super(message, 'GENUI_INVALID_SPEC', options)
  }
}

/** One compiled, validated surface ready for persistence and rendering. */
export interface CompiledSurface {
  readonly surfaceId: string
  readonly catalogId: string
  readonly messages: readonly AgentToRendererMessage[]
  readonly componentCount: number
}

/** Bounds applied to every compile; deployment-varying values come from config. */
export interface CompileLimits {
  readonly maxDslChars: number
  readonly maxComponents: number
}

const DIAGNOSTIC_MAX_CHARS = 600
const SURFACE_DIRECTIVE = /^\s*surface\s*\(/m

/**
 * Compiles A2UI Express programs against the built-in basic v1 catalog.
 * Each parse uses a fresh empty renderer state, so one call can only create
 * its own surface; the instance is safe to share across calls.
 */
export class GenuiCompiler {
  private readonly processor: ReturnType<A2uiGenerator['createProcessor']>

  constructor() {
    const catalog = new CatalogConfig(basicCatalog)
    const visual = new CatalogConfig(createVisualCatalog())
    const generator = new A2uiGenerator([catalog, visual])
    this.processor = generator.createProcessor(
      { '1.0': { supportedCatalogIds: [basicCatalog.id, ...SUPPORTED_CATALOG_IDS] } },
      new ExpressFormatFactory(),
    )
  }

  /**
   * Compile one Express program into validated v1.0 wire messages.
   * @param express - complete DSL program assigning `root`.
   * @param surfaceId - optional surface identifier; mutually exclusive with a `surface(...)` directive in the program.
   * @param limits - character and component bounds.
   * @returns the compiled surface.
   * @throws GenuiSpecError when the program is oversized, ambiguous, or invalid.
   */
  compile(express: string, surfaceId: string | undefined, limits: CompileLimits): CompiledSurface {
    if (express.length > limits.maxDslChars) {
      throw new GenuiSpecError(`The express argument is ${String(express.length)} characters; the limit is ${String(limits.maxDslChars)}. Render a smaller view or answer in plain text.`)
    }
    if (surfaceId !== undefined && SURFACE_DIRECTIVE.test(express)) {
      throw new GenuiSpecError('Pass surfaceId either as the tool argument or as a surface(...) directive in the program, not both.')
    }
    const program = surfaceId !== undefined ? `surface(${JSON.stringify(surfaceId)})\n${express}` : express
    let parts: ReturnType<typeof this.processor.parseResponse>
    try {
      parts = this.processor.parseResponse(program, { wrapped: false })
    } catch (error) {
      if (error instanceof A2uiError) {
        throw new GenuiSpecError(boundDiagnostic(error.message), { cause: error })
      }
      throw error
    }
    const messages = parts.flatMap(part => part.type === 'a2ui' ? part.a2ui : [])
    if (messages.length === 0) {
      throw new GenuiSpecError('The program produced no UI messages. Assign the tree entry point: root = Component(...).')
    }
    let surface = 'main'
    let catalogId = basicCatalog.id
    let componentCount = 0
    for (const message of messages) {
      if ('createSurface' in message) {
        surface = message.createSurface.surfaceId
        catalogId = message.createSurface.catalogId ?? basicCatalog.id
        componentCount += message.createSurface.components?.length ?? 0
      }
      if ('updateComponents' in message) componentCount += message.updateComponents.components.length
    }
    for (const message of messages) {
      const components = 'createSurface' in message ? message.createSurface.components ?? [] : 'updateComponents' in message ? message.updateComponents.components : []
      for (const component of components) {
        const quoted = findQuotedBinding(component)
        if (quoted !== undefined) {
          throw new GenuiSpecError('Quoted "' + quoted + '" is a literal string. Data bindings must be unquoted: write Text(' + quoted + ') instead of Text("' + quoted + '").')
        }
        const isChart = component.component === 'Chart' || component.component === LEGACY_CHART_COMPONENT
        if (isChart && (component as { spec?: unknown }).spec === undefined) {
          throw new GenuiSpecError('Chart requires a spec map: Chart({kind: ..., data: ..., x: ..., y: ...}).')
        }
        if (component.component === 'Timeline' && parseTimelineSpec((component as { spec?: unknown }).spec) === undefined) {
          throw new GenuiSpecError('Timeline requires a spec map with at least one titled item: Timeline({title: ..., items: [{title: ..., at: ..., status: ...}]}).')
        }
        if (component.component === 'Steps' && parseStepsSpec((component as { spec?: unknown }).spec) === undefined) {
          throw new GenuiSpecError('Steps requires a spec map with at least one titled stage: Steps({current: 2, steps: [{title: ..., detail: ...}]}).')
        }
      }
    }
    if (componentCount === 0) {
      throw new GenuiSpecError('The program created no components. Assign root = Component(...).')
    }
    if (componentCount > limits.maxComponents) {
      throw new GenuiSpecError(`The view has ${String(componentCount)} components; the limit is ${String(limits.maxComponents)}. Render a smaller view or answer in plain text.`)
    }
    // The model may still emit the pre-rename component name (older examples and
    // its own history); rewrite it so newly persisted records carry the neutral
    // name and catalog id. Archived records are never recompiled and stay as-is.
    const normalised = messages.map(normaliseMessage)
    return { surfaceId: surface, catalogId: normaliseCatalogId(catalogId), messages: normalised, componentCount }
  }
}

/** Map a superseded catalog id onto the current one; other ids pass through. */
function normaliseCatalogId(catalogId: string): string {
  return catalogId === CHART_CATALOG_ID || catalogId === LEGACY_CHART_CATALOG_ID ? VISUAL_CATALOG_ID : catalogId
}

/** One component with the legacy chart name rewritten to the neutral one. */
function normaliseComponent(component: Record<string, unknown>): Record<string, unknown> {
  return component.component === LEGACY_CHART_COMPONENT ? { ...component, component: 'Chart' } : component
}

/** Rewrite legacy chart names and catalog ids across one wire message. */
function normaliseMessage(message: AgentToRendererMessage): AgentToRendererMessage {
  if ('createSurface' in message) {
    const surface = message.createSurface
    const components = surface.components
    return {
      ...message,
      createSurface: {
        ...surface,
        ...(surface.catalogId === undefined ? {} : { catalogId: normaliseCatalogId(surface.catalogId) }),
        ...(components === undefined ? {} : { components: components.map(item => normaliseComponent(item as Record<string, unknown>)) as typeof components }),
      },
    }
  }
  if ('updateComponents' in message) {
    const update = message.updateComponents
    return {
      ...message,
      updateComponents: {
        ...update,
        components: update.components.map(item => normaliseComponent(item as Record<string, unknown>)) as typeof update.components,
      },
    }
  }
  return message
}

/** Keep one bounded diagnostic; never echo the whole program back to the model. */
function boundDiagnostic(message: string): string {
  const flat = message.replace(/\s+/g, ' ').trim()
  return flat.length <= DIAGNOSTIC_MAX_CHARS ? flat : `${flat.slice(0, DIAGNOSTIC_MAX_CHARS)}…`
}
/** Detect a whole-string literal that looks like an unquoted-binding mistake. */
function findQuotedBinding(value: unknown): string | undefined {
  if (typeof value === 'string') return /^\$[A-Za-z_][A-Za-z0-9_]*$/.test(value) ? value : undefined
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findQuotedBinding(item)
      if (found !== undefined) return found
    }
    return undefined
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (key === 'id' || key === 'component' || key === '@catalogId') continue
      const found = findQuotedBinding(item)
      if (found !== undefined) return found
    }
  }
  return undefined
}