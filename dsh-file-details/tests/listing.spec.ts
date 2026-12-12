import { mkdir, mkdtemp, rm, symlink, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { readDirectory } from '../src/listing.ts'

const options = (maxEntries = 100): { maxEntries: number; signal: AbortSignal } => ({
  maxEntries,
  signal: new AbortController().signal,
})

let root = ''

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'dsh-file-details-'))
  await writeFile(join(root, 'a.txt'), 'hello')
  await writeFile(join(root, 'B.txt'), 'hi')
  await writeFile(join(root, '.hidden'), '')
  await mkdir(join(root, 'dir'))
  await symlink(join(root, 'dir'), join(root, 'link'))
  const stamp = new Date(2026, 5, 15, 10, 30, 0)
  await utimes(join(root, 'a.txt'), stamp, stamp)
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('directory listing', () => {
  it('lists direct children in name order with size, time, and kind', async () => {
    const listing = await readDirectory(root, '', options())
    expect(listing.path).toBe('')
    expect(listing.truncated).toBe(false)
    expect(listing.entries.map(entry => entry.name)).toEqual(['.hidden', 'B.txt', 'a.txt', 'dir', 'link'])
    const a = listing.entries.find(entry => entry.name === 'a.txt')
    expect(a).toMatchObject({ type: 'file', size: 5 })
    expect(a?.mtimeMs).toBe(new Date(2026, 5, 15, 10, 30, 0).getTime())
    expect(listing.entries.find(entry => entry.name === 'dir')).toMatchObject({ type: 'directory' })
    expect(listing.entries.find(entry => entry.name === 'dir')?.size).toBeUndefined()
    expect(listing.entries.find(entry => entry.name === 'link')).toMatchObject({ type: 'directory' })
  })

  it('lists a subdirectory by its workspace-relative path', async () => {
    await writeFile(join(root, 'dir', 'inner.ts'), 'x')
    const listing = await readDirectory(root, 'dir', options())
    expect(listing.path).toBe('dir')
    expect(listing.entries.map(entry => entry.name)).toEqual(['inner.ts'])
  })

  it('caps entries and reports the cut', async () => {
    const listing = await readDirectory(root, '', options(2))
    expect(listing.entries).toHaveLength(2)
    expect(listing.truncated).toBe(true)
  })

  it('refuses a path that walks out of the workspace', async () => {
    await expect(readDirectory(root, '../', options())).rejects.toMatchObject({
      code: 'file-details/outside-workspace',
    })
    await expect(readDirectory(root, join(tmpdir(), 'elsewhere'), options())).rejects.toMatchObject({
      code: 'file-details/outside-workspace',
    })
  })

  it('reports a missing path and a non-directory target', async () => {
    await expect(readDirectory(root, 'nope', options())).rejects.toMatchObject({ code: 'file-details/not-found' })
    await expect(readDirectory(root, 'a.txt', options())).rejects.toMatchObject({
      code: 'file-details/not-a-directory',
    })
    await expect(readDirectory(join(root, 'missing-root'), '', options())).rejects.toMatchObject({
      code: 'file-details/not-found',
    })
  })

  it('names the failing path in the typed failure', async () => {
    const error = await readDirectory(root, 'a.txt', options()).catch((thrown: unknown) => thrown)
    expect(error).toBeInstanceOf(RemoteError)
    expect((error as RemoteError).details).toEqual({ path: 'a.txt' })
  })

  it('stops between children when the caller aborts', async () => {
    const controller = new AbortController()
    controller.abort(new Error('cancelled'))
    await expect(readDirectory(root, '', { maxEntries: 100, signal: controller.signal })).rejects.toThrow('cancelled')
  })
})
