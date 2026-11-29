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
describe('decorateSpec baselines', () => {
  it('starts positive-domain bars at the domain minimum instead of zero', async () => {
    const { decorateSpec } = await import('../src/client/chart/element.ts')
    const result = decorateSpec({
      mark: 'bar',
      encoding: {
        x: { field: 'v', type: 'quantitative', scale: { domain: [1480, 1530] } },
        y: { field: 'm', type: 'nominal' },
      },
    })
    expect(result.encoding).toMatchObject({ x2: { datum: 1480 } })
  })
  it('uses the domain maximum for an all-negative vertical bar domain', async () => {
    const { decorateSpec } = await import('../src/client/chart/element.ts')
    const result = decorateSpec({
      mark: 'bar',
      encoding: {
        x: { field: 'm', type: 'nominal' },
        y: { field: 'v', type: 'quantitative', scale: { domain: [-10, -2] } },
      },
    })
    expect(result.encoding).toMatchObject({ y2: { datum: -2 } })
  })
  it('does not add a baseline when the domain already includes zero', async () => {
    const { decorateSpec } = await import('../src/client/chart/element.ts')
    const spec = {
      mark: 'bar',
      encoding: {
        x: { field: 'v', type: 'quantitative', scale: { domain: [0, 100] } },
        y: { field: 'm', type: 'nominal' },
      },
    }
    const result = decorateSpec(spec)
    expect(result.encoding).not.toHaveProperty('x2')
  })
})
