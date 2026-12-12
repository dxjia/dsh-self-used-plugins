/**
 * Host half of the file-details view: a `fileDetails` Remote namespace that
 * lists one directory of a Session workspace with each child's size,
 * modification time, and kind.
 *
 * The Sidebar's own listing publishes names, kinds, and sizes but no
 * modification time, and the filesystem Service Definition deliberately keeps
 * timestamps opaque. This plugin therefore reads the directory itself, rooted
 * at the directory the Session works in.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { Session } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-typert-registry'
import type {} from '@deepseek-ai/dsh-working-directory'
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { readDirectory } from './listing.ts'
import { HOST_TYPERT, type FileDetailListing } from './remote.ts'

/** Inclusive child cap for one listing; extra children are reported cut. */
const MAX_ENTRIES = 2000

/** Serves the browser file-details view for one resolved Session at a time. */
export default class FileDetailsService extends TypertRemoteService {
  static inject = ['typert', 'workingDirectory']

  /**
   * @param ctx - Host context carrying the Typert registry and Session working directories.
   */
  constructor(ctx: Context) {
    super(ctx, 'fileDetails')
    ctx.effect(() => ctx.typert.register(HOST_TYPERT), 'file-details: Remote definitions')
  }

  /**
   * List one directory of the Session's workspace.
   * @param session - Session whose working directory is the workspace root.
   * @param path - workspace-relative path; empty for the root.
   * @param signal - caller cancellation.
   * @returns the listing.
   */
  async list(session: Session, path: string, signal: AbortSignal): Promise<FileDetailListing> {
    return readDirectory(this.ctx.workingDirectory.get(session), path, { maxEntries: MAX_ENTRIES, signal })
  }
}
