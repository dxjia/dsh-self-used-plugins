/** Sequence component signatures shared by host validation and the browser catalog. */
import { z } from 'zod'
import { DynamicValueSchema, spec, type ComponentApi } from '@a2ui/web_core/v1_0'

/** Neutral timeline signature: one map carrying a title and ordered entries. */
export const TimelineApi = {
  name: 'Timeline',
  schema: spec(
    z.object({
      spec: DynamicValueSchema.describe('The neutral timeline map: items, each with title, optional at, detail, and status; optional title.'),
    }).describe('Shows ordered events with a time label and a status dot.').strict(),
    { mixins: [], required: ['spec'] },
  ),
} satisfies ComponentApi

/** Neutral step track signature: one map carrying a title, ordered stages, and a current index. */
export const StepsApi = {
  name: 'Steps',
  schema: spec(
    z.object({
      spec: DynamicValueSchema.describe('The neutral steps map: steps, each with title, optional detail and status; optional current and direction.'),
    }).describe('Shows the stages of a process and how far it has got.').strict(),
    { mixins: [], required: ['spec'] },
  ),
} satisfies ComponentApi
