/**
 * Directory observation for the file-details page: one listing target's direct
 * children, watched through the Host's `workspaceFiles.changes` stream.
 *
 * The stream reports readiness and then invalidations; the page rereads on an
 * invalidation. A directory the Host cannot watch ends the generator, and the
 * page keeps its manual refresh.
 */
import type { ClientRemote } from '@deepseek-ai/dsh-api-remotes/client'
import type { WorkspaceFileWatchFrame } from '@deepseek-ai/dsh-api-workspace-files/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/** Directory observation bound to one Remote face. */
export type WatchDirectory = (
  sessionId: SessionId,
  absolutePath: string,
  signal: AbortSignal,
) => AsyncIterable<'ready' | 'change'>

/**
 * Bind directory observation to the Remote stream supervisor.
 * @param remote - Client Remote with workspace file streams.
 * @returns a watcher that awaits stream disposal when its generator ends.
 */
export function watchDirectory(remote: Pick<ClientRemote, '$stream' | 'workspaceFiles'>): WatchDirectory {
  return async function* (sessionId, absolutePath, signal) {
    if (signal.aborted) return
    const stream = remote.$stream<WorkspaceFileWatchFrame>({
      name: `directory ${absolutePath}`,
      open: (lifetime: AbortSignal) => remote.workspaceFiles.changes(sessionId, absolutePath, lifetime),
      ended: () => new Error(`Directory watch ended: ${absolutePath}`),
    })
    const abort = (): void => { void stream.dispose() }
    signal.addEventListener('abort', abort, { once: true })
    try {
      for await (const item of stream) {
        if (signal.aborted) return
        if (item.value.kind === 'ready') item.accept()
        yield item.value.kind
      }
    } finally {
      signal.removeEventListener('abort', abort)
      await stream.dispose()
    }
  }
}
