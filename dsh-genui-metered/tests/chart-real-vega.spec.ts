// @vitest-environment jsdom
/** Real runtime (no mock): legacy Vega-Lite records persisted before the rename still render. */
import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vegaEmbed from 'vega-embed'

it('real vega 6 compiles every chart of the real ranking card without a version warning', async () => {
  const meta = JSON.parse(readFileSync(join(import.meta.dirname, '../output/real-meta-a877.json'), 'utf8'))
  const warnings: string[] = []
  const originalWarn = console.warn
  const originalError = console.error
  console.warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')) }
  console.error = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')) }
  try {
    const charts = (meta.messages[0].createSurface.components as { component?: string; spec?: Record<string, unknown> }[]).filter(c => c.component === 'VegaChart')
    expect(charts.length).toBe(4)
    for (const [index, chart] of charts.entries()) {
      const container = document.createElement('div')
      Object.defineProperty(container, 'clientWidth', { value: 640, configurable: true })
      document.body.append(container)
      const result = await vegaEmbed(container, { ...chart.spec, width: 'container', height: 260 } as Parameters<typeof vegaEmbed>[1], { actions: false, renderer: 'svg' })
      expect(container.querySelector('svg')).not.toBeNull()
      expect(result.view).toBeDefined()
      container.remove()
    }
    const versionWarnings = warnings.filter(w => /compiled spec uses Vega v\d/.test(w))
    expect(versionWarnings).toEqual([])
  } finally {
    console.warn = originalWarn
    console.error = originalError
  }
}, 60000)