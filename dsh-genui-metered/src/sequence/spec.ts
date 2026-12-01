/**
 * Library-neutral sequence contract: ordered content the model describes as data.
 *
 * Two components read it - Timeline (things that happened, each with a time
 * label) and Steps (stages of one process with a current position). Both render
 * from the same four-value status vocabulary, so a card never has to explain
 * colour; the renderer maps status to the host palette.
 */

/** Status a model may write. 'running' is derived from 'current', never authored. */
export type SequenceStatus = 'ok' | 'warn' | 'error' | 'pending'

/** Resolved visual state, which adds the derived running position. */
export type SequenceState = SequenceStatus | 'running'

/** Layout request; 'auto' lets the renderer decide from the box it was given. */
export type SequenceDirection = 'auto' | 'horizontal' | 'vertical'

/** Every status value, for validation and documentation. */
export const SEQUENCE_STATUSES: readonly SequenceStatus[] = ['ok', 'warn', 'error', 'pending']

/** Every direction value, for validation and documentation. */
export const SEQUENCE_DIRECTIONS: readonly SequenceDirection[] = ['auto', 'horizontal', 'vertical']

/** A horizontal step track below this width becomes unreadable, so auto falls back to vertical. */
export const AUTO_HORIZONTAL_MIN_WIDTH = 460

/** Beyond this many steps a horizontal track squeezes labels, so auto falls back to vertical. */
export const AUTO_HORIZONTAL_MAX_STEPS = 6

/** One entry on a timeline. */
export interface TimelineItem {
  /** Caller-formatted time label (for example "09:12" or "12-02"). Not parsed or reformatted. */
  readonly at?: string
  readonly title: string
  readonly detail?: string
  readonly status?: SequenceStatus
}

/** A timeline expressed independently of any renderer. */
export interface TimelineSpec {
  readonly items: readonly TimelineItem[]
  readonly title?: string
}

/** One stage of a process. */
export interface StepItem {
  readonly title: string
  readonly detail?: string
  readonly status?: SequenceStatus
}

/** A step track expressed independently of any renderer. */
export interface StepsSpec {
  readonly steps: readonly StepItem[]
  /** Index of the stage in progress; earlier stages default to ok. */
  readonly current?: number
  readonly title?: string
  readonly direction?: SequenceDirection
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Keep only the neutral fields; unknown or renderer-specific keys are dropped. */
function readText(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined
}

function readStatus(value: unknown): SequenceStatus | undefined {
  return typeof value === 'string' && SEQUENCE_STATUSES.includes(value as SequenceStatus)
    ? value as SequenceStatus
    : undefined
}

function readDirection(value: unknown): SequenceDirection | undefined {
  return typeof value === 'string' && SEQUENCE_DIRECTIONS.includes(value as SequenceDirection)
    ? value as SequenceDirection
    : undefined
}

/** Narrow one timeline entry, or undefined when it carries no title. */
function readTimelineItem(value: unknown): TimelineItem | undefined {
  if (!isObject(value)) return undefined
  const title = readText(value.title)
  if (title === undefined) return undefined
  const at = readText(value.at)
  const detail = readText(value.detail)
  const status = readStatus(value.status)
  return {
    title,
    ...(at === undefined ? {} : { at }),
    ...(detail === undefined ? {} : { detail }),
    ...(status === undefined ? {} : { status }),
  }
}

/** Narrow one stage, or undefined when it carries no title. */
function readStepItem(value: unknown): StepItem | undefined {
  if (!isObject(value)) return undefined
  const title = readText(value.title)
  if (title === undefined) return undefined
  const detail = readText(value.detail)
  const status = readStatus(value.status)
  return {
    title,
    ...(detail === undefined ? {} : { detail }),
    ...(status === undefined ? {} : { status }),
  }
}

/**
 * Validate model-supplied timeline properties.
 * @param value - the resolved component properties.
 * @returns the neutral spec, or undefined when no entry is usable.
 */
export function parseTimelineSpec(value: unknown): TimelineSpec | undefined {
  if (!isObject(value)) return undefined
  if (!Array.isArray(value.items)) return undefined
  const items = value.items.map(readTimelineItem).filter((item): item is TimelineItem => item !== undefined)
  if (items.length === 0) return undefined
  const title = readText(value.title)
  return { items, ...(title === undefined ? {} : { title }) }
}

/**
 * Validate model-supplied step properties.
 * @param value - the resolved component properties.
 * @returns the neutral spec, or undefined when no stage is usable.
 */
export function parseStepsSpec(value: unknown): StepsSpec | undefined {
  if (!isObject(value)) return undefined
  if (!Array.isArray(value.steps)) return undefined
  const steps = value.steps.map(readStepItem).filter((step): step is StepItem => step !== undefined)
  if (steps.length === 0) return undefined
  const title = readText(value.title)
  const direction = readDirection(value.direction)
  const rawCurrent = value.current
  const current = typeof rawCurrent === 'number' && Number.isFinite(rawCurrent)
    ? Math.min(Math.max(Math.trunc(rawCurrent), 0), steps.length - 1)
    : undefined
  return {
    steps,
    ...(title === undefined ? {} : { title }),
    ...(direction === undefined ? {} : { direction }),
    ...(current === undefined ? {} : { current }),
  }
}

/**
 * Resolve each stage to its visual state.
 *
 * An authored status wins; otherwise the current index places the stage, which
 * is what makes a lone current index enough to describe a process in progress.
 * @param spec - a parsed steps spec.
 * @returns one state per stage, in order.
 */
export function resolveStepStates(spec: StepsSpec): readonly SequenceState[] {
  return spec.steps.map((step, index) => {
    if (step.status !== undefined) return step.status
    if (spec.current === undefined) return 'pending'
    if (index < spec.current) return 'ok'
    if (index === spec.current) return 'running'
    return 'pending'
  })
}

/**
 * Count finished stages, used for the progress track and the count label.
 * @param states - resolved states in order.
 * @returns how many are ok.
 */
export function completedSteps(states: readonly SequenceState[]): number {
  return states.filter(state => state === 'ok').length
}

/**
 * Pick the layout for a step track.
 * @param spec - a parsed steps spec.
 * @param width - the measured box width; 0 or less means "not measured yet".
 * @returns horizontal or vertical.
 */
export function resolveStepsDirection(spec: StepsSpec, width: number): 'horizontal' | 'vertical' {
  if (spec.direction === 'horizontal' || spec.direction === 'vertical') return spec.direction
  if (width <= 0) return 'horizontal'
  return width >= AUTO_HORIZONTAL_MIN_WIDTH && spec.steps.length <= AUTO_HORIZONTAL_MAX_STEPS
    ? 'horizontal'
    : 'vertical'
}

/**
 * One-line summary for diagnostics.
 * @param spec - a parsed timeline spec.
 * @returns a short description.
 */
export function describeTimelineSpec(spec: TimelineSpec): string {
  return 'Timeline(' + String(spec.items.length) + ' items)'
}

/**
 * One-line summary for diagnostics.
 * @param spec - a parsed steps spec.
 * @returns a short description.
 */
export function describeStepsSpec(spec: StepsSpec): string {
  const position = spec.current === undefined ? '' : ', current ' + String(spec.current)
  return 'Steps(' + String(spec.steps.length) + ' stages' + position + ')'
}
