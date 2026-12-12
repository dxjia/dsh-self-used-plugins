import { describe, expect, it } from 'vitest'
import type { FileDetailEntry } from '../src/remote.ts'
import {
  absoluteDirOf,
  absoluteOf,
  activationOf,
  baseName,
  extensionOf,
  formatExact,
  formatModified,
  formatSize,
  isHiddenName,
  joinPath,
  parentPath,
  splitPath,
  typeTag,
  visibleEntries,
} from '../src/client/view.ts'

const entry = (name: string, patch: Partial<FileDetailEntry> = {}): FileDetailEntry =>
  ({ name, type: 'file', ...patch })

describe('file details view model', () => {
  it('orders directories first, then the column, keeping name order on ties', () => {
    const entries = [
      entry('zeta.md', { size: 3 }),
      entry('src', { type: 'directory' }),
      entry('alpha.ts', { size: 3 }),
      entry('beta.ts', { size: 999 }),
    ]
    const byName = visibleEntries(entries, false, { key: 'name', descending: false })
    expect(byName.map(item => item.name)).toEqual(['src', 'alpha.ts', 'beta.ts', 'zeta.md'])
    const bySizeDescending = visibleEntries(entries, false, { key: 'size', descending: true })
    expect(bySizeDescending.map(item => item.name)).toEqual(['src', 'beta.ts', 'alpha.ts', 'zeta.md'])
  })

  it('filters dot entries unless they are shown', () => {
    const entries = [entry('.env'), entry('main.go'), entry('.git', { type: 'directory' })]
    expect(visibleEntries(entries, false, { key: 'name', descending: false }).map(item => item.name))
      .toEqual(['main.go'])
    expect(visibleEntries(entries, true, { key: 'name', descending: false }).map(item => item.name))
      .toEqual(['.git', '.env', 'main.go'])
    expect(isHiddenName('.env')).toBe(true)
    expect(isHiddenName('env')).toBe(false)
  })

  it('sorts by modified time and by extension', () => {
    const entries = [
      entry('old.ts', { mtimeMs: 1_000 }),
      entry('new.ts', { mtimeMs: 5_000 }),
      entry('a.png', { mtimeMs: 3_000 }),
    ]
    expect(visibleEntries(entries, false, { key: 'modified', descending: true }).map(item => item.name))
      .toEqual(['new.ts', 'a.png', 'old.ts'])
    expect(visibleEntries(entries, false, { key: 'type', descending: false }).map(item => item.name))
      .toEqual(['a.png', 'new.ts', 'old.ts'])
  })

  it('formats sizes with binary units', () => {
    expect(formatSize(undefined)).toBe('—')
    expect(formatSize(0)).toBe('0 B')
    expect(formatSize(1023)).toBe('1023 B')
    expect(formatSize(1024)).toBe('1 KB')
    expect(formatSize(1536)).toBe('1.5 KB')
    expect(formatSize(1024 * 1024 * 3)).toBe('3 MB')
    expect(formatSize(1024 ** 4 * 2)).toBe('2 TB')
  })

  it('formats a clock time inside the reference year and a date outside it', () => {
    const now = new Date(2026, 5, 15, 12, 0, 0).getTime()
    const sameYear = new Date(2026, 5, 15, 10, 30, 0).getTime()
    const otherYear = new Date(2025, 0, 2, 10, 30, 0).getTime()
    expect(formatModified(sameYear, now)).toBe('06-15 10:30')
    expect(formatModified(otherYear, now)).toBe('2025-01-02')
    expect(formatModified(undefined, now)).toBe('—')
    expect(formatExact(sameYear)).toBe('2026-06-15 10:30:00')
    expect(formatExact(undefined)).toBe('')
  })

  it('classifies rows for the type column', () => {
    expect(typeTag(entry('src', { type: 'directory' }))).toEqual({ kind: 'directory' })
    expect(typeTag(entry('notes.md'))).toEqual({ kind: 'extension', label: 'MD' })
    expect(typeTag(entry('archive.tar.gz'))).toEqual({ kind: 'extension', label: 'GZ' })
    expect(typeTag(entry('Makefile'))).toEqual({ kind: 'none' })
    expect(typeTag(entry('download', { type: 'other' }))).toEqual({ kind: 'other' })
    expect(extensionOf('.env')).toBeUndefined()
    expect(extensionOf('file.')).toBeUndefined()
    expect(extensionOf('file.superlongextension')).toBeUndefined()
  })

  it('joins and splits workspace-relative paths', () => {
    expect(joinPath('', 'src')).toBe('src')
    expect(joinPath('src', 'client')).toBe('src/client')
    expect(parentPath('src/client')).toBe('src')
    expect(parentPath('src')).toBe('')
    expect(parentPath('')).toBe('')
    expect(splitPath('')).toEqual([])
    expect(splitPath('a/b/c')).toEqual(['a', 'b', 'c'])
    expect(baseName('/home/me/project')).toBe('project')
    expect(baseName('/home/me/project/')).toBe('project')
    expect(absoluteOf('/home/me/project', 'src', 'main.ts')).toBe('/home/me/project/src/main.ts')
    expect(absoluteOf('/home/me/project/', '', 'main.ts')).toBe('/home/me/project/main.ts')
  })

  it('enters a directory row and opens a file row', () => {
    expect(activationOf(entry('src', { type: 'directory' }), '')).toEqual({ kind: 'enter', path: 'src' })
    expect(activationOf(entry('client', { type: 'directory' }), 'src')).toEqual({ kind: 'enter', path: 'src/client' })
    const file = entry('main.ts')
    expect(activationOf(file, 'src')).toEqual({ kind: 'open', entry: file })
  })

  it('derives absolute directory paths for watches and menus', () => {
    expect(absoluteDirOf('/home/me/project', '')).toBe('/home/me/project')
    expect(absoluteDirOf('/home/me/project/', 'src/client')).toBe('/home/me/project/src/client')
    expect(absoluteDirOf('C:\\work', 'src')).toBe('C:/work/src')
  })
})
