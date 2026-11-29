/** Shared VegaChart catalog definition (schema face for host validation). */
import { z } from 'zod'
import { Catalog, DynamicNumberSchema, DynamicValueSchema, spec, type ComponentApi } from '@a2ui/web_core/v1_0'

/** Catalog id mirrors the upstream A2UI VegaChart catalog definition. */
export const VEGACHART_CATALOG_ID = 'https://a2ui.org/specification/v1_0/catalogs/vegachart/catalog.json'

/** VegaChart component signature: a Vega-Lite spec plus optional pixel height. */
export const VegaChartApi = {
  name: 'VegaChart',
  schema: spec(
    z.object({
      spec: DynamicValueSchema.describe('The Vega-Lite spec to render as a JSON object.'),
      height: DynamicNumberSchema.describe('Optional height of the chart in pixels. Defaults to 290.').optional(),
    }).describe('Displays a Vega or Vega-Lite chart.').strict(),
    { mixins: [], required: ['spec'] },
  ),
} satisfies ComponentApi

/** Schema-only catalog for host-side compile validation (no renderer code). */
export function createVegaCatalogSchema() {
  return new Catalog(VEGACHART_CATALOG_ID, '1.0', [VegaChartApi], [], {
    schemaUri: 'https://json-schema.org/draft/2020-12/schema',
    schemaId: VEGACHART_CATALOG_ID,
    title: 'A2UI VegaChart Catalog',
    description: 'Catalog for rendering Vega-Lite charts in A2UI surfaces.',
  })
}
