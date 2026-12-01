// @vitest-environment jsdom
/** Sequence elements: stable tag names and the shared status vocabulary. */
import { describe, expect, it } from 'vitest'
import { GenuiStepsElement, GenuiTimelineElement } from '../src/client/sequence/element.ts'

describe('sequence elements', () => {
  it('declare stable custom element tags', () => {
    expect(GenuiTimelineElement.tagName).toBe('dsh-genui-timeline')
    expect(GenuiStepsElement.tagName).toBe('dsh-genui-steps')
    expect(typeof customElements).toBe('object')
  })

  it('carry shared, timeline, and steps style sheets', () => {
    expect(GenuiTimelineElement.styles).toHaveLength(3)
    expect(GenuiStepsElement.styles).toHaveLength(3)
  })
})
