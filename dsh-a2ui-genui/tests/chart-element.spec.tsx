// @vitest-environment jsdom
/** VegaChart element surface: tag name and color decoration. */
import { describe, expect, it } from 'vitest'
import { GenuiVegaChartElement } from '../src/client/chart/element.ts'

describe('GenuiVegaChartElement', () => {
  it('declares a stable custom element tag', () => {
    expect(GenuiVegaChartElement.tagName).toBe('dsh-genui-vega-chart')
    expect(typeof customElements).toBe('object')
  })
})
