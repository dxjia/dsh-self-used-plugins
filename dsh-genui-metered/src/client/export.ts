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

/** Padding added around the captured surface so content does not touch the edges. */
const EXPORT_PADDING_PX = 16

/**
 * Render one DOM subtree to PNG, keeping only the surface content (card chrome
 * such as the title bar and toggle stays out). Elements carrying
 * data-export-skip inside the surface are excluded too.
 */
export async function pngFile(meta: GenuiMeta, node: HTMLElement): Promise<ExportFile> {
  const dataUrl = await toPng(node, {
    pixelRatio: 2,
    backgroundColor: themeToken('--dsw-alias-bg-layer-1', '#ffffff'),
    style: {
      padding: EXPORT_PADDING_PX + 'px',
      backgroundColor: themeToken('--dsw-alias-bg-layer-1', '#ffffff'),
    },
    cacheBust: true,
    filter: element => !(element instanceof HTMLElement && element.hasAttribute('data-export-skip')),
  })
  const response = await fetch(dataUrl)
  const blob = await response.blob()
  return { name: baseFileName(meta) + '.png', blob }
}