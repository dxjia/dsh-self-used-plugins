/** Neutral sequence contract: parsing, derived states, and layout choice. */
import { describe, expect, it } from 'vitest'
import {
  AUTO_HORIZONTAL_MAX_STEPS,
  AUTO_HORIZONTAL_MIN_WIDTH,
  completedSteps,
  describeStepsSpec,
  describeTimelineSpec,
  parseStepsSpec,
  parseTimelineSpec,
  resolveStepStates,
  resolveStepsDirection,
} from '../src/sequence/spec.ts'

describe('parseTimelineSpec', () => {
  it('keeps the neutral fields and drops everything else', () => {
    const spec = parseTimelineSpec({
      title: 'Incident',
      items: [{ at: '09:12', title: 'Alert fired', detail: 'P99 800ms', status: 'warn', color: 'red', icon: 'x' }],
    })
    expect(spec).toEqual({
      title: 'Incident',
      items: [{ at: '09:12', title: 'Alert fired', detail: 'P99 800ms', status: 'warn' }],
    })
  })

  it('drops entries without a title and rejects a timeline with none left', () => {
    expect(parseTimelineSpec({ items: [{ detail: 'no title' }] })).toBeUndefined()
    expect(parseTimelineSpec({ items: [] })).toBeUndefined()
    expect(parseTimelineSpec({})).toBeUndefined()
    expect(parseTimelineSpec(null)).toBeUndefined()
  })

  it('ignores an unknown status instead of inventing one', () => {
    const spec = parseTimelineSpec({ items: [{ title: 'a', status: 'done' }] })
    expect(spec?.items[0]).toEqual({ title: 'a' })
  })
})

describe('parseStepsSpec', () => {
  it('clamps current into the track and truncates it', () => {
    const steps = [{ title: 'a' }, { title: 'b' }, { title: 'c' }]
    expect(parseStepsSpec({ steps, current: -3 })?.current).toBe(0)
    expect(parseStepsSpec({ steps, current: 99 })?.current).toBe(2)
    expect(parseStepsSpec({ steps, current: 1.8 })?.current).toBe(1)
  })

  it('drops a direction it does not understand', () => {
    const spec = parseStepsSpec({ steps: [{ title: 'a' }], direction: 'diagonal' })
    expect(spec?.direction).toBeUndefined()
    expect(parseStepsSpec({ steps: [{ title: 'a' }], direction: 'vertical' })?.direction).toBe('vertical')
  })

  it('rejects a track with no usable stage', () => {
    expect(parseStepsSpec({ steps: [] })).toBeUndefined()
    expect(parseStepsSpec({ steps: [{ detail: 'no title' }] })).toBeUndefined()
    expect(parseStepsSpec({ items: [{ title: 'a' }] })).toBeUndefined()
  })
})

describe('resolveStepStates', () => {
  const steps = [{ title: 'a' }, { title: 'b' }, { title: 'c' }]

  it('places every stage by the current index when no status is authored', () => {
    expect(resolveStepStates({ steps, current: 1 })).toEqual(['ok', 'running', 'pending'])
  })

  it('treats a track with no current index as all pending', () => {
    expect(resolveStepStates({ steps })).toEqual(['pending', 'pending', 'pending'])
  })

  it('lets an authored status override the derived position', () => {
    expect(resolveStepStates({ steps: [{ title: 'a', status: 'error' }, { title: 'b' }], current: 1 }))
      .toEqual(['error', 'running'])
  })

  it('counts only finished stages as completed', () => {
    expect(completedSteps(['ok', 'warn', 'error', 'pending', 'running'])).toBe(1)
  })
})

describe('resolveStepsDirection', () => {
  const short = [{ title: 'a' }, { title: 'b' }]

  it('honours an explicit direction regardless of width', () => {
    expect(resolveStepsDirection({ steps: short, direction: 'vertical' }, 900)).toBe('vertical')
    expect(resolveStepsDirection({ steps: short, direction: 'horizontal' }, 200)).toBe('horizontal')
  })

  it('auto picks horizontal only when the box has room', () => {
    expect(resolveStepsDirection({ steps: short }, AUTO_HORIZONTAL_MIN_WIDTH)).toBe('horizontal')
    expect(resolveStepsDirection({ steps: short }, AUTO_HORIZONTAL_MIN_WIDTH - 1)).toBe('vertical')
  })

  it('auto picks vertical once the track has too many stages', () => {
    const long = Array.from({ length: AUTO_HORIZONTAL_MAX_STEPS + 1 }, (_, index) => ({ title: String(index) }))
    expect(resolveStepsDirection({ steps: long }, 900)).toBe('vertical')
    expect(resolveStepsDirection({ steps: short }, 900)).toBe('horizontal')
  })

  it('stays horizontal before the box has been measured', () => {
    expect(resolveStepsDirection({ steps: short }, 0)).toBe('horizontal')
  })
})

describe('diagnostics', () => {
  it('summarises both specs in one line', () => {
    expect(describeTimelineSpec({ items: [{ title: 'a' }, { title: 'b' }] })).toBe('Timeline(2 items)')
    expect(describeStepsSpec({ steps: [{ title: 'a' }], current: 0 })).toBe('Steps(1 stages, current 0)')
    expect(describeStepsSpec({ steps: [{ title: 'a' }] })).toBe('Steps(1 stages)')
  })
})
