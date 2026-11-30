/** Settings panel: searchable session picker with a paged, scrollable dropdown. */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { UseSessions } from '@deepseek-ai/dsh-client-ui-session/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { DfxSummary, SessionListing } from '../dfx.ts'
import type { zh } from './locales.ts'

/** Inject face bound by the registration. */
export interface DfxInjected {
  readonly listSessions: () => Promise<SessionListing[]>
  readonly loadSummary: (sessionId: string) => Promise<DfxSummary | { error: string }>
}

type Props = DfxInjected & {
  readonly t: (key: keyof typeof zh, params?: Record<string, string>) => string
  readonly useSessions: UseSessions
}

/** Session options rendered at once; the "load more" entry appends the next page. */
const PAGE_SIZE = 15

interface MetricProps {
  readonly label: string
  readonly value: number
  readonly hint: string
  readonly emphasis?: boolean
}

function Metric({ label, value, hint, emphasis }: MetricProps) {
  return (
    <div className={emphasis ? 'dsh-genui-metered-dfx__metric dsh-genui-metered-dfx__metric--accent' : 'dsh-genui-metered-dfx__metric'}>
      <div className="dsh-genui-metered-dfx__metric-label">{label}</div>
      <div className="dsh-genui-metered-dfx__metric-value">{value}</div>
      <div className="dsh-genui-metered-dfx__metric-hint">{hint}</div>
    </div>
  )
}

/** Show one session's genui increment first, then its composition and whole-session reference. */
export function DfxPanel(props: Props) {
  const { t, listSessions, loadSummary, useSessions } = props
  const byId = useSessions(state => state.byId)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [sessions, setSessions] = useState<readonly SessionListing[]>([])
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string>('')
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [focused, setFocused] = useState(false)
  const [summary, setSummary] = useState<DfxSummary | undefined>(undefined)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  useEffect(() => {
    let alive = true
    void listSessions().then(ids => {
      if (!alive) return
      setSessions(ids)
    })
    return () => { alive = false }
  }, [listSessions])
  const ordered = sessions
  useEffect(() => {
    if (ordered.length > 0) setSelected(previous => (previous === '' ? ordered[0]?.id ?? '' : previous))
  }, [ordered])
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (needle === '') return ordered
    return ordered.filter(entry => {
      const title = byId[entry.id as SessionId]?.displayTitle ?? entry.id
      return title.toLowerCase().includes(needle) || entry.id.toLowerCase().includes(needle)
    })
  }, [ordered, query, byId])
  const options = filtered.slice(0, visibleCount)
  const hasMore = visibleCount < filtered.length
  const loadMore = (): void => {
    setVisibleCount(c => c + PAGE_SIZE)
    requestAnimationFrame(() => {
      const list = listRef.current
      if (list !== null) list.scrollTop = list.scrollHeight
    })
  }
  useEffect(() => {
    if (selected === '') return
    let alive = true
    // Keep the previous numbers on screen while the next session is computed;
    // clearing them unmounted the whole panel and made every switch flash.
    setLoading(true)
    setError(undefined)
    void loadSummary(selected).then(result => {
      if (!alive) return
      if ('error' in result) setError(result.error)
      else setSummary(result)
      setLoading(false)
    })
    return () => { alive = false }
  }, [selected, loadSummary])
  const exportJson = (): void => {
    if (summary === undefined) return
    const blob = new Blob([JSON.stringify(summary, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'genui-dfx-' + summary.sessionId + '.json'
    anchor.click()
    URL.revokeObjectURL(url)
  }
  const labelFor = (id: string): string => byId[id as SessionId]?.displayTitle ?? id
  /** Enter search mode: clear the text so the full list shows again. */
  const openSearch = (): void => {
    setFocused(true)
    setQuery('')
    setVisibleCount(PAGE_SIZE)
  }
  const pick = (id: string): void => {
    setSelected(id)
    setFocused(false)
    setQuery('')
    // Blur for real, otherwise the next click never fires focus and the list
    // stays closed until the user clicks elsewhere first.
    inputRef.current?.blur()
  }
  return (
    <div className="dsh-genui-metered-dfx">
      <p className="dsh-genui-metered-note">{t('dfxDescription')}</p>
      <div className="dsh-genui-metered-dfx__picker">
        <input
          ref={inputRef}
          className="dsh-genui-metered-dfx__search"
          type="text"
          value={focused ? query : selected !== '' ? labelFor(selected) : ''}
          onFocus={openSearch}
          onClick={() => { if (!focused) openSearch() }}
          onBlur={() => { setFocused(false); setQuery('') }}
          onChange={event => { setQuery(event.target.value); setVisibleCount(PAGE_SIZE); setFocused(true) }}
        />
        {focused && filtered.length > 0 && (
          <div className="dsh-genui-metered-dfx__dropdown">
            <div className="dsh-genui-metered-dfx__list" ref={listRef}>
              {options.map(entry => (
                <button
                  key={entry.id}
                  type="button"
                  className={[
                    'dsh-genui-metered-dfx__item',
                    entry.id === selected ? 'dsh-genui-metered-dfx__item--active' : '',
                    entry.archived ? 'dsh-genui-metered-dfx__item--archived' : '',
                  ].filter(Boolean).join(' ')}
                  onMouseDown={event => { event.preventDefault() }}
                  onClick={() => { pick(entry.id) }}
                >
                  {labelFor(entry.id)}
                  {entry.archived && <span className="dsh-genui-metered-dfx__badge">{t('dfxArchived')}</span>}
                </button>
              ))}
              {hasMore && (
                <button type="button" className="dsh-genui-metered-dfx__more" onMouseDown={event => { event.preventDefault() }} onClick={loadMore}>
                  {t('dfxMore')}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
      {selected !== '' && <p className="dsh-genui-metered-note">{t('dfxSessionId')}: {selected}</p>}
      {error !== undefined && <p className="dsh-genui-metered-note">{error}</p>}
      {sessions.length === 0 && <p className="dsh-genui-metered-note">{t('dfxEmpty')}</p>}
      {summary === undefined && loading && <p className="dsh-genui-metered-note">{t('dfxLoading')}</p>}
      {summary !== undefined && (
        <div className={loading ? 'dsh-genui-metered-dfx__panels dsh-genui-metered-dfx__panels--loading' : 'dsh-genui-metered-dfx__panels'}>
          <div className="dsh-genui-metered-dfx__section">{t('dfxIncrementTitle')}</div>
          <p className="dsh-genui-metered-note">{t('dfxIncrementHint')}</p>
          <div className="dsh-genui-metered-dfx__grid">
            <Metric emphasis label={t('dfxExtraInput')} value={summary.estimated.extraInput} hint={t('dfxHintExtraInput')} />
            <Metric emphasis label={t('dfxExtraOutput')} value={summary.estimated.extraOutput} hint={t('dfxHintExtraOutput')} />
            <Metric emphasis label={t('dfxExtraSteps')} value={summary.extraSteps} hint={t('dfxHintExtraSteps')} />
            <Metric emphasis label={t('dfxActionTurns')} value={summary.actionFollowups + summary.actionSteers} hint={t('dfxHintActions')} />
          </div>
          <div className="dsh-genui-metered-dfx__section">{t('dfxBreakdownTitle')}</div>
          <div className="dsh-genui-metered-dfx__rows">
            <div><span>{t('dfxResident')}</span><span>{summary.estimated.residentPerStep} tok/step × {summary.steps}</span></div>
            <div><span>{t('dfxSkillBody')}</span><span>{summary.estimated.skillBody} tok × {summary.estimated.skillCarrySteps} 步</span></div>
            <div><span>{t('dfxDsl')}</span><span>{summary.estimated.dslOutput} tok</span></div>
            <div><span>{t('dfxResultRender')}</span><span>{summary.estimated.resultRender} tok × {summary.estimated.renderCarrySteps} 步</span></div>
            <div><span>{t('dfxActionMessages')}</span><span>{summary.estimated.actionMessages} tok</span></div>
            <div><span>{t('dfxFailures')}</span><span>{summary.validationFailures}</span></div>
          </div>
          <div className="dsh-genui-metered-dfx__section dsh-genui-metered-dfx__section--muted">{t('dfxMeasuredTitle')}</div>
          <p className="dsh-genui-metered-note">{t('dfxMeasuredHint')}</p>
          <div className="dsh-genui-metered-dfx__rows dsh-genui-metered-dfx__rows--muted">
            <div><span>{t('dfxInput')}</span><span>{summary.measured.inputTokens}</span></div>
            <div><span>{t('dfxOutput')}</span><span>{summary.measured.outputTokens}</span></div>
            <div><span>{t('dfxCacheRead')}</span><span>{summary.measured.cacheReadTokens}</span></div>
            <div><span>{t('dfxCacheWrite')}</span><span>{summary.measured.cacheWriteTokens}</span></div>
            <div><span>{t('dfxTurns')}</span><span>{summary.turns}</span></div>
            <div><span>{t('dfxSteps')}</span><span>{summary.steps}</span></div>
            <div><span>{t('dfxMissingUsage')}</span><span>{summary.measured.stepsMissingUsage}</span></div>
          </div>
          <button type="button" className="dsh-genui-metered-dfx__export" onClick={exportJson}>{t('dfxExport')}</button>
        </div>
      )}
    </div>
  )
}