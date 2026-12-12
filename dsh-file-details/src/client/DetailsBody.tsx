/**
 * The file-details page's container: one directory read at a time, the
 * navigation state, the ordering intent, and the watch that rereads the listed
 * directory when its direct children change.
 *
 * A reread of the directory already shown keeps its rows drawn, so a watched
 * change or a refresh gesture never flashes the page or loses its scroll
 * position. A hidden tab neither reads nor watches: the column re-renders on
 * every Session switch, and a tab nobody sees must not make that costlier.
 * Rendering lives entirely in `DetailsView`.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { ContextMenuTriggerProps } from '@deepseek-ai/dsh-client-ui-context-menu/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { FileDetailEntry } from '../remote.ts'
import { fileAddressFor } from './address.ts'
import { DetailsView, type DetailsViewState } from './DetailsView.tsx'
import type { DetailsInjected, DetailsListingResult } from './face.ts'
import { absoluteDirOf, absoluteOf, joinPath, type SortKey, type SortState } from './view.ts'

/** How long a burst of directory changes coalesces before one reread. */
const WATCH_DEBOUNCE_MS = 150

/** The page's composed props: tab information, copy, and the listing face. */
export type DetailsBodyProps =
  & PropsRuntime<'sidebar.right.pane.tab'>
  & PropsLocale<'fileDetails'>
  & InjectFace<DetailsInjected>

/**
 * Draw the file-details page for one tab.
 * @param props - composed slot props.
 * @returns the page.
 */
export function DetailsBody(props: DetailsBodyProps): ReactNode {
  const { sessionId, useTabInfo, useContextMenu, t, list, watch } = props
  const { tab, panel } = useTabInfo()
  const visible = tab.visible
  const { getTriggerProps } = useContextMenu()
  const [path, setPath] = useState('')
  const [state, setState] = useState<DetailsViewState>({ status: 'loading' })
  const [root, setRoot] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [sort, setSort] = useState<SortState>({ key: 'name', descending: false })
  const [showHidden, setShowHidden] = useState(false)
  const [revision, setRevision] = useState(0)
  // The face is rebuilt on every render; the reads must not follow its identity.
  const listRef = useRef(list)
  const watchRef = useRef(watch)
  useEffect(() => { listRef.current = list }, [list])
  useEffect(() => { watchRef.current = watch }, [watch])
  // The root a settled listing last reported, so a moved workspace resets the path.
  const previousRoot = useRef('')
  // Which Session directory the drawn rows belong to; a reread of the same one keeps them.
  const shownKey = useRef('')
  // Which Session the drawn root belongs to, so a watch never follows the previous Session's root.
  const rootSession = useRef('')
  // A Session switch starts again at that workspace's root.
  useEffect(() => {
    shownKey.current = ''
    setPath('')
  }, [sessionId])

  const refresh = useCallback(() => { setRevision(value => value + 1) }, [])

  useEffect(() => {
    if (!visible) return undefined
    const controller = new AbortController()
    let active = true
    const key = `${String(sessionId)}\u0000${path}`
    setState(current => current.status === 'ready' && current.entries !== undefined && shownKey.current === key
      ? {
        status: 'ready',
        entries: current.entries,
        ...(current.truncated === undefined ? {} : { truncated: current.truncated }),
        refreshing: true,
      }
      : { status: 'loading' })
    void listRef.current(sessionId, path, controller.signal).then((result: DetailsListingResult) => {
      if (!active) return
      if (!result.ok) {
        setState({ status: 'failed', message: result.message })
        return
      }
      const nextRoot = result.listing.root
      // A workspace root that moved keeps the reader at its root instead of an unrelated relative path.
      if (previousRoot.current !== '' && previousRoot.current !== nextRoot && path !== '') {
        previousRoot.current = nextRoot
        shownKey.current = ''
        rootSession.current = String(sessionId)
        setRoot(nextRoot)
        setPath('')
        return
      }
      previousRoot.current = nextRoot
      shownKey.current = key
      rootSession.current = String(sessionId)
      setRoot(nextRoot)
      setNow(Date.now())
      setState({ status: 'ready', entries: result.listing.entries, truncated: result.listing.truncated })
    }).catch((error: unknown) => {
      if (!active) return
      setState({ status: 'failed', message: error instanceof Error ? error.message : String(error) })
    })
    return () => {
      active = false
      controller.abort()
    }
  }, [visible, sessionId, path, revision])

  // Reread the listed directory when its direct children change, coalescing a burst of events.
  useEffect(() => {
    if (!visible || root === '' || rootSession.current !== String(sessionId)) return undefined
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    void (async () => {
      try {
        for await (const kind of watchRef.current(sessionId, absoluteDirOf(root, path), controller.signal)) {
          if (kind !== 'change') continue
          if (timer !== undefined) clearTimeout(timer)
          timer = setTimeout(() => { refresh() }, WATCH_DEBOUNCE_MS)
        }
      } catch (_watchUnavailable) {
        // An unwatchable directory keeps working through the refresh gesture.
      }
    })()
    return () => {
      if (timer !== undefined) clearTimeout(timer)
      controller.abort()
    }
  }, [path, refresh, root, sessionId, visible])

  useEffect(() => tab.actions.bindCommands({ refresh }), [tab.actions, refresh])

  const navigate = useCallback((next: string) => { setPath(next) }, [])

  const open = useCallback((entry: FileDetailEntry) => {
    const address = fileAddressFor(sessionId, joinPath(path, entry.name))
    if (panel.isFloating) tab.actions.openResource(address)
    else tab.actions.openResource(address, { paneId: panel.id })
  }, [panel.id, panel.isFloating, path, sessionId, tab.actions])

  const sortBy = useCallback((key: SortKey) => {
    setSort(current => current.key === key
      ? { key, descending: !current.descending }
      : { key, descending: false })
  }, [])

  const rowTriggerProps = useCallback((entry: FileDetailEntry): ContextMenuTriggerProps | undefined => {
    if (root === '') return undefined
    const absolute = absoluteOf(root, path, entry.name)
    return entry.type === 'directory'
      ? getTriggerProps({ kind: 'directory', value: { sessionId, path: absolute } })
      : getTriggerProps({ kind: 'file', value: { sessionId, path: absolute, paneId: panel.id } })
  }, [getTriggerProps, panel.id, path, root, sessionId])

  return (
    <DetailsView
      root={root}
      path={path}
      state={state}
      sort={sort}
      showHidden={showHidden}
      now={now}
      t={t}
      onNavigate={navigate}
      onRefresh={refresh}
      onToggleHidden={() => { setShowHidden(value => !value) }}
      onSort={sortBy}
      onOpen={open}
      rowTriggerProps={rowTriggerProps}
    />
  )
}
