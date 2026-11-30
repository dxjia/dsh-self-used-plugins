// @vitest-environment jsdom
/** VegaChart element surface: tag name and color decoration. */
import { describe, expect, it } from 'vitest'
import { GenuiChartElement } from '../src/client/chart/element.ts'

describe('GenuiChartElement', () => {
  it('declares a stable custom element tag', () => {
    expect(GenuiChartElement.tagName).toBe('dsh-genui-chart')
    expect(typeof customElements).toBe('object')
  })
})
