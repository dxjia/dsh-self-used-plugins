import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import type { Session } from '@deepseek-ai/dsh-session'
import TypertRegistry from '@deepseek-ai/dsh-typert-registry'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import FileDetailsService from '../src/index.ts'

let root = ''

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'dsh-file-details-host-'))
  await writeFile(join(root, 'README.md'), '# hi')
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('file details Host service', () => {
  it('registers its strict Remote descriptor and withdraws it with the service', async () => {
    const ctx = new Context()
    await ctx.plugin(TypertRegistry)
    ctx.provide('workingDirectory', { get: () => root } as never)
    const fiber = ctx.plugin(FileDetailsService)
    await fiber

    expect(ctx.typert.local.get('fileDetails/list')).toMatchObject({
      service: 'fileDetails',
      namespace: 'fileDetails',
      method: 'list',
      parameters: [
        { name: 'session', wire: 'sessionId', source: 'lookup', lookup: 'session' },
        { name: 'path', wire: 'path', source: 'json' },
      ],
    })
    expect(ctx.get('fileDetails')).toMatchObject({
      typertRemote: { serviceKey: 'fileDetails', namespace: 'fileDetails' },
    })

    const service = ctx.get('fileDetails') as FileDetailsService
    const listing = await service.list({} as Session, '', new AbortController().signal)
    expect(listing.root).toBe(root)
    expect(listing.entries.map(entry => entry.name)).toEqual(['README.md'])
    expect(listing.entries[0]).toMatchObject({ type: 'file', size: 4 })

    await fiber.dispose()
    expect(ctx.typert.local.get('fileDetails/list')).toBeUndefined()
  })
})
