/**
 * The custom catalog every generated surface draws from.
 *
 * An A2UI surface carries one catalog id, so components that must appear in the
 * same card have to live in the same catalog. This module is that single list;
 * the older ids stay registered as aliases so archived records still render.
 */
import { Catalog, type ComponentApi } from '@a2ui/web_core/v1_0'
import { ChartApi, LegacyChartApi } from './chart/api.ts'
import { StepsApi, TimelineApi } from './sequence/api.ts'

/** Current catalog id. It names this plugin, not a renderer or a library. */
export const VISUAL_CATALOG_ID = 'urn:dsh-genui-metered:catalog:visual:v1'

/** Catalog id written before the sequence components existed; accepted so old cards still render. */
export const CHART_CATALOG_ID = 'urn:dsh-genui-metered:catalog:chart:v1'

/** Catalog id persisted by the Vega era; accepted so archived cards still render. */
export const LEGACY_CHART_CATALOG_ID = 'https://a2ui.org/specification/v1_0/catalogs/vegachart/catalog.json'

/** Every component this plugin contributes. All three catalogs carry all of them. */
export const VISUAL_COMPONENTS: ComponentApi[] = [ChartApi, LegacyChartApi, TimelineApi, StepsApi]

/** Catalog ids a compiled surface may carry. */
export const SUPPORTED_CATALOG_IDS: readonly string[] = [VISUAL_CATALOG_ID, CHART_CATALOG_ID, LEGACY_CHART_CATALOG_ID]

const meta = (catalogId: string) => ({
  schemaUri: 'https://json-schema.org/draft/2020-12/schema',
  schemaId: catalogId,
  title: 'Visual Catalog',
  description: 'Catalog for rendering neutral charts and sequences in A2UI surfaces.',
})

/**
 * Build one catalog under a given id.
 * @param catalogId - the catalog id to publish.
 * @returns a schema catalog carrying every contributed component.
 */
export function createVisualCatalog(catalogId: string = VISUAL_CATALOG_ID): Catalog<ComponentApi> {
  return new Catalog(catalogId, '1.0', VISUAL_COMPONENTS, [], meta(catalogId))
}
