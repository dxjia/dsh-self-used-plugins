/** Build the Host ESM entry and the browser module-loader factory. */
import { join } from 'node:path'
import { defineConfig, Rolldown, type TsdownPlugin, type UserConfig } from 'tsdown'

const NODE_STUB = join(import.meta.dirname, 'src/client/chart/node-stub.ts')
const VEGA_CANVAS_BROWSER = join(import.meta.dirname, 'node_modules/.pnpm/vega-canvas@2.0.0/node_modules/vega-canvas/build/vega-canvas.browser.js')

const PACKAGE_ID = 'dsh-genui-metered'

/**
 * zod version split: the plugin's own code and dsh-typert-protocol use zod 4
 * (external: the profile/shell supplies one shared identity), while @a2ui
 * packages and their zod-3 peers resolve zod 3 from their own pnpm neighborhood
 * and must be bundled privately.
 */
function zodIsExternal(id: string, importer: string | undefined): boolean {
  if (id.includes('zod@4') || id === 'zod4' || id.includes('/zod4/')) return true
  if (id.includes('zod@3')) return false
  if (id !== 'zod') return false
  if (importer === undefined) return true
  if (!importer.includes('node_modules')) return importer.endsWith('remote.ts')
  return importer.includes('dsh-typert-protocol')
}

const CLIENT_EXTERNALS = new Set([
  'react', 'react/jsx-runtime', 'react-dom', '@deepseek-ai/cordis',
])

function clientExternal(id: string, importer: string | undefined): boolean {
  if (id === 'zod' || id.includes('/zod@') || id === 'zod4') return zodIsExternal(id, importer)
  return CLIENT_EXTERNALS.has(id) || id.startsWith('@deepseek-ai/dsh-client-')
}

function hostExternal(id: string, importer: string | undefined): boolean {
  if (id === 'zod' || id.includes('/zod@') || id === 'zod4') return zodIsExternal(id, importer)
  return id === '@deepseek-ai/cordis' || id === 'zod4' || id.startsWith('@deepseek-ai/')
}

/** Render package-local dynamic imports through the loader's asynchronous chunk operation. */
function asyncChunkRequire(): TsdownPlugin {
  return {
    name: 'a2ui-genui-async-chunk-require',
    generateBundle(_options, bundle) {
      // rolldown may hoist its shared helpers into a runtime chunk; the loader
      // cannot serve a synchronous cross-chunk require, so inline it and drop
      // the chunk instead.
      const RUNTIME = 'client.rolldown-runtime.js'
      const runtimeChunk = bundle[RUNTIME]
      if (runtimeChunk !== undefined && runtimeChunk.type === 'chunk') {
        }
      if (runtimeChunk !== undefined && runtimeChunk.type === 'chunk') {
        const code = runtimeChunk.code
        const head = code.indexOf('factory: (require) => {')
        const tail = code.lastIndexOf('return module.exports;')
        if (head >= 0 && tail > head) {
          const body = code.slice(head + 'factory: (require) => {'.length, tail)
          const inlined = '(function () {' + body + ' return module.exports; })()'
          for (const chunk of Object.values(bundle)) {
            if (chunk.type !== 'chunk' || chunk.fileName === RUNTIME) continue
            const needle = 'require(' + JSON.stringify('./' + RUNTIME) + ')'
            if (!chunk.code.includes(needle)) continue
            chunk.code = chunk.code.split(needle).join(inlined)
          }
          delete bundle[RUNTIME]
        }
      }
      // Any remaining synchronous chunk require becomes an asynchronous one so a
      // preload never blocks the entry factory.
      const preload = /(^|\n)([ \t]*)require\((['"])(\.\/client\.[A-Za-z0-9][A-Za-z0-9._-]*\.js)\3\);/g
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue
        const matches = [...chunk.code.matchAll(preload)]
        if (matches.length === 0) continue
        const ms = new Rolldown.RolldownMagicString(chunk.code)
        for (const match of matches) {
          const start = (match.index ?? 0) + match[1].length
          const end = start + match[0].length - match[1].length
          ms.overwrite(start, end, match[2] + 'void require.async(' + match[3] + match[4] + match[3] + ').catch(() => {});')
        }
        chunk.code = ms.toString()
      }
    },
    renderChunk(code, chunk, outputOptions) {
      if (outputOptions.format !== 'cjs') return null
      const transformed = new Rolldown.RolldownMagicString(code)
      for (const dynamicImport of chunk.dynamicImports) {
        const fileName = dynamicImport.startsWith('./') ? dynamicImport.slice(2) : dynamicImport
        if (!/^client\.[A-Za-z0-9][A-Za-z0-9._-]*\.js$/.test(fileName)) continue
        const specifier = './' + fileName
        const escaped = specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const call = new RegExp(
          'Promise\\.resolve\\(\\)\\.then\\(\\(\\)\\s*=>\\s*require\\(([\'\"])' + escaped + '\\1\\)\\)',
          'gu',
        )
        const matches = [...code.matchAll(call)]
        if (matches.length === 0) {
          throw new Error('a2ui-genui: dynamic chunk ' + specifier + ' has no generated import expression')
        }
        for (const match of matches) {
          const start = match.index ?? 0
          transformed.overwrite(start, start + match[0].length, 'require.async(' + JSON.stringify(specifier) + ')')
        }
      }
      return transformed.hasChanged() ? transformed : null
    },
  }
}

const client: UserConfig = {
  alias: {
    'zod-typert': 'zod',
    canvas: NODE_STUB,
    encoding: NODE_STUB,
    fs: NODE_STUB,
    http: NODE_STUB,
    https: NODE_STUB,
    punycode: NODE_STUB,
    stream: NODE_STUB,
    url: NODE_STUB,
    zlib: NODE_STUB,
    'vega-canvas': VEGA_CANVAS_BROWSER,
  },
  name: `${PACKAGE_ID}/client`,
  entry: { client: 'src/client/index.ts' },
  outDir: 'lib',
  format: 'cjs',
  platform: 'browser',
  target: 'es2024',
  dts: false,
  sourcemap: true,
  clean: false,
  plugins: [asyncChunkRequire()],
  treeshake: { moduleSideEffects: false },
  deps: {
    neverBundle: (id: string, importer?: string) => clientExternal(id, importer),
    alwaysBundle: (id: string, importer?: string) => !clientExternal(id, importer),
  },
  outputOptions: {
    paths: (id: string) => id.includes('zod@4') ? 'zod' : id,
    advancedChunks: { minShareCount: 3 },
    entryFileNames: 'client.js',
    chunkFileNames: 'client.[name].js',
    sourcemapExcludeSources: false,
    intro: 'var global = globalThis; var process = { env: { NODE_ENV: "production" } }; var module = { exports: {} }; var exports = module.exports;',
    banner: (chunk) => `window.__ModuleLoader__.load({ id: ${JSON.stringify(PACKAGE_ID)}, ${chunk.isEntry ? '' : `chunk: ${JSON.stringify(chunk.fileName)}, `}factory: (require) => {`,
    footer: 'return module.exports; }, meta: () => ({ stylesheets: {} }) });',
  },
}

export default defineConfig([
  {
    name: `${PACKAGE_ID}/host`,
    alias: { 'zod-typert': 'zod4' },
    entry: { index: 'src/index.ts' },
    outDir: 'lib',
    format: 'esm',
    platform: 'node',
    target: 'es2024',
    fixedExtension: false,
    outputOptions: { paths: (id: string) => id.includes('zod@4') ? 'zod4' : id },
    dts: false,
    sourcemap: true,
    clean: false,
    deps: {
      neverBundle: (id: string, importer?: string) => hostExternal(id, importer),
      alwaysBundle: (id: string, importer?: string) => !hostExternal(id, importer),
    },
  },
  client,
])