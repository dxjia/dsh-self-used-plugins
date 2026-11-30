/** Shared chart catalog definition (schema face for host validation). */
import { z } from 'zod'
import { Catalog, DynamicNumberSchema, DynamicValueSchema, spec, type ComponentApi } from '@a2ui/web_core/v1_0'

/** Catalog id for the neutral chart component; it names no renderer. */
export const CHART_CATALOG_ID = 'urn:dsh-genui-metered:catalog:chart:v1'

/** Catalog id persisted by earlier releases, accepted so old cards keep rendering. */
export const LEGACY_CHART_CATALOG_ID = 'https://a2ui.org/specification/v1_0/catalogs/vegachart/catalog.json'

/** Component name written by earlier releases, accepted as an alias. */
export { LEGACY_CHART_COMPONENT } from './spec.ts'
import { LEGACY_CHART_COMPONENT } from './spec.ts'

/** Neutral chart signature: a ChartSpec map plus an optional pixel height. */
export const ChartApi = {
  name: 'Chart',
  schema: spec(
    z.object({
      spec: DynamicValueSchema.describe('The neutral chart map: kind, data, and field references.'),
      height: DynamicNumberSchema.describe('Optional height of the chart in pixels. Defaults to 290.').optional(),
    }).describe('Displays a chart described by the neutral chart contract.').strict(),
    { mixins: [], required: ['spec'] },
  ),
} satisfies ComponentApi

/** Same signature under the pre-rename name, so persisted records still resolve. */
export const LegacyChartApi = {
  name: LEGACY_CHART_COMPONENT,
  schema: ChartApi.schema,
} satisfies ComponentApi

const meta = (catalogId: string) => ({
  schemaUri: 'https://json-schema.org/draft/2020-12/schema',
  schemaId: catalogId,
  title: 'Chart Catalog',
  description: 'Catalog for rendering neutral chart specs in A2UI surfaces.',
})

/** Schema-only catalog for host-side compile validation (no renderer code). */
export function createChartCatalogSchema(): Catalog<ComponentApi> {
  return new Catalog(CHART_CATALOG_ID, '1.0', [ChartApi, LegacyChartApi], [], meta(CHART_CATALOG_ID))
}

/** Schema-only catalog under the legacy id, for records persisted before the rename. */
export function createLegacyChartCatalogSchema(): Catalog<ComponentApi> {
  return new Catalog(LEGACY_CHART_CATALOG_ID, '1.0', [ChartApi, LegacyChartApi], [], meta(LEGACY_CHART_CATALOG_ID))
}