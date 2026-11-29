/** Compiler and tool behavior over golden Express programs. */
import { describe, expect, it } from 'vitest'
import { GenuiCompiler, GenuiSpecError } from '../src/compile.ts'
import { applyGenuiTool } from '../src/tool.ts'
import { defineTool } from '@deepseek-ai/dsh-tools'

const LIMITS = { maxDslChars: 8000, maxComponents: 64 }
const compiler = new GenuiCompiler()

describe('GenuiCompiler', () => {
  it('compiles a golden card program into one createSurface message', () => {
    const result = compiler.compile('root = Card(Column([Text("Hello A2UI"), Button(Text("Go"), action=Event("go", {x: 1}))]))', undefined, LIMITS)
    expect(result.componentCount).toBe(5)
    expect(result.messages).toHaveLength(1)
    const message = result.messages[0]
    if (!('createSurface' in message)) throw new Error('expected createSurface')
    expect(message.createSurface.surfaceId).toBe('main')
    expect(message.version).toBe('1.0')
  })

  it('honors the surfaceId argument', () => {
    const result = compiler.compile('root = Text("Hi")', 'my_card', LIMITS)
    expect(result.surfaceId).toBe('my_card')
  })

  it('rejects surfaceId argument combined with a surface directive', () => {
    expect(() => compiler.compile('surface("a")\nroot = Text("Hi")', 'b', LIMITS)).toThrow(GenuiSpecError)
  })

  it('rejects unknown components with a bounded diagnostic', () => {
    try {
      compiler.compile('root = NoSuchComponent(1)', undefined, LIMITS)
      throw new Error('expected failure')
    } catch (error) {
      expect(error).toBeInstanceOf(GenuiSpecError)
      expect((error as GenuiSpecError).code).toBe('GENUI_INVALID_SPEC')
      expect((error as Error).message.length).toBeLessThanOrEqual(601)
    }
  })

  it('rejects oversized programs and component counts', () => {
    expect(() => compiler.compile('root = Text("x")', undefined, { ...LIMITS, maxDslChars: 5 })).toThrow(/limit/)
    const many = 'root = Column([' + Array.from({ length: 70 }, (_, i) => `Text("t${String(i)}")`).join(',') + '])'
    expect(() => compiler.compile(many, undefined, LIMITS)).toThrow(/components/)
  })

  it('rejects programs without a root assignment', () => {
    expect(() => compiler.compile('x = Text("orphan")', undefined, LIMITS)).toThrow(GenuiSpecError)
  })
})

describe('genui_render tool', () => {
  function registeredTool() {
    let definition: ReturnType<typeof defineTool> | undefined
    const ctx = { tools: { register: (tool: ReturnType<typeof defineTool>) => { definition = tool; return () => {} } } }
    applyGenuiTool(ctx as never, { ...LIMITS, maxConsecutiveFailures: 2 }, compiler)
    if (definition === undefined) throw new Error('tool not registered')
    return definition
  }
  const exec = { signal: new AbortController().signal } as never

  it('returns a minimal model rendering and durable presentation meta', async () => {
    const tool = registeredTool()
    const value = await tool.execute({ express: 'root = Text("Hi")', title: 'Greeting' }, exec) as { surfaceId: string, componentCount: number, messages: unknown[] }
    expect(value.surfaceId).toBe('main')
    expect(value.componentCount).toBe(1)
    const rendered = tool.output.render({ express: 'root = Text("Hi")' } as never, value as never)
    const text = rendered.map(block => 'text' in block ? block.text : '').join('')
    expect(text).toContain('Rendered UI surface')
    expect(text).not.toContain('createSurface')
    const meta = tool.output.presentationMeta?.({ express: 'root = Text("Hi")' } as never, value as never) as { messages: unknown[], version: string }
    expect(meta.version).toBe('1.0')
    expect(meta.messages).toHaveLength(1)
  })

  it('advises a text fallback after consecutive failures', async () => {
    const tool = registeredTool()
    const bad = { express: 'root = Nope(1)' }
    await expect(tool.execute(bad, exec)).rejects.toMatchObject({ code: 'GENUI_INVALID_SPEC' })
    await expect(tool.execute(bad, exec)).rejects.toThrow(/plain text/)
    await tool.execute({ express: 'root = Text("ok")' }, exec)
    await expect(tool.execute(bad, exec)).rejects.toThrow(/GENUI|not defined/i)
  })
})

describe('diagram cards (skill few-shot)', () => {
  it('compiles the triangle proof card with an inline SVG data URL', () => {
    const program = `diagram = Image("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 170'%3E%3Cline x1='20' y1='30' x2='280' y2='30' stroke='%238a8a8a' stroke-width='1.5'/%3E%3Cpolygon points='150,30 60,140 240,140' fill='none' stroke='%23333' stroke-width='2'/%3E%3Ctext x='143' y='20' font-size='14'%3EA%3C/text%3E%3Ctext x='42' y='158' font-size='14'%3EB%3C/text%3E%3Ctext x='246' y='158' font-size='14'%3EC%3C/text%3E%3Ctext x='8' y='24' font-size='12'%3ED%3C/text%3E%3Ctext x='284' y='24' font-size='12'%3EE%3C/text%3E%3C/svg%3E")\nroot = Card(Column([Text("Why the three angles sum to 180°"), diagram, Text("Draw DE through A parallel to BC.")]))`
    const result = compiler.compile(program, 'triangle_proof', LIMITS)
    expect(result.surfaceId).toBe('triangle_proof')
    expect(result.componentCount).toBe(5)
    const message = result.messages[0]
    if (!('createSurface' in message)) throw new Error('expected createSurface')
    const image = (message.createSurface.components ?? []).find((c: { component?: string }) => c.component === 'Image') as { url?: string } | undefined
    expect(image?.url?.startsWith('data:image/svg+xml,')).toBe(true)
  })
})
describe('binding syntax guard', () => {
  it('rejects quoted binding-like literals with an unquote hint', () => {
    expect(() => compiler.compile('root = Text("$rank")', undefined, LIMITS)).toThrow(/unquoted/)
  })
  it('compiles unquoted relative bindings into path bindings', () => {
    const result = compiler.compile('row = Text($name)\nroot = Column(_template($/items, row))', undefined, LIMITS)
    const message = result.messages[0]
    if (!('createSurface' in message)) throw new Error('expected createSurface')
    const row = (message.createSurface.components ?? []).find((c: { id?: string }) => c.id === 'row') as { text?: unknown } | undefined
    expect(JSON.stringify(row?.text)).toContain('@path')
  })
  it('allows genuine dollar literals that are not binding-shaped', () => {
    const result = compiler.compile('root = Text("$5 off today")', undefined, LIMITS)
    expect(result.componentCount).toBe(1)
  })
})