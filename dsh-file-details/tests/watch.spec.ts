import { describe, expect, it } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { watchDirectory } from '../src/client/watch.ts'

interface Frame {
  readonly kind: 'ready' | 'change'
  readonly change?: { readonly absolutePath: string; readonly version: string }
}

function fakeRemote(frames: readonly Frame[]): {
  remote: never
  paths: string[]
  accepted: () => number
  disposed: () => number
} {
  const paths: string[] = []
  let acceptedCount = 0
  let disposeCount = 0
  const remote = {
    workspaceFiles: {
      changes: (_sessionId: string, path: string) => {
        paths.push(path)
        return (async function* () {
          for (const frame of frames) yield frame
        })()
      },
    },
    $stream: (spec: { open: (lifetime: AbortSignal) => AsyncIterable<Frame> }) => ({
      dispose: async () => { disposeCount += 1 },
      [Symbol.asyncIterator]: async function* () {
        for await (const frame of spec.open(new AbortController().signal)) {
          yield {
            value: frame,
            accept: () => { acceptedCount += 1 },
          }
        }
      },
    }),
  }
  return {
    remote: remote as never,
    paths,
    accepted: () => acceptedCount,
    disposed: () => disposeCount,
  }
}

describe('directory watch', () => {
  it('streams readiness then changes for the watched absolute path', async () => {
    const fake = fakeRemote([{ kind: 'ready' }, { kind: 'change' }, { kind: 'change' }])
    const seen: string[] = []
    const watch = watchDirectory(fake.remote)
    for await (const kind of watch('session-1' as SessionId, '/home/me/project', new AbortController().signal)) {
      seen.push(kind)
    }
    expect(seen).toEqual(['ready', 'change', 'change'])
    expect(fake.paths).toEqual(['/home/me/project'])
    expect(fake.accepted()).toBe(1)
    expect(fake.disposed()).toBe(1)
  })

  it('observes nothing once the caller has already aborted', async () => {
    const fake = fakeRemote([{ kind: 'ready' }])
    const controller = new AbortController()
    controller.abort()
    const watch = watchDirectory(fake.remote)
    const seen: string[] = []
    for await (const kind of watch('session-1' as SessionId, '/home/me/project', controller.signal)) seen.push(kind)
    expect(seen).toEqual([])
    expect(fake.paths).toEqual([])
    expect(fake.disposed()).toBe(0)
  })
})
