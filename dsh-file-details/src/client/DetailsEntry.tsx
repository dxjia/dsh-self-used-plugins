/**
 * The doorway in the built-in Files page header: one icon button that opens the
 * file-details page in the same pane. It exists because the new page type's own
 * guide card is one navigation step away, while a reader looking at the plain
 * file tree is exactly who wants the columns.
 */
import type { ReactNode } from 'react'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-files/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { IconBrowseOutlineRegular, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import { styles as css } from './styles.ts'

/** The entry's injected callback. */
export interface DetailsEntryInjected {
  /** Open the file-details page in the active pane. */
  readonly open: () => void
}

/** The entry's composed props. */
export type DetailsEntryProps =
  & PropsRuntime<'sidebar.right.tab.files.actions'>
  & PropsLocale<'fileDetails'>
  & InjectFace<DetailsEntryInjected>

/**
 * Draw the Files header entry.
 * @param props - composed slot props.
 * @returns the icon button.
 */
export function DetailsEntry({ open, t }: DetailsEntryProps): ReactNode {
  return (
    <Tooltip label={t('entry.open')} side="bottom" delayMs={500}>
      <button
        type="button"
        className={css.tool}
        aria-label={t('entry.open')}
        data-file-details-entry=""
        onClick={() => { open() }}
      >
        <IconBrowseOutlineRegular />
      </button>
    </Tooltip>
  )
}
