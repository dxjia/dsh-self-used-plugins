/** Shared card chrome: title, lazy A2UI surface, diagnostic boundary, tall-card collapse. */
import { Component, Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react'
import type { GenuiActionPayload } from '../remote.ts'
import type { GenuiMeta } from './meta.ts'
import type { zh } from './locales.ts'
import { scrollChatToBottom } from './scroll.ts'

const LazySurfaceHost = lazy(() => import('./SurfaceHost.tsx').then(m => ({ default: m.SurfaceHost })))

/** Content taller than this collapses by default; shorter cards stay fully visible. */
const TALL_THRESHOLD_PX = 480
/** Visible preview height while a tall card is collapsed. */
const PREVIEW_HEIGHT_PX = 320

/** Degrade a failed lazy surface to a visible diagnostic instead of crashing the row. */
class SurfaceBoundary extends Component<{ readonly children: ReactNode; readonly fallback: ReactNode }, { readonly failed: boolean; readonly message: string }> {
  override state = { failed: false, message: '' }
  static getDerivedStateFromError(error: unknown): { failed: boolean; message: string } {
    return { failed: true, message: error instanceof Error ? error.message : String(error) }
  }
  override componentDidCatch(error: unknown): void {
    console.error('[a2ui-genui] surface render failed:', error)
  }
  override render(): ReactNode {
    if (!this.state.failed) return this.props.children
    return (<>{this.props.fallback}<div className="dsh-a2ui-genui-note">{this.state.message}</div></>)
  }
}

/** Props of one rendered card. */
export interface GenuiCardSurfaceProps {
  readonly meta: GenuiMeta
  readonly onAction: (payload: GenuiActionPayload) => void
  readonly t: (key: keyof typeof zh, params?: Record<string, string>) => string
  readonly note?: string | undefined
  /** Increments when an action from this card started a new turn. */
  readonly consumedSignal?: number
}

/** Render one card; tall content collapses to a preview with an expand toggle. */
export function GenuiCardSurface({ meta, onAction, t, note, consumedSignal = 0 }: GenuiCardSurfaceProps) {
  const contentRef = useRef<HTMLDivElement>(null)
  const [contentHeight, setContentHeight] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [consumed, setConsumed] = useState(false)
  useEffect(() => {
    const element = contentRef.current
    if (element === null || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(entries => {
      const height = entries[0]?.contentRect.height ?? 0
      setContentHeight(previous => (Math.abs(previous - height) > 1 ? height : previous))
    })
    observer.observe(element)
    return () => { observer.disconnect() }
  }, [])
  useEffect(() => {
    if (consumedSignal > 0) {
      setConsumed(true)
      setExpanded(false)
      scrollChatToBottom()
    }
  }, [consumedSignal])
  const tall = contentHeight > TALL_THRESHOLD_PX
  const compact = consumed && !expanded
  const clamped = tall && !expanded && !compact
  return (
    <div className="dsh-a2ui-genui-card">
      {meta.title !== null && <div className="dsh-a2ui-genui-card__title">{meta.title}</div>}
      {!compact && <div className="dsh-a2ui-genui-card__surface" style={clamped ? { maxHeight: PREVIEW_HEIGHT_PX, overflow: 'hidden' } : undefined}>
        <div ref={contentRef}>
          <SurfaceBoundary fallback={<div className="dsh-a2ui-genui-row">{t('malformed')}</div>}>
            <Suspense fallback={<div className="dsh-a2ui-genui-row">{t('rendering')}</div>}>
              <LazySurfaceHost meta={meta} onAction={onAction} />
            </Suspense>
          </SurfaceBoundary>
        </div>
        {clamped && <div className="dsh-a2ui-genui-card__fade" />}
      </div>}
      {compact && <div className="dsh-a2ui-genui-row">{t('cardConsumed')}</div>}
      {(tall || consumed) && (
        <button
          type="button"
          className="dsh-a2ui-genui-card__toggle"
          aria-expanded={expanded}
          onClick={() => { setExpanded(previous => !previous) }}
        >
          {compact ? t('cardReopen') : expanded ? t('collapseCard') : t('expandCard')}
        </button>
      )}
      {note !== undefined && <div className="dsh-a2ui-genui-note">{note}</div>}
    </div>
  )
}