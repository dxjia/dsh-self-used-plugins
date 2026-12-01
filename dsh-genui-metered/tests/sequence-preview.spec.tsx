// @vitest-environment jsdom
/**
 * Maintainer preview: writes a standalone HTML page of the real component markup
 * and CSS so the design can be reviewed in a browser. Skipped unless
 * GENUI_PREVIEW_OUT points at the file to write.
 */
if (typeof CSSStyleSheet !== 'undefined' && CSSStyleSheet.prototype.replaceSync === undefined) {
  CSSStyleSheet.prototype.replaceSync = function replaceSync(): void {}
}

import { describe, expect, it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { GenuiCompiler } from '../src/compile.ts'
import { SurfaceHost } from '../src/client/SurfaceHost.tsx'
import { GenuiStepsElement, GenuiTimelineElement } from '../src/client/sequence/element.ts'
import type { GenuiMeta } from '../src/client/meta.ts'

const OUT = process.env.GENUI_PREVIEW_OUT
const compiler = new GenuiCompiler()
const limits = { maxDslChars: 8000, maxComponents: 64 }

/** Render one program and return its container HTML. */
async function render(program: string, id: string): Promise<HTMLElement> {
  const compiled = compiler.compile(program, id, limits)
  const meta: GenuiMeta = {
    version: '1.0',
    surfaceId: compiled.surfaceId,
    catalogId: compiled.catalogId,
    messages: JSON.parse(JSON.stringify(compiled.messages)),
    title: id,
  }
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => { root.render(<SurfaceHost meta={meta} onAction={() => {}} />) })
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 120)) })
  return container
}

/** Element styles, with :host rebound to the tag for a light-DOM page. */
function cssFor(element: typeof GenuiTimelineElement | typeof GenuiStepsElement): string {
  const styles = element.styles as unknown as { cssText: string }[]
  return styles.map(entry => entry.cssText).join('\n').replaceAll(':host', element.tagName)
}

const WIDE = 'root = Card(Column([' +
  'Timeline({title: "网关 P99 抖动 · 处置时间线", items: [' +
  '{at: "09:12:04", title: "告警触发", detail: "P99 突破 800ms，持续 3 分钟", status: "warn"}, ' +
  '{at: "09:14:31", title: "定位到连接池耗尽", detail: "payment-gateway 活跃连接打满 60/60", status: "ok"}, ' +
  '{at: "09:19:02", title: "扩容至 120 连接", detail: "滚动生效 2 分钟，无失败请求", status: "ok"}, ' +
  '{at: "10:05:00", title: "待根因复盘", detail: "排期 12-02，确认慢查询来源", status: "pending"}]}), ' +
  'Steps({title: "发布流水线", current: 2, steps: [' +
  '{title: "类型检查", detail: "tsc 0 错误"}, {title: "构建", detail: "141KB"}, ' +
  '{title: "契约核验", detail: "比对 schema"}, {title: "回归测试"}, {title: "打包审计"}]})' +
  ']))'

const NARROW = 'root = Steps({title: "发布流水线", current: 2, direction: "vertical", steps: [' +
  '{title: "类型检查", detail: "tsc --noEmit，0 错误"}, {title: "构建", detail: "tsdown 4.1s，产物 141KB"}, ' +
  '{title: "契约核验", detail: "比对 a2ui schema 与宿主版本"}, {title: "回归测试"}, {title: "打包审计"}]})'

/** Real design-system values, so the components resolve their own tokens unchanged. */
const TOKENS = {
  light: '--page: #f5f7fa; --card: #fff;'
    + ' --dsw-alias-label-primary: rgb(15,17,21); --dsw-alias-label-secondary: rgb(97,102,107);'
    + ' --dsw-alias-label-tertiary: rgb(129,133,140); --dsw-alias-border-l2: rgba(0,0,0,.10);'
    + ' --dsw-alias-state-success-primary: rgb(34,197,94); --dsw-alias-state-warn-primary: rgb(245,158,11);'
    + ' --dsw-alias-state-error-primary: rgb(236,19,19); --dsw-alias-state-business-primary: rgb(65,118,230);'
    + ' --a2ui-color-surface: #fff;',
  dark: '--page: #151517; --card: #232324;'
    + ' --dsw-alias-label-primary: rgb(249,250,251); --dsw-alias-label-secondary: rgb(207,211,214);'
    + ' --dsw-alias-label-tertiary: rgb(173,178,184); --dsw-alias-border-l2: rgba(255,255,255,.12);'
    + ' --dsw-alias-state-success-primary: rgb(34,197,94); --dsw-alias-state-warn-primary: rgb(245,158,11);'
    + ' --dsw-alias-state-error-primary: rgb(242,90,90); --dsw-alias-state-business-primary: rgb(122,170,255);'
    + ' --a2ui-color-surface: #232324;',
}

describe.skipIf(OUT === undefined)('sequence preview', () => {
  it('writes a standalone page of the rendered components', async () => {
    const wide = await render(WIDE, 'wide')
    const narrow = await render(NARROW, 'narrow')

    const pick = (root: HTMLElement, tag: string) => root.querySelector(tag)?.outerHTML ?? ''
    const timeline = pick(wide, 'dsh-genui-timeline')
    const stepsWide = pick(wide, 'dsh-genui-steps')
    const stepsNarrow = pick(narrow, 'dsh-genui-steps')
    expect(timeline).toContain('dl__item'.replace('d', 't'))
    expect(stepsWide).toContain('data-direction="horizontal"')
    expect(stepsNarrow).toContain('data-direction="vertical"')

    const componentCss = cssFor(GenuiTimelineElement) + '\n' + cssFor(GenuiStepsElement)
    const page = (theme: 'light' | 'dark') => '<section class="page ' + theme + '">'
      + '<div class="sec">' + theme.toUpperCase() + '</div>'
      + '<div class="card wide">' + timeline + stepsWide + '</div>'
      + '<div class="card narrow">' + stepsNarrow + '</div>'
      + '</section>'

    const html = '<!doctype html><html><head><meta charset="utf-8"><style>'
      + '*{box-sizing:border-box;margin:0;padding:0}'
      + 'body{font-family:-apple-system,"SF Pro Text","PingFang SC",system-ui,sans-serif;-webkit-font-smoothing:antialiased}'
      + '.page{padding:22px 26px;display:flex;flex-direction:column;gap:14px;background:var(--page)}'
      + '.light{' + TOKENS.light + '}'
      + '.dark{' + TOKENS.dark + '}'
      + '.sec{font-size:10px;letter-spacing:.08em;color:var(--label-tertiary)}'
      + '.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px}'
      + '.wide{width:100%}.narrow{width:350px}'
      + 'dsh-genui-timeline,dsh-genui-steps{display:block;width:100%}'
      + 'dsh-genui-steps{margin-top:18px}.narrow dsh-genui-steps{margin-top:0}'
      + componentCss
      + '</style></head><body>' + page('light') + page('dark') + '</body></html>'

    writeFileSync(OUT as string, html)
  }, 30000)
})
