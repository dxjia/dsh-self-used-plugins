/**
 * The file-details page stylesheet. The plugin owns its classes (all prefixed
 * `dsh-file-details__`) and installs them for its browser lifetime, so no CSS
 * Module build step is needed; colors and spacing come from the app's `--dsw-*`
 * tokens.
 */
import type { Context } from '@deepseek-ai/cordis'

const CSS = `
.dsh-file-details__page {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
  min-height: 0;
  color: var(--dsw-alias-label-primary);
  font-size: var(--dsh-content-font-size-secondary, 13px);
  line-height: 1.5;
}

.dsh-file-details__header {
  display: flex;
  flex: 0 0 auto;
  gap: 2px;
  align-items: center;
  box-sizing: border-box;
  height: 38px;
  padding: 0 6px 0 8px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l3);
}

.dsh-file-details__tool {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 6px;
  color: var(--dsw-alias-label-secondary);
  line-height: 1;
  background: transparent;
  border: none;
  border-radius: var(--dsw-radius-sm);
  cursor: pointer;
}
.dsh-file-details__tool svg { width: 15px; height: 15px; }
.dsh-file-details__tool:disabled {
  color: var(--dsw-alias-label-dimmed);
  cursor: default;
  background: transparent;
}
.dsh-file-details__tool[aria-pressed='true'] {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover);
}
@media (hover: hover) {
  .dsh-file-details__tool:not(:disabled):hover {
    color: var(--dsw-alias-label-primary);
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsh-file-details__breadcrumb {
  display: flex;
  flex: 1 1 auto;
  gap: 1px;
  align-items: center;
  min-width: 0;
  overflow: hidden;
}
.dsh-file-details__crumb {
  min-width: 0;
  padding: 2px 3px;
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  text-overflow: ellipsis;
  white-space: nowrap;
  background: transparent;
  border: none;
  border-radius: var(--dsw-radius-sm);
  cursor: pointer;
}
.dsh-file-details__crumbCurrent { color: var(--dsw-alias-label-primary); }
@media (hover: hover) {
  .dsh-file-details__crumb:hover {
    color: var(--dsw-alias-label-primary);
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.dsh-file-details__separator { flex: none; color: var(--dsw-alias-label-tertiary); }

.dsh-file-details__headRow,
.dsh-file-details__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 62px 88px 52px;
  align-items: center;
}
.dsh-file-details__headRow {
  flex: 0 0 auto;
  box-sizing: border-box;
  height: 26px;
  padding: 0 9px 0 10px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l3);
}
.dsh-file-details__sortButton {
  padding: 0;
  color: inherit;
  font: inherit;
  text-align: inherit;
  background: transparent;
  border: none;
  cursor: pointer;
}
.dsh-file-details__sortButton[data-sort-active] {
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
}
.dsh-file-details__sortButton[data-sort-active]::after {
  content: '▾';
  margin-left: 2px;
}
.dsh-file-details__sortButton[data-sort-active][data-sort-direction='ascending']::after {
  content: '▴';
}
.dsh-file-details__cellRight { justify-self: end; }

.dsh-file-details__page[data-refreshing] .dsh-file-details__list {
  opacity: 0.55;
}
.dsh-file-details__list {
  flex: 1 1 auto;
  transition: opacity 120ms ease;
  min-height: 0;
  margin: 0;
  padding: 8px 2px 8px 0;
  overflow: auto;
  list-style: none;
  scrollbar-gutter: stable;
}
.dsh-file-details__item { margin: 0; padding: 0; }
.dsh-file-details__row {
  box-sizing: border-box;
  width: 100%;
  padding: 5px 9px 5px 10px;
  color: inherit;
  font: inherit;
  text-align: left;
  background: transparent;
  border: none;
  border-radius: var(--dsw-radius-md);
  cursor: pointer;
}
@media (hover: hover) {
  .dsh-file-details__row:hover { background: var(--dsw-alias-interactive-bg-hover); }
}
.dsh-file-details__nameCell {
  display: flex;
  gap: 6px;
  align-items: center;
  min-width: 0;
}
.dsh-file-details__nameText {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.dsh-file-details__sizeCell,
.dsh-file-details__modifiedCell,
.dsh-file-details__typeCell {
  justify-self: end;
  overflow: hidden;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.dsh-file-details__icon,
.dsh-file-details__fileIcon { flex: none; color: var(--dsw-alias-label-tertiary); }
.dsh-file-details__chevron {
  flex: none;
  margin-left: auto;
  color: var(--dsw-alias-label-tertiary);
}

.dsh-file-details__note {
  margin: 0;
  padding: 6px 10px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
.dsh-file-details__failure {
  display: flex;
  flex-direction: column;
  gap: 6px;
  align-items: flex-start;
  padding: 6px 10px;
}
.dsh-file-details__retry {
  padding: 3px 10px;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-md);
  cursor: pointer;
}
.dsh-file-details__retry:hover { border-color: var(--dsw-alias-state-business-primary); }
`

/** The page's class names. */
export const styles = {
  page: 'dsh-file-details__page',
  header: 'dsh-file-details__header',
  tool: 'dsh-file-details__tool',
  breadcrumb: 'dsh-file-details__breadcrumb',
  crumb: 'dsh-file-details__crumb',
  crumbCurrent: 'dsh-file-details__crumbCurrent',
  separator: 'dsh-file-details__separator',
  headRow: 'dsh-file-details__headRow',
  row: 'dsh-file-details__row',
  sortButton: 'dsh-file-details__sortButton',
  cellRight: 'dsh-file-details__cellRight',
  list: 'dsh-file-details__list',
  item: 'dsh-file-details__item',
  nameCell: 'dsh-file-details__nameCell',
  nameText: 'dsh-file-details__nameText',
  sizeCell: 'dsh-file-details__sizeCell',
  modifiedCell: 'dsh-file-details__modifiedCell',
  typeCell: 'dsh-file-details__typeCell',
  icon: 'dsh-file-details__icon',
  fileIcon: 'dsh-file-details__fileIcon',
  chevron: 'dsh-file-details__chevron',
  note: 'dsh-file-details__note',
  failure: 'dsh-file-details__failure',
  retry: 'dsh-file-details__retry',
} as const

/**
 * Install the plugin stylesheet once for the plugin's browser lifetime.
 * @param ctx - browser plugin context.
 */
export function installStyles(ctx: Context): void {
  ctx.effect(() => {
    if (typeof document === 'undefined') return () => {}
    const style = document.createElement('style')
    style.dataset.plugin = 'dsh-file-details'
    style.textContent = CSS
    document.head.append(style)
    return () => { style.remove() }
  }, 'file-details: styles')
}
