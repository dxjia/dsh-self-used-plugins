/**
 * The body's injected business face: one directory read as the component sees
 * it, already reduced to a result the component can render.
 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { FileDetailsRemote, FileDetailListing } from '../remote.ts'
import type { WatchDirectory } from './watch.ts'

/** A directory read that failed, with the Host's message. */
export interface DetailsFailure {
  readonly ok: false
  readonly message: string
}

/** A directory read that succeeded. */
export interface DetailsSuccess {
  readonly ok: true
  readonly listing: FileDetailListing
}

/** What one directory read settled to. */
export type DetailsListingResult = DetailsSuccess | DetailsFailure

/** The body's injected callbacks. */
export interface DetailsInjected {
  /**
   * Read one directory of the Session workspace.
   * @param sessionId - Session whose workspace root resolves the path.
   * @param path - workspace-relative path; empty for the root.
   * @param signal - cancellation.
   * @returns the listing, or the failure to report.
   */
  readonly list: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<DetailsListingResult>
  /**
   * Observe one directory's direct children; every `change` means a reread is due.
   * A directory the Host cannot watch ends the generator.
   */
  readonly watch: WatchDirectory
}

/**
 * Bind the listing and the directory watch to their Remote faces.
 * @param remote - the mounted `fileDetails` namespace.
 * @param watch - the workspace directory watcher.
 * @returns the face the body calls.
 */
export function detailsFace(remote: FileDetailsRemote, watch: WatchDirectory): DetailsInjected {
  return {
    async list(sessionId, path, signal) {
      const result = await remote.list(sessionId, path, signal)
      return result.ok ? { ok: true, listing: result.value } : { ok: false, message: result.error.message }
    },
    watch,
  }
}
