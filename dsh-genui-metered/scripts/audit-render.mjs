#!/usr/bin/env node
/**
 * Render every official A2UI example vector and report surfaces that fail to
 * render or nodes that collapse to zero size, so layout regressions in the
 * renderer are caught before a user hits them.
 *
 * Usage: node scripts/audit-render.mjs [--a2ui <repo>] [--chrome <path>]
 * Exit code 1 when any example fails to render or any visible node collapses.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const args = process.argv.slice(2)
const flag = (name, fallback) => {
  const index = args.indexOf(name)
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback
}

const a2uiRoot = flag('--a2ui', process.env.A2UI_ROOT ?? '/Users/piggyguy/workspace/selfBranch/opencode/00_generative_ui/01_reference/02_A2UI')
const examplesDir = join(a2uiRoot, 'catalogs/basic/v1/examples')
if (!existsSync(examplesDir)) {
  console.error('examples not found:', examplesDir)
  console.error('pass --a2ui <repo> or set A2UI_ROOT')
  process.exit(2)
}

/** Locate a headless Chromium build. */
function findChrome() {
  const explicit = flag('--chrome', process.env.CHROME)
  if (explicit) return explicit
  const cache = join(homedir(), 'Library/Caches/ms-playwright')
  if (existsSync(cache)) {
    for (const entry of readdirSync(cache)) {
      if (!entry.startsWith('chromium')) continue
      for (const candidate of [
        join(cache, entry, 'chrome-headless-shell-mac-arm64/chrome-headless-shell'),
        join(cache, entry, 'chrome-headless-shell-mac-x64/chrome-headless-shell'),
        join(cache, entry, 'chrome-mac/Chromium.app/Contents/MacOS/Chromium'),
      ]) {
        if (existsSync(candidate)) return candidate
      }
    }
  }
  return 'chrome-headless-shell'
}

const chrome = findChrome()
const workDir = join(root, 'output/audit')
mkdirSync(workDir, { recursive: true })

const examples = []
for (const name of readdirSync(examplesDir).filter(entry => entry.endsWith('.json')).sort()) {
  let parsed
  try { parsed = JSON.parse(readFileSync(join(examplesDir, name), 'utf8')) } catch { continue }
  const messages = parsed.messages
  if (!Array.isArray(messages)) continue
  const create = messages.find(message => message.createSurface)
  const surfaceId = create?.createSurface?.surfaceId
  const catalogId = create?.createSurface?.catalogId
  if (!surfaceId || !catalogId) continue
  examples.push({ file: name, name: parsed.name ?? name, surfaceId, catalogId, messages })
}
if (examples.length === 0) {
  console.error('no usable example vectors found in', examplesDir)
  process.exit(2)
}
writeFileSync(join(workDir, 'examples.json'), JSON.stringify(examples))
console.log('vectors:', examples.length)

const entry = `import { createRoot } from 'react-dom/client'
import { SurfaceHost } from '${join(root, 'src/client/SurfaceHost.tsx')}'
import examples from './examples.json'

const list = examples as { name: string; file: string; surfaceId: string; catalogId: string; messages: unknown[] }[]
const holders: { file: string; el: HTMLElement }[] = []

for (const item of list) {
  const box = document.createElement('div')
  box.style.cssText = 'width:640px;padding:8px;background:#10151f'
  document.body.append(box)
  const holder = document.createElement('div')
  box.append(holder)
  createRoot(holder).render(<SurfaceHost meta={{ version: '1.0', surfaceId: item.surfaceId, catalogId: item.catalogId, messages: item.messages, title: item.name } as never} onAction={() => {}} />)
  holders.push({ file: item.file, el: holder })
}

setTimeout(() => {
  const collapsed = []
  const empty = []
  for (const holder of holders) {
    const host = holder.el.firstElementChild
    if (host === null || host.children.length === 0) { empty.push(holder.file); continue }
    for (const node of holder.el.querySelectorAll('*')) {
      const el = node
      const tag = el.tagName.toLowerCase()
      if (!tag.startsWith('a2ui-')) continue
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || el.offsetParent === null) continue
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) continue
      const text = (el.textContent ?? '').trim().replace(/\\s+/g, ' ').slice(0, 40)
      const media = el.querySelector('img, svg, input, textarea, button, select, video')
      if (text === '' && media === null) continue
      collapsed.push({ file: holder.file, tag, w: Math.round(rect.width), h: Math.round(rect.height), text })
    }
  }
  const pre = document.createElement('pre')
  pre.id = 'report'
  pre.textContent = JSON.stringify({ total: holders.length, empty, collapsed })
  document.body.append(pre)
}, 3500)
`
const entryPath = join(workDir, 'audit-entry.tsx')
writeFileSync(entryPath, entry)

const configPath = join(workDir, 'audit.config.ts')
writeFileSync(configPath, `import { join } from 'node:path'
import { defineConfig } from 'tsdown'
const root = ${JSON.stringify(root)}
const stub = join(root, 'src/client/chart/node-stub.ts')
export default defineConfig({
  config: false,
  entry: { audit: ${JSON.stringify(entryPath)} },
  outDir: ${JSON.stringify(join(workDir, 'dist'))},
  format: 'iife',
  platform: 'browser',
  target: 'es2024',
  clean: true,
  banner: 'var global = globalThis; var process = { env: { NODE_ENV: "production" } };',
  alias: {
    canvas: stub, encoding: stub, fs: stub, http: stub, https: stub, punycode: stub, stream: stub, url: stub, zlib: stub,
    'vega-canvas': join(root, 'node_modules/.pnpm/vega-canvas@2.0.0/node_modules/vega-canvas/build/vega-canvas.browser.js'),
  },
  deps: { alwaysBundle: () => true },
})
`)

const htmlPath = join(workDir, 'audit.html')
writeFileSync(htmlPath, '<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#10151f}</style></head><body><script src="dist/audit.iife.js"></script></body></html>\n')

try {
  execFileSync('pnpm', ['tsdown', '-c', configPath], { cwd: root, stdio: 'inherit' })
} catch {
  console.error('fixture build failed')
  process.exit(2)
}

const dom = execFileSync(chrome, [
  '--headless', '--no-sandbox', '--disable-gpu', '--allow-file-access-from-files',
  '--virtual-time-budget=25000', '--window-size=700,1200', '--dump-dom', 'file://' + htmlPath,
], { maxBuffer: 1 << 28 }).toString('utf8')

const match = /<pre id="report">([\s\S]*?)<\/pre>/.exec(dom)
if (match === null) {
  console.error('audit produced no report (the fixture did not run)')
  process.exit(2)
}
const report = JSON.parse(match[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'))

const byTag = new Map()
for (const item of report.collapsed) byTag.set(item.tag, (byTag.get(item.tag) ?? 0) + 1)

console.log('')
console.log('examples rendered :', report.total - report.empty.length, '/', report.total)
if (report.empty.length > 0) console.log('empty surfaces    :', report.empty.join(', '))
console.log('collapsed nodes   :', report.collapsed.length, byTag.size > 0 ? '(' + [...byTag.entries()].map(([tag, count]) => tag + ' x' + count).join(', ') + ')' : '')
for (const item of report.collapsed.slice(0, 10)) console.log('  -', item.file, item.tag, item.w + 'x' + item.h, JSON.stringify(item.text))

if (report.empty.length > 0 || report.collapsed.length > 0) {
  console.log('')
  console.log('FAIL: rendering regressions detected')
  process.exit(1)
}
console.log('')
console.log('OK: every example rendered with no collapsed nodes')
