/** Chart component signatures shared by host validation and the browser catalog. */
import { z } from 'zod'
import { DynamicNumberSchema, DynamicValueSchema, spec, type ComponentApi } from '@a2ui/web_core/v1_0'

/** Component name written by releases before the rename; accepted as an alias. */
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
