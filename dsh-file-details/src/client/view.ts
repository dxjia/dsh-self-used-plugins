/**
 * Pure presentation logic of the file-details view: ordering, the hidden-entry
 * filter, size and time formatting, and path arithmetic on workspace-relative
 * `/`-separated paths.
 */
import type { FileDetailEntry } from '../remote.ts'

/** A sortable column. */
export type SortKey = 'name' | 'size' | 'modified' | 'type'

/** The columns' ordering intent. */
export interface SortState {
  /** Column the rows are ordered by. */
  readonly key: SortKey
  /** Whether the order runs from largest or latest first. */
  readonly descending: boolean
}

/** Natural, case-insensitive name order, so `file2` precedes `file10`. */
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/** Byte units above 1024 bytes, in ascending size. */
const UNITS = ['KB', 'MB', 'GB', 'TB', 'PB'] as const

/**
 * Whether a name is a dot entry, which the view hides unless asked.
 * @param name - the entry's basename.
 * @returns whether the name starts with a dot.
 */
export function isHiddenName(name: string): boolean {
  return name.startsWith('.')
}

/**
 * The extension of a name as the type column shows it.
 * @param name - the entry's basename.
 * @returns the uppercase extension, or `undefined` for no usable extension.
 */
export function extensionOf(name: string): string | undefined {
  const dot = name.lastIndexOf('.')
  if (dot <= 0 || dot === name.length - 1) return undefined
  const extension = name.slice(dot + 1)
  return extension.length <= 8 ? extension.toUpperCase() : undefined
}

/**
 * Compare two entries within one directory: directories first, then the
 * column's own order.
 * @param left - first entry.
 * @param right - second entry.
 * @param sort - the column and direction.
 * @returns a comparator result.
 */
function compare(left: FileDetailEntry, right: FileDetailEntry, sort: SortState): number {
  const leftDirectory = left.type === 'directory' ? 0 : 1
  const rightDirectory = right.type === 'directory' ? 0 : 1
  if (leftDirectory !== rightDirectory) return leftDirectory - rightDirectory
  let order: number
  switch (sort.key) {
    case 'name':
      order = collator.compare(left.name, right.name)
      break
    case 'size':
      order = (left.size ?? -1) - (right.size ?? -1)
      break
    case 'modified':
      order = (left.mtimeMs ?? 0) - (right.mtimeMs ?? 0)
      break
    case 'type':
      order = collator.compare(extensionOf(left.name) ?? '', extensionOf(right.name) ?? '')
      break
  }
  // Equal values keep name order in either direction, so equal sizes or times never shuffle rows.
  if (order === 0) return collator.compare(left.name, right.name)
  return sort.descending ? -order : order
}

/**
 * The rows the view draws: hidden entries filtered out, then ordered.
 * @param entries - the listing's entries.
 * @param showHidden - whether dot entries are drawn.
 * @param sort - the column and direction.
 * @returns a newly ordered array.
 */
export function visibleEntries(
  entries: readonly FileDetailEntry[],
  showHidden: boolean,
  sort: SortState,
): FileDetailEntry[] {
  const kept = showHidden ? [...entries] : entries.filter(entry => !isHiddenName(entry.name))
  return kept.sort((left, right) => compare(left, right, sort))
}

/**
 * Format a byte count for a narrow column.
 * @param bytes - the size, or `undefined` when the listing reported none.
 * @returns a human-readable size such as `1.5 KB`, or an em dash.
 */
export function formatSize(bytes: number | undefined): string {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024
    unit += 1
  }
  const rounded = value < 10 ? Math.round(value * 10) / 10 : Math.round(value)
  return `${rounded} ${UNITS[unit] ?? 'PB'}`
}

/** Two-digit zero padding. */
function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/**
 * Format a modification time for the table: the clock time for a time in the
 * reference year, the date alone otherwise.
 * @param mtimeMs - milliseconds since the epoch, or `undefined` when unknown.
 * @param now - reference time, in milliseconds.
 * @returns a compact timestamp, or an em dash.
 */
export function formatModified(mtimeMs: number | undefined, now: number): string {
  if (mtimeMs === undefined || !Number.isFinite(mtimeMs)) return '—'
  const date = new Date(mtimeMs)
  const month = pad(date.getMonth() + 1)
  const day = pad(date.getDate())
  if (date.getFullYear() === new Date(now).getFullYear()) return `${month}-${day} ${pad(date.getHours())}:${pad(date.getMinutes())}`
  return `${date.getFullYear()}-${month}-${day}`
}

/**
 * Format a complete timestamp for a row's tooltip.
 * @param mtimeMs - milliseconds since the epoch, or `undefined` when unknown.
 * @returns a full local timestamp, or an empty string.
 */
export function formatExact(mtimeMs: number | undefined): string {
  if (mtimeMs === undefined || !Number.isFinite(mtimeMs)) return ''
  const date = new Date(mtimeMs)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} `
    + `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

/** The type column's content for one row, before copy is applied. */
export type TypeTag =
  | { readonly kind: 'directory' }
  | { readonly kind: 'other' }
  | { readonly kind: 'extension'; readonly label: string }
  | { readonly kind: 'none' }

/**
 * Classify one entry for the type column.
 * @param entry - the entry.
 * @returns its type tag.
 */
export function typeTag(entry: FileDetailEntry): TypeTag {
  if (entry.type === 'directory') return { kind: 'directory' }
  if (entry.type === 'other') return { kind: 'other' }
  const label = extensionOf(entry.name)
  return label === undefined ? { kind: 'none' } : { kind: 'extension', label }
}

/**
 * Join a workspace-relative directory and a child name.
 * @param parent - the directory's relative path; empty for the root.
 * @param name - the child's basename.
 * @returns the child's relative path.
 */
export function joinPath(parent: string, name: string): string {
  const base = parent.replace(/^\/+|\/+$/g, '')
  return base === '' ? name : `${base}/${name}`
}

/**
 * The parent of a workspace-relative directory.
 * @param path - the directory's relative path.
 * @returns the parent's relative path; empty for a top-level directory.
 */
export function parentPath(path: string): string {
  const index = path.lastIndexOf('/')
  return index < 0 ? '' : path.slice(0, index)
}

/**
 * Split a workspace-relative path into its segments.
 * @param path - the relative path.
 * @returns its segments, without empty ones.
 */
export function splitPath(path: string): string[] {
  return path === '' ? [] : path.split('/').filter(segment => segment !== '')
}

/**
 * The last segment of an absolute or relative path.
 * @param path - the path.
 * @returns its basename.
 */
export function baseName(path: string): string {
  const normalized = path.replace(/[\\/]+$/g, '')
  const index = Math.max(normalized.lastIndexOf('/'), normalized.lastIndexOf('\\'))
  return index < 0 ? normalized : normalized.slice(index + 1)
}

/** What pressing a row does: a directory is entered, anything else opens. */
export type RowActivation =
  | { readonly kind: 'enter'; readonly path: string }
  | { readonly kind: 'open'; readonly entry: FileDetailEntry }

/**
 * Decide what one row press does.
 * @param entry - the pressed row.
 * @param path - the listed directory's workspace-relative path.
 * @returns entering that directory's child, or opening the entry.
 */
export function activationOf(entry: FileDetailEntry, path: string): RowActivation {
  return entry.type === 'directory'
    ? { kind: 'enter', path: joinPath(path, entry.name) }
    : { kind: 'open', entry }
}

/**
 * One directory's absolute path, in `/`-separated form for watches and menus.
 * @param root - the workspace root's absolute path.
 * @param path - the directory's workspace-relative path; empty for the root.
 * @returns the absolute directory path.
 */
export function absoluteDirOf(root: string, path: string): string {
  const base = root.replace(/[\\/]+$/g, '').replace(/\\/g, '/')
  const relative = path.replace(/^\/+|\/+$/g, '')
  return relative === '' ? base : `${base}/${relative}`
}

/**
 * One entry's absolute path, in `/`-separated form for addresses and menus.
 * @param root - the workspace root's absolute path.
 * @param path - the listed directory's relative path.
 * @param name - the entry's basename.
 * @returns the absolute path.
 */
export function absoluteOf(root: string, path: string, name: string): string {
  const base = root.replace(/[\\/]+$/g, '').replace(/\\/g, '/')
  const joined = joinPath(path, name)
  return joined === '' ? base : `${base}/${joined}`
}
