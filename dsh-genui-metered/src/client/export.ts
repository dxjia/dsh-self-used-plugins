/** Export one rendered surface as Express DSL, A2UI JSON, or a PNG image. */
import { toPng } from 'html-to-image'
import type { GenuiMeta } from './meta.ts'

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

/** Build the A2UI wire-message artifact. */
export function jsonFile(meta: GenuiMeta): ExportFile {
  const payload = {
    version: meta.version,
    surfaceId: meta.surfaceId,
    catalogId: meta.catalogId,
    title: meta.title,
    messages: meta.messages,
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

/** Padding added around the captured surface so content does not touch the edges. */
const EXPORT_PADDING_PX = 16

/**
 * Render one DOM subtree to PNG, keeping only the surface content (card chrome
 * such as the title bar and toggle stays out). Elements carrying
 * data-export-skip inside the surface are excluded too.
 *
 * Padding is applied to the clone, so the canvas is grown by the same amount:
 * sizing it to the bare node would shift the content and clip the far edges.
 */
export async function pngFile(meta: GenuiMeta, node: HTMLElement): Promise<ExportFile> {
  const background = resolveBackground(node)
  const previousPadding = node.style.padding
  const previousBackground = node.style.background
  // Padding is applied to the real node rather than through the library's
  // size options: those resize the clone without resizing the canvas, which
  // pushed content down-right and left white gutters on the top and left.
  node.style.padding = EXPORT_PADDING_PX + 'px'
  node.style.background = background
  void node.getBoundingClientRect()
  try {
    const dataUrl = await toPng(node, {
      pixelRatio: 2,
      backgroundColor: background,
      cacheBust: true,
      filter: element => !(element instanceof HTMLElement && element.hasAttribute('data-export-skip')),
    })
    return { name: baseFileName(meta) + '.png', blob: dataUrlToBlob(dataUrl) }
  } finally {
    node.style.padding = previousPadding
    node.style.background = previousBackground
  }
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