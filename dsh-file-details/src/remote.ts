/**
 * Wire contract of the `fileDetails` Remote namespace, shared by the Host
 * service and its browser consumer.
 *
 * One call lists one directory: the Session's workspace root as the Host
 * resolves it, the listed directory's workspace-relative path, and one entry
 * per direct child carrying the size, modification time, and kind that the
 * Sidebar's own listing does not publish.
 */
import { z } from 'zod'
import { createTypertRemoteInfo } from '@deepseek-ai/dsh-typert-protocol/remote-info'
import type {
  RemoteResult,
  TypertRemoteCodecSpec,
  TypertRemoteParameterSpec,
} from '@deepseek-ai/dsh-typert-protocol'
import type { TypertContribution } from '@deepseek-ai/dsh-typert-registry/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/** Npm identity used by both Typert faces. */
export const REMOTE_PACKAGE = 'dsh-file-details'

/** What a direct child resolves to; a symlink reports its destination's kind. */
export type FileDetailKind = 'file' | 'directory' | 'other'

/** One direct child of a listed directory. */
export interface FileDetailEntry {
  /** Basename inside the listed directory. */
  readonly name: string
  /** The child's resolved kind. */
  readonly type: FileDetailKind
  /** Byte size, present only for a regular file. */
  readonly size?: number
  /** Modification time in milliseconds since the epoch, when the backend reports it. */
  readonly mtimeMs?: number
}

/** One directory's entries as the view draws them. */
export interface FileDetailListing {
  /** The Session's workspace root, as the Host resolves it. */
  readonly root: string
  /** The listed directory as a workspace-relative `/`-separated path; empty for the root. */
  readonly path: string
  /** Direct children in code-point name order, cut to the Host's entry cap. */
  readonly entries: readonly FileDetailEntry[]
  /** Whether the entry cap dropped children. */
  readonly truncated: boolean
}

/** Generated Client face mounted by this plugin. */
export interface FileDetailsRemote {
  /**
   * List one directory of the Session's workspace.
   * @param sessionId - Session whose workspace root resolves the path.
   * @param path - Workspace-relative `/`-separated path; empty for the root.
   * @param signal - caller cancellation.
   * @returns the listing, or a typed failure.
   */
  list: (
    sessionId: SessionId,
    path: string,
    signal?: AbortSignal,
  ) => Promise<RemoteResult<FileDetailListing>>
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteNamespaceMap {
    fileDetails: FileDetailsRemote
  }

  interface RemoteErrorDetailsMap {
    /** The requested directory resolves outside the Session's workspace root. */
    'file-details/outside-workspace': { readonly path: string }
    /** The requested directory or the workspace root does not exist. */
    'file-details/not-found': { readonly path: string }
    /** The requested path exists but is not a directory. */
    'file-details/not-a-directory': { readonly path: string }
    /** The filesystem refused the read for another reason. */
    'file-details/io-failed': { readonly path: string }
  }
}

function codec(schema: z.ZodType, typeSymbol: string): TypertRemoteCodecSpec {
  return { mode: 'strict', typeSymbol, create: () => schema }
}

function parameter(
  name: string,
  schema: z.ZodType,
  typeSymbol: string,
  options: Pick<TypertRemoteParameterSpec, 'source' | 'wire' | 'lookup' | 'description'>,
): TypertRemoteParameterSpec {
  const value = codec(schema, typeSymbol)
  return { name, ...options, codec: value, strictCodec: value }
}

const sessionParameter = parameter('session', z.string(), '@deepseek-ai/dsh-session/types#SessionId', {
  wire: 'sessionId',
  source: 'lookup',
  lookup: 'session',
  description: 'Session whose workspace root resolves the listed path.',
})

const pathParameter = parameter('path', z.string(), 'dsh-file-details#FileDetailListing:path', {
  wire: 'path',
  source: 'json',
  description: 'Workspace-relative /-separated directory path; empty for the workspace root.',
})

const entrySchema = z.object({
  name: z.string(),
  type: z.enum(['file', 'directory', 'other']),
  size: z.number().optional(),
  mtimeMs: z.number().optional(),
})

const listingSchema = z.object({
  root: z.string(),
  path: z.string(),
  entries: z.array(entrySchema),
  truncated: z.boolean(),
})

/** Generated-equivalent Remote definition; the source is hand-maintained with this package. */
export const fileDetailsRemote = createTypertRemoteInfo({
  package: REMOTE_PACKAGE,
  methods: {
    'fileDetails/list': {
      service: 'fileDetails',
      description: 'List one directory of the Session workspace with each child\'s size, modification time, and kind.',
      invocation: { kind: 'direct' },
      parameters: [sessionParameter, pathParameter],
      cancellation: { parameter: 'signal' },
      result: codec(listingSchema, 'dsh-file-details#FileDetailListing'),
    },
  },
}, z)

/** Host registry contribution for the descriptors the Client mounts. */
export const HOST_TYPERT = {
  package: REMOTE_PACKAGE,
  face: 'host',
  schemas: [],
  model: { services: [], events: [], objects: [] },
  get invocations() { return fileDetailsRemote.descriptors },
} satisfies TypertContribution
