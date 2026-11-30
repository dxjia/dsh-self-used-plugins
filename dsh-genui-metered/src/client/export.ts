/** Export one rendered surface as Express DSL, A2UI JSON, or a PNG image. */
import { toPng } from 'html-to-image'
import type { GenuiMeta } from './meta.ts'

/**
 * Must stay a literal here: importing the shared contract module would make it
 * shared with the lazily loaded renderer chunk, and the bundler would emit a
 * synchronous cross-chunk require that the client loader cannot resolve.
 * Kept in sync with LEGACY_CHART_COMPONENT in src/chart/spec.ts.
 */
const LEGACY_CHART_COMPONENT = 'VegaChart'

/** File System Access API surface; absent in unsupported browsers. */
interface SaveFilePickerOptions {
  readonly suggestedName?: string
  readonly types?: readonly { readonly description?: string; readonly accept: Record<string, readonly string[]> }[]
}
interface FileSystemWritable {
  write: (data: Blob) => Promise<void>
  close: () => Promise<void>
}
interface PickerWindow {
  showSaveFilePicker?: (options: SaveFilePickerOptions) => Promise<{ createWritable: () => Promise<FileSystemWritable> }>
}

/** One exportable artifact. */
export interface ExportFile {
  readonly name: string
  readonly blob: Blob
}

/** Strip characters that are unsafe in file names. */
export function safeName(raw: string): string {
  const cleaned = raw.replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^-+|-+$/g, '')
  return cleaned === '' ? 'genui' : cleaned.slice(0, 60)
}

/** Base file name for one surface, without extension. */
export function baseFileName(meta: GenuiMeta): string {
  return safeName(meta.title ?? meta.surfaceId)
}

/**
 * Persist one blob through the native save dialog when available, falling back
 * to a download anchor in browsers without the File System Access API.
 * @returns true when the file was written or handed to the browser.
 */
export async function saveFile(file: ExportFile): Promise<boolean> {
  const picker = (window as unknown as PickerWindow).showSaveFilePicker
  if (typeof picker === 'function') {
    try {
      const handle = await picker({ suggestedName: file.name, types: [{ accept: { [file.blob.type || 'application/octet-stream']: [extensionOf(file.name)] } }] })
      const writable = await handle.createWritable()
      await writable.write(file.blob)
      await writable.close()
      return true
    } catch (error) {
      // A user-cancelled dialog is not an error worth surfacing; anything else
      // falls back to the anchor path below.
      if (error instanceof DOMException && error.name === 'AbortError') return false
    }
  }
  const url = URL.createObjectURL(file.blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = file.name
  anchor.click()
  URL.revokeObjectURL(url)
  return true
}

/** Lower-case extension of a file name, including the dot. */
function extensionOf(name: string): string {
  const index = name.lastIndexOf('.')
  return index >= 0 ? name.slice(index) : ''
}

/** Build the Express DSL artifact; absent source yields null. */
export function expressFile(meta: GenuiMeta): ExportFile | null {
  const source = meta.express
  if (source === undefined || source.trim() === '') return null
  return { name: baseFileName(meta) + '.express', blob: new Blob([source], { type: 'text/plain;charset=utf-8' }) }
}



/**
 * Rewrite legacy chart names inside archived messages. Records are never
 * recompiled, so exported JSON would otherwise still show a renderer name.
 */
function neutralComponents(messages: readonly unknown[]): readonly unknown[] {
  return messages.map(message => {
    if (typeof message !== 'object' || message === null) return message
    for (const key of ['createSurface', 'updateComponents'] as const) {
      const surface = (message as Record<string, unknown>)[key]
      if (typeof surface !== 'object' || surface === null) continue
      const record = surface as Record<string, unknown>
      const components = record.components
      if (!Array.isArray(components)) continue
      const rewritten = components.map(component => {
        if (typeof component !== 'object' || component === null) return component
        const entry = component as Record<string, unknown>
        return entry.component === LEGACY_CHART_COMPONENT ? { ...entry, component: 'Chart' } : entry
      })
      return { ...(message as Record<string, unknown>), [key]: { ...record, components: rewritten } }
    }
    return message
  })
}

/** Build the A2UI wire-message artifact. */
export function jsonFile(meta: GenuiMeta): ExportFile {
  const payload = {
    version: meta.version,
    surfaceId: meta.surfaceId,
    catalogId: meta.catalogId,
    title: meta.title,
    messages: neutralComponents(meta.messages),
  }
  return { name: baseFileName(meta) + '.a2ui.json', blob: new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }) }
}

/** Read a theme token with a literal fallback. */
function themeToken(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback
}

/** True when a computed color paints nothing. */
function isTransparent(color: string): boolean {
  return color === '' || color === 'transparent' || color === 'rgba(0, 0, 0, 0)'
}

/** Nearest opaque background from the node upwards, so the image never shows white gutters. */
function resolveBackground(node: HTMLElement): string {
  let current: HTMLElement | null = node
  while (current !== null) {
    const color = getComputedStyle(current).backgroundColor
    if (!isTransparent(color)) return color
    current = current.parentElement
  }
  return themeToken('--dsw-alias-bg-layer-1', '#ffffff')
}

/**
 * Render one DOM subtree to PNG, keeping only the surface content (card chrome
 * such as the title bar and toggle stays out). Elements carrying
 * data-export-skip inside the surface are excluded too.
 *
 * Padding is applied to the clone, so the canvas is grown by the same amount:
 * sizing it to the bare node would shift the content and clip the far edges.
 */
export async function pngFile(meta: GenuiMeta, node: HTMLElement): Promise<ExportFile> {
  // Nothing on the live node may be touched: any style mutation would reflow
  // the card in the conversation and the user sees it flicker. The surface
  // already carries the catalog's own 16px card padding, so no extra gutter is
  // needed, and the canvas is left at the node's natural size.
  const background = resolveBackground(node)
  const dataUrl = await toPng(node, {
    pixelRatio: 2,
    backgroundColor: background,
    cacheBust: true,
    filter: element => !(element instanceof HTMLElement && element.hasAttribute('data-export-skip')),
  })
  return { name: baseFileName(meta) + '.png', blob: dataUrlToBlob(dataUrl) }
}

/** Decode a PNG data URL into a blob without a network round trip. */
function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',')
  const meta = dataUrl.slice(0, comma)
  const binary = atob(dataUrl.slice(comma + 1))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  const mime = /data:([^;]+)/.exec(meta)?.[1] ?? 'image/png'
  return new Blob([bytes], { type: mime })
}