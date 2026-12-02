/** Shared card chrome: title, export menu, zoom, lazy surface, collapse, floating enlarge. */
import { Component, Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { GenuiActionPayload } from '../remote.ts'
import type { GenuiMeta } from './meta.ts'
import type { zh } from './locales.ts'
import { scrollChatToBottom } from './scroll.ts'
import { expressFile, jsonFile, pngFile, saveFile } from './export.ts'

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
    return (<>{this.props.fallback}<div className="dsh-genui-metered-note">{this.state.message}</div></>)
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

/** Maximize glyph shown at the card's top-right corner. */
function MaximizeIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3 3h4v1.6H4.6V7H3V3zm6 0h4v4h-1.6V4.6H9V3zM3 13v-4h1.6v2.4H7V13H3zm8.4-1.6V9H13v4H9v-1.6h2.4z" fill="currentColor" />
    </svg>
  )
}

/** Download glyph opening the export menu. */
function ExportIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 2v7m0 0 2.6-2.6M8 9 5.4 6.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M3 11.5v1A1.5 1.5 0 0 0 4.5 14h7a1.5 1.5 0 0 0 1.5-1.5v-1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" fill="none" />
    </svg>
  )
}

/** Close glyph for the floating view. */
function CloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

/** Bars of the shimmering placeholder shown while the card settles in. */
const SKELETON_BARS = [
  { width: '55%', height: 14 },
  { width: '100%', height: 12 },
  { width: '100%', height: 12 },
  { width: '72%', height: 12 },
  { width: '46%', height: 44 },
]

/** Shimmer placeholder: quiet, theme-token bars that read as "generating". */
function CardSkeleton({ className }: { readonly className?: string }) {
  return (
    <div className={'dsh-genui-metered-skeleton' + (className !== undefined ? ' ' + className : '')} aria-hidden="true">
      {SKELETON_BARS.map((bar, index) => (
        <div key={index} className="dsh-genui-metered-skeleton__bar" style={{ width: bar.width, height: bar.height }} />
      ))}
    </div>
  )
}

/** Render one card; the export menu saves artifacts and zoom opens an enlarged view. */
export function GenuiCardSurface({ meta, onAction, t, note, consumedSignal = 0 }: GenuiCardSurfaceProps) {
  const contentRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [contentHeight, setContentHeight] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [consumed, setConsumed] = useState(false)
  const [zoomed, setZoomed] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | undefined>(undefined)
  const [revealed, setRevealed] = useState(false)
  useEffect(() => {
    // A short dwell lets the skeleton read as "generating" instead of flashing,
    // then the surface cross-fades in. The lazy chunk loads behind the overlay.
    const timer = setTimeout(() => { setRevealed(true) }, 220)
    return () => { clearTimeout(timer) }
  }, [])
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
      setZoomed(false)
      setMenuOpen(false)
      scrollChatToBottom()
    }
  }, [consumedSignal])
  useEffect(() => {
    if (!zoomed) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setZoomed(false)
    }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey) }
  }, [zoomed])
  useEffect(() => {
    if (!menuOpen) return
    const onDown = (event: MouseEvent): void => {
      const menu = menuRef.current
      if (menu !== null && event.target instanceof Node && !menu.contains(event.target)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => { document.removeEventListener('mousedown', onDown) }
  }, [menuOpen])
  const tall = contentHeight > TALL_THRESHOLD_PX
  // Zoom is an overlay: it must not change what the conversation shows.
  const compact = consumed && !expanded
  const clamped = tall && !expanded && !compact
  const hasExpress = meta.express !== undefined && meta.express.trim() !== ''
  const run = async (task: () => Promise<unknown>): Promise<void> => {
    setBusy(true)
    setNotice(undefined)
    try {
      await task()
    } catch (error) {
      setNotice(t('exportFailed', { message: error instanceof Error ? error.message : String(error) }))
    } finally {
      setBusy(false)
    }
  }
  const exportSource = (): void => {
    setMenuOpen(false)
    const file = expressFile(meta)
    if (file === null) { setNotice(t('exportNoExpress')); return }
    void run(() => saveFile(file))
  }
  const exportJson = (): void => {
    setMenuOpen(false)
    void run(() => saveFile(jsonFile(meta)))
  }
  const exportPng = (): void => {
    setMenuOpen(false)
    void run(async () => {
      // Capture the surface itself: the card title bar and toggle are chrome
      // around it and must not appear. The content element keeps its full
      // height even when the card is collapsed, so no expansion is needed.
      const node = contentRef.current
      if (node === null) return
      await saveFile(await pngFile(meta, node))
    })
  }
  return (
    <div className="dsh-genui-metered-card">
      <div className="dsh-genui-metered-card__header">
        {meta.title !== null && <div className="dsh-genui-metered-card__title">{meta.title}</div>}
        <div className="dsh-genui-metered-card__actions" data-export-skip="true" ref={menuRef}>
          <button
            type="button"
            className="dsh-genui-metered-card__export"
            aria-label={t('exportTitle')}
            title={t('exportTitle')}
            aria-expanded={menuOpen}
            disabled={busy}
            onClick={() => { setMenuOpen(previous => !previous) }}
          >
            <ExportIcon />
          </button>
          {menuOpen && (
            <div className="dsh-genui-metered-card__menu" role="menu">
              <button type="button" role="menuitem" className="dsh-genui-metered-card__menu-item" disabled={!hasExpress} onClick={exportSource}>
                {t('exportExpress')}
              </button>
              <button type="button" role="menuitem" className="dsh-genui-metered-card__menu-item" onClick={exportJson}>
                {t('exportJson')}
              </button>
              <button type="button" role="menuitem" className="dsh-genui-metered-card__menu-item" onClick={exportPng}>
                {t('exportPng')}
              </button>
            </div>
          )}
          <button type="button" className="dsh-genui-metered-card__zoom" aria-label={t('zoomIn')} title={t('zoomIn')} onClick={() => { setZoomed(true) }}>
            <MaximizeIcon />
          </button>
        </div>
      </div>
      {!compact && <div className={'dsh-genui-metered-card__surface' + (revealed ? ' is-revealed' : '')} style={clamped ? { maxHeight: PREVIEW_HEIGHT_PX, overflow: 'hidden' } : undefined}>
        <div ref={contentRef} className="dsh-genui-metered-card__content">
          <SurfaceBoundary fallback={<div className="dsh-genui-metered-row">{t('malformed')}</div>}>
            <Suspense fallback={<CardSkeleton />}>
              <LazySurfaceHost meta={meta} onAction={onAction} />
            </Suspense>
          </SurfaceBoundary>
        </div>
        <CardSkeleton className="dsh-genui-metered-card__skeleton" />
        {clamped && <div className="dsh-genui-metered-card__fade" />}
      </div>}
      {compact && <div className="dsh-genui-metered-row">{t('cardConsumed')}</div>}
      {zoomed && createPortal(
        <div className="dsh-genui-metered-zoom" onClick={() => { setZoomed(false) }}>
          <div className="dsh-genui-metered-zoom__panel" onClick={event => { event.stopPropagation() }} role="dialog" aria-modal="true">
            <div className="dsh-genui-metered-zoom__head">
              <span className="dsh-genui-metered-zoom__title">{meta.title ?? ''}</span>
              <button type="button" className="dsh-genui-metered-zoom__close" aria-label={t('zoomClose')} onClick={() => { setZoomed(false) }}>
                <CloseIcon />
              </button>
            </div>
            <div className="dsh-genui-metered-zoom__body">
              <SurfaceBoundary fallback={<div className="dsh-genui-metered-row">{t('malformed')}</div>}>
                <Suspense fallback={<div className="dsh-genui-metered-row">{t('rendering')}</div>}>
                  <LazySurfaceHost meta={meta} onAction={onAction} />
                </Suspense>
              </SurfaceBoundary>
            </div>
          </div>
        </div>,
        document.body,
      )}
      {(tall || consumed) && (
        <button
          type="button"
          className="dsh-genui-metered-card__toggle"
          aria-expanded={expanded}
          onClick={() => { setExpanded(previous => !previous) }}
        >
          {compact ? t('cardReopen') : expanded ? t('collapseCard') : t('expandCard')}
        </button>
      )}
      {notice !== undefined && <div className="dsh-genui-metered-note">{notice}</div>}
      {note !== undefined && <div className="dsh-genui-metered-note">{note}</div>}
    </div>
  )
}