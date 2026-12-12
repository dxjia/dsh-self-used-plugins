/**
 * One directory read for the file-details view: workspace containment, per-child
 * metadata, and a bounded, name-ordered result.
 *
 * Paths on the wire are workspace-relative. The Host resolves them against the
 * root it holds for the Session; absolute paths are accepted too, but only
 * inside that root. Both the literal path and its resolved realpath must stay
 * inside the resolved root, so a symlinked directory cannot walk out of the
 * workspace.
 */
import { lstat, readdir, realpath, stat } from 'node:fs/promises'
import type { Dirent } from 'node:fs'
import { isAbsolute, resolve, sep } from 'node:path'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import type { FileDetailEntry, FileDetailListing, FileDetailKind } from './remote.ts'

/** Caps and cancellation of one directory read. */
export interface DirectoryListingOptions {
  /** Inclusive child cap; extra children are dropped and reported cut. */
  readonly maxEntries: number
  /** Caller cancellation, checked between children. */
  readonly signal: AbortSignal
}

/**
 * Read one error's errno string without casting its shape.
 * @param error - a value thrown by node:fs.
 * @returns the errno code when it carries one.
 */
function errnoOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  const code = error.code
  return typeof code === 'string' ? code : undefined
}

/**
 * Map one filesystem failure to a typed Remote failure.
 * @param error - the thrown value.
 * @param path - the path the operation named.
 * @param directory - whether the operation required a directory.
 * @returns the failure to throw.
 */
function failureOf(error: unknown, path: string, directory: boolean): RemoteError {
  switch (errnoOf(error)) {
    case 'ENOENT':
      return new RemoteError('file-details/not-found', `Not found: ${path}`, { path }, { cause: error })
    case 'ENOTDIR':
      return new RemoteError('file-details/not-a-directory', `Not a directory: ${path}`, { path }, { cause: error })
    default:
      return new RemoteError(
        'file-details/io-failed',
        directory ? `Cannot list ${path}` : `Cannot read ${path}`,
        { path },
        { cause: error },
      )
  }
}

/**
 * Whether one resolved path is the parent itself or lies inside it.
 * @param parent - resolved parent path.
 * @param candidate - resolved candidate path.
 * @returns whether the candidate stays inside.
 */
function contains(parent: string, candidate: string): boolean {
  if (candidate === parent) return true
  return candidate.startsWith(parent.endsWith(sep) ? parent : `${parent}${sep}`)
}

/**
 * Resolve one path's realpath, naming the path in any failure.
 * @param path - the path to resolve.
 * @param signal - caller cancellation.
 * @param directory - whether the operation requires a directory.
 * @returns the resolved path.
 */
async function resolveReal(path: string, signal: AbortSignal, directory: boolean): Promise<string> {
  signal.throwIfAborted()
  try {
    return await realpath(path)
  } catch (error) {
    throw failureOf(error, path, directory)
  }
}

/**
 * The kind one child resolves to, following a symlink once.
 * @param path - the child's path.
 * @param symbolic - whether lstat reported a symbolic link.
 * @param info - the child's lstat result.
 * @returns the resolved kind.
 */
async function kindOf(path: string, symbolic: boolean, info: { isDirectory(): boolean; isFile(): boolean }): Promise<FileDetailKind> {
  if (!symbolic) {
    if (info.isDirectory()) return 'directory'
    return info.isFile() ? 'file' : 'other'
  }
  try {
    const followed = await stat(path)
    if (followed.isDirectory()) return 'directory'
    return followed.isFile() ? 'file' : 'other'
  } catch (_danglingLink) {
    // A link whose destination is gone lists as something that is neither a file nor a directory.
    return 'other'
  }
}

/**
 * List one directory of a Session workspace.
 * @param root - the Session's workspace root as the Host resolves it.
 * @param requested - workspace-relative path, or an absolute path inside the root.
 * @param options - entry cap and cancellation.
 * @returns the listing.
 * @throws RemoteError `file-details/outside-workspace` for a path outside the root.
 * @throws RemoteError `file-details/not-found` or `file-details/not-a-directory` for the root or the target.
 * @throws RemoteError `file-details/io-failed` for any other filesystem failure.
 */
export async function readDirectory(
  root: string,
  requested: string,
  options: DirectoryListingOptions,
): Promise<FileDetailListing> {
  const { signal } = options
  signal.throwIfAborted()
  const rootReal = await resolveReal(root, signal, true)
  if (!isAbsolute(requested) && requested.split(/[\\/]/).includes('..')) {
    throw new RemoteError('file-details/outside-workspace', `Outside the workspace: ${requested}`, { path: requested })
  }
  const literal = isAbsolute(requested) ? resolve(requested) : resolve(rootReal, requested)
  if (!contains(rootReal, literal)) {
    throw new RemoteError('file-details/outside-workspace', `Outside the workspace: ${requested}`, { path: requested })
  }
  const directory = await resolveReal(literal, signal, true)
  if (!contains(rootReal, directory)) {
    throw new RemoteError('file-details/outside-workspace', `Outside the workspace: ${requested}`, { path: requested })
  }
  let names: Dirent[]
  try {
    names = await readdir(directory, { withFileTypes: true, encoding: 'utf8' })
  } catch (error) {
    throw failureOf(error, requested, true)
  }
  names.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0))
  const entries: FileDetailEntry[] = []
  for (const child of names) {
    signal.throwIfAborted()
    if (entries.length >= options.maxEntries) break
    const path = resolve(directory, child.name)
    let info
    try {
      info = await lstat(path)
    } catch (_vanishedChild) {
      // A child removed between readdir and lstat stays listed without metadata.
      entries.push({ name: child.name, type: 'other' })
      continue
    }
    const type = await kindOf(path, info.isSymbolicLink(), info)
    entries.push({
      name: child.name,
      type,
      mtimeMs: info.mtimeMs,
      ...(type === 'file' ? { size: info.size } : {}),
    })
  }
  const relative = directory === rootReal ? '' : directory.slice(rootReal.length + 1)
  return {
    root,
    path: relative.split(sep).join('/'),
    entries,
    truncated: names.length > entries.length,
  }
}
