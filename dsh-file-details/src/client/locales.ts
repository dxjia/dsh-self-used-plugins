/**
 * `fileDetails` namespace dictionaries, and the namespace's declaration.
 *
 * Simplified Chinese is the key-set source of truth; missing languages fall
 * back to English through the locale service's chain.
 */
import type {} from '@deepseek-ai/dsh-client-ui-slots'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** File-details tab name, column headers, controls, and states. */
    fileDetails: FileDetailsKey
  }
}

/** Simplified Chinese dictionary and key-set source of truth. */
export const zh = {
  'type.label': '文件详情',
  'guide.title': '文件详情',
  'guide.description': '按大小、修改时间和类型查看工作区文件',
  'table.label': '文件列表',
  'column.name': '名称',
  'column.size': '大小',
  'column.modified': '修改时间',
  'column.type': '类型',
  'sort.hint': '点击表头切换排序',
  'action.up': '上级目录',
  'action.refresh': '刷新',
  'action.showHidden': '显示隐藏项',
  'action.hideHidden': '隐藏隐藏项',
  'entry.open': '打开文件详情',
  'shortcut.label': '打开文件详情',
  'shortcut.noSession': '请先选择会话',
  'state.loading': '正在读取…',
  'state.empty': '空目录',
  'state.emptyHidden': '只有隐藏项',
  'state.truncated': '条目太多，只显示了一部分。',
  'state.failed': '读取失败：{message}',
  'state.retry': '重试',
  'type.directory': '目录',
  'type.other': '其他',
  'type.none': '—',
} as const

/** The namespace's key set. */
export type FileDetailsKey = keyof typeof zh

/** English dictionary. */
export const en: Record<FileDetailsKey, string> = {
  'type.label': 'File details',
  'guide.title': 'File details',
  'guide.description': 'Browse workspace files by size, modified time, and type',
  'table.label': 'File list',
  'column.name': 'Name',
  'column.size': 'Size',
  'column.modified': 'Modified',
  'column.type': 'Type',
  'sort.hint': 'Click a column header to sort',
  'action.up': 'Parent directory',
  'action.refresh': 'Refresh',
  'action.showHidden': 'Show hidden entries',
  'action.hideHidden': 'Hide hidden entries',
  'entry.open': 'Open file details',
  'shortcut.label': 'Open file details',
  'shortcut.noSession': 'Select a session first',
  'state.loading': 'Loading…',
  'state.empty': 'Empty directory',
  'state.emptyHidden': 'Only hidden entries',
  'state.truncated': 'Too many entries; only part is shown.',
  'state.failed': 'Could not read: {message}',
  'state.retry': 'Retry',
  'type.directory': 'Folder',
  'type.other': 'Other',
  'type.none': '—',
}
