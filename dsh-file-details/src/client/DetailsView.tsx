/**
 * The file-details page as a pure presentation: a breadcrumb header, a column
 * row, and the ordered rows of one directory. Every fact arrives through props;
 * the container owns reading, navigation, and ordering decisions.
 *
 * The rows are one memoized list that renders a page at a time and appends the
 * next page when the list scrolls near its end. A page of a Session's sidebar is
 * re-rendered whenever the column's layout changes, and a directory holds
 * thousands of entries; keeping the drawn rows few and the component's identity
 * stable is what keeps switching Sessions cheap.
 */
import { Fragment, memo, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { ContextMenuTriggerProps } from '@deepseek-ai/dsh-client-ui-context-menu/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import {
  FileTypeIcon,
  IconChevronLeftOutlineRegular,
  IconChevronRightOutlineRegular,
  IconEyeOffOutlineRegular,
  IconEyeOutlineRegular,
  IconFolderCloseRegular,
  IconRefreshOutlineRegular,
  classifyFileType,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { FileDetailEntry } from '../remote.ts'
import type { FileDetailsKey } from './locales.ts'
import {
  activationOf,
  baseName,
  formatExact,
  formatModified,
  formatSize,
  parentPath,
  splitPath,
  typeTag,
  visibleEntries,
  type SortKey,
  type SortState,
} from './view.ts'
import { styles as css } from './styles.ts'

/** Rows drawn before any scrolling appends more. */
const ROW_PAGE = 200

/** How close to the list's end a scroll must come before the next page appends. */
const APPEND_MARGIN_PX = 240

/** No entries, shared so a settled empty listing keeps one input identity. */
const NO_ENTRIES: readonly FileDetailEntry[] = []

/** What the page knows about the directory it shows. */
export interface DetailsViewState {
  /** Whether a listing is on its way, settled, or failed. */
  readonly status: 'loading' | 'ready' | 'failed'
  /** The listing's entries once settled. */
  readonly entries?: readonly FileDetailEntry[]
  /** Whether the Host cut entries from the listing. */
  readonly truncated?: boolean
  /** Whether the drawn rows are being reread; they stay drawn meanwhile. */
  readonly refreshing?: boolean
  /** Why the listing failed, as the Host reported it. */
  readonly message?: string
}

/** The page's input: data and callbacks only. */
export interface DetailsViewProps {
  /** The Session workspace root, used for the breadcrumb and each row's absolute path. */
  readonly root: string
  /** The listed directory as a workspace-relative path; empty for the root. */
  readonly path: string
  /** What is known about that directory. */
  readonly state: DetailsViewState
  /** The columns' ordering intent. */
  readonly sort: SortState
  /** Whether dot entries are drawn. */
  readonly showHidden: boolean
  /** Reference time for the modified column's compact format. */
  readonly now: number
  /** Namespace-bound translate. */
  readonly t: TranslateNS<'fileDetails'>
  /** Open a directory by its workspace-relative path. */
  readonly onNavigate: (path: string) => void
  /** Read the current directory again. */
  readonly onRefresh: () => void
  /** Toggle whether dot entries are drawn. */
  readonly onToggleHidden: () => void
  /** Change the ordering intent. */
  readonly onSort: (key: SortKey) => void
  /** Open or enter one entry. */
  readonly onOpen: (entry: FileDetailEntry) => void
  /** Context-menu handlers for one row, when the menu plugin is available. */
  readonly rowTriggerProps: (entry: FileDetailEntry) => ContextMenuTriggerProps | undefined
}

/** The four columns, in their grid order. */
const COLUMNS: readonly { readonly key: SortKey; readonly label: FileDetailsKey; readonly right: boolean }[] = [
  { key: 'name', label: 'column.name', right: false },
  { key: 'size', label: 'column.size', right: true },
  { key: 'modified', label: 'column.modified', right: true },
  { key: 'type', label: 'column.type', right: true },
]

/**
 * The type column's text for one row.
 * @param entry - the row's entry.
 * @param t - namespace-bound translate.
 * @returns the cell text.
 */
function typeText(entry: FileDetailEntry, t: TranslateNS<'fileDetails'>): string {
  const tag = typeTag(entry)
  switch (tag.kind) {
    case 'directory': return t('type.directory')
    case 'other': return t('type.other')
    case 'extension': return tag.label
    case 'none': return t('type.none')
  }
}

/** The list's input; every member keeps its identity while a listing and its view options stand. */
export interface DetailsListProps {
  /** The listing's entries, before the hidden-entry filter. */
  readonly entries: readonly FileDetailEntry[]
  /** The listed directory's workspace-relative path; a change starts again from the first page. */
  readonly path: string
  /** The columns' ordering intent. */
  readonly sort: SortState
  /** Whether dot entries are drawn. */
  readonly showHidden: boolean
  /** Reference time for the modified column. */
  readonly now: number
  /** Namespace-bound translate. */
  readonly t: TranslateNS<'fileDetails'>
  /** Open a directory by its workspace-relative path. */
  readonly onNavigate: (path: string) => void
  /** Open one file. */
  readonly onOpen: (entry: FileDetailEntry) => void
  /** Context-menu handlers for one row. */
  readonly rowTriggerProps: (entry: FileDetailEntry) => ContextMenuTriggerProps | undefined
}

/**
 * The scrolling rows, memoized so a column re-render that leaves a listing alone
 * draws nothing again.
 * @param props - listing and view options.
 * @returns the list, or the copy for an empty listing.
 */
export const DetailsList = memo(function DetailsList(props: DetailsListProps): ReactNode {
  const { entries, path, sort, showHidden, now, t, onNavigate, onOpen, rowTriggerProps } = props
  const rows = useMemo(() => visibleEntries(entries, showHidden, sort), [entries, showHidden, sort])
  const [limit, setLimit] = useState(ROW_PAGE)
  // A new directory starts again from the first page; a reread keeps the window the reader scrolled to.
  useEffect(() => { setLimit(ROW_PAGE) }, [path])
  if (rows.length === 0) {
    return <p className={css.note}>{entries.length > 0 ? t('state.emptyHidden') : t('state.empty')}</p>
  }
  const shown = limit >= rows.length ? rows : rows.slice(0, limit)
  const append = rows.length > limit
    ? (event: { readonly currentTarget: HTMLElement }): void => {
      const element = event.currentTarget
      if (element.scrollTop + element.clientHeight >= element.scrollHeight - APPEND_MARGIN_PX) {
        setLimit(current => current + ROW_PAGE)
      }
    }
    : undefined
  return (
    <ul
      className={css.list}
      aria-label={t('table.label')}
      data-file-details-list
      onScroll={append}
    >
      {shown.map(entry => (
        <li key={entry.name} className={css.item}>
          <button
            type="button"
            className={css.row}
            data-file-details-row={entry.type}
            onClick={() => {
              const activation = activationOf(entry, path)
              if (activation.kind === 'enter') onNavigate(activation.path)
              else onOpen(activation.entry)
            }}
            {...rowTriggerProps(entry)}
          >
            <span className={css.nameCell}>
              {entry.type === 'directory'
                ? <IconFolderCloseRegular className={css.icon} />
                : <FileTypeIcon kind={classifyFileType(entry.name)} size={16} className={css.fileIcon} />}
              <span className={css.nameText}>{entry.name}</span>
              {entry.type === 'directory' ? <IconChevronRightOutlineRegular className={css.chevron} /> : null}
            </span>
            <span className={css.sizeCell}>{entry.type === 'directory' ? '' : formatSize(entry.size)}</span>
            <span className={css.modifiedCell} title={formatExact(entry.mtimeMs)}>{formatModified(entry.mtimeMs, now)}</span>
            <span className={css.typeCell}>{typeText(entry, t)}</span>
          </button>
        </li>
      ))}
    </ul>
  )
})

/**
 * Draw the file-details page.
 * @param props - page data and callbacks.
 * @returns the page.
 */
export function DetailsView(props: DetailsViewProps): ReactNode {
  const {
    root, path, state, sort, showHidden, now, t,
    onNavigate, onRefresh, onToggleHidden, onSort, onOpen, rowTriggerProps,
  } = props
  const segments = splitPath(path)
  const rootLabel = baseName(root) === '' ? root : baseName(root)
  let body: ReactNode
  if (state.status === 'loading') {
    body = <p className={css.note}>{t('state.loading')}</p>
  } else if (state.status === 'failed') {
    body = (
      <div className={css.failure}>
        <p className={css.note}>{t('state.failed', { message: state.message ?? '' })}</p>
        <button type="button" className={css.retry} onClick={onRefresh}>{t('state.retry')}</button>
      </div>
    )
  } else {
    body = (
      <DetailsList
        entries={state.entries ?? NO_ENTRIES}
        path={path}
        sort={sort}
        showHidden={showHidden}
        now={now}
        t={t}
        onNavigate={onNavigate}
        onOpen={onOpen}
        rowTriggerProps={rowTriggerProps}
      />
    )
  }
  return (
    <div
      className={css.page}
      data-file-details
      data-refreshing={state.refreshing === true ? '' : undefined}
      aria-busy={state.refreshing === true || undefined}
    >
      <div className={css.header}>
        <button
          type="button"
          className={css.tool}
          aria-label={t('action.up')}
          title={t('action.up')}
          disabled={path === ''}
          onClick={() => { onNavigate(parentPath(path)) }}
        >
          <IconChevronLeftOutlineRegular />
        </button>
        <nav className={css.breadcrumb} aria-label={t('table.label')}>
          {root === ''
            ? null
            : (
              <button
                type="button"
                className={path === '' ? `${css.crumb} ${css.crumbCurrent}` : css.crumb}
                title={root}
                onClick={() => { onNavigate('') }}
              >
                {rootLabel}
              </button>
            )}
          {segments.map((segment, index) => {
            const target = segments.slice(0, index + 1).join('/')
            return (
              <Fragment key={target}>
                <span className={css.separator} aria-hidden="true">/</span>
                <button
                  type="button"
                  className={index === segments.length - 1 ? `${css.crumb} ${css.crumbCurrent}` : css.crumb}
                  title={target}
                  onClick={() => { onNavigate(target) }}
                >
                  {segment}
                </button>
              </Fragment>
            )
          })}
        </nav>
        <button
          type="button"
          className={css.tool}
          aria-pressed={showHidden}
          aria-label={t(showHidden ? 'action.hideHidden' : 'action.showHidden')}
          title={t(showHidden ? 'action.hideHidden' : 'action.showHidden')}
          onClick={onToggleHidden}
        >
          {showHidden ? <IconEyeOffOutlineRegular /> : <IconEyeOutlineRegular />}
        </button>
        <button
          type="button"
          className={css.tool}
          aria-label={t('action.refresh')}
          title={t('action.refresh')}
          onClick={onRefresh}
        >
          <IconRefreshOutlineRegular />
        </button>
      </div>
      <div className={css.headRow}>
        {COLUMNS.map(column => {
          const active = sort.key === column.key
          return (
            <button
              key={column.key}
              type="button"
              className={column.right ? `${css.sortButton} ${css.cellRight}` : css.sortButton}
              data-sort-button={column.key}
              data-sort-active={active ? '' : undefined}
              data-sort-direction={active ? (sort.descending ? 'descending' : 'ascending') : undefined}
              title={t('sort.hint')}
              aria-label={t(column.label)}
              onClick={() => { onSort(column.key) }}
            >
              {t(column.label)}
            </button>
          )
        })}
      </div>
      {body}
      {state.status === 'ready' && state.truncated === true
        ? <p className={css.note}>{t('state.truncated')}</p>
        : null}
    </div>
  )
}
