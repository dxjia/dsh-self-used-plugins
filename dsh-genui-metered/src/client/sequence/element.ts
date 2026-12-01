/**
 * Sequence elements: Timeline and Steps.
 *
 * Both read the neutral contract and own every visual decision, so replacing the
 * implementation never changes what the model writes.
 */
import { css, html, nothing, type TemplateResult } from 'lit'
import { A2uiLitElement } from '@a2ui/web_core/v1_0'
import {
  completedSteps,
  parseStepsSpec,
  parseTimelineSpec,
  resolveStepStates,
  resolveStepsDirection,
  type SequenceState,
  type StepsSpec,
  type TimelineSpec,
} from '../../sequence/spec.ts'

const STATUS_TOKENS = css`
  :host {
    --seq-ok: var(--dsw-alias-state-success-primary, #22c55e);
    --seq-warn: var(--dsw-alias-state-warn-primary, #f59e0b);
    --seq-error: var(--dsw-alias-state-error-primary, #ef4444);
    --seq-run: var(--dsw-alias-state-business-primary, #4176e6);
    --seq-line: var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.12));
    --seq-surface: var(--a2ui-color-surface, transparent);
  }
`

const SHARED_STYLES = css`
  :host { display: block; width: 100%; min-width: 0; color: inherit; }
  .seq { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
  .seq__head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
  .seq__title { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); }
  .seq__count {
    font-size: 11px;
    color: var(--dsw-alias-label-tertiary);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .seq__bar { height: 3px; border-radius: 2px; background: var(--seq-line); overflow: hidden; }
  .seq__bar > span { display: block; height: 100%; border-radius: 2px; background: var(--seq-ok); }
  .seq__fallback { font-size: 12px; padding: 8px; color: var(--dsw-alias-label-secondary); }
`

const TIMELINE_STYLES = css`
  .tl { display: flex; flex-direction: column; list-style: none; margin: 0; padding: 0; min-width: 0; }
  .tl__item {
    display: grid;
    grid-template-columns: 54px 14px minmax(0, 1fr);
    column-gap: 9px;
    position: relative;
    padding-bottom: 15px;
  }
  .tl--notime .tl__item { grid-template-columns: 14px minmax(0, 1fr); }
  .tl__item:last-child { padding-bottom: 0; }
  .tl__at {
    font-size: 11px;
    line-height: 18px;
    color: var(--dsw-alias-label-tertiary);
    font-variant-numeric: tabular-nums;
    text-align: right;
    white-space: nowrap;
  }
  .tl__rail { position: relative; }
  .tl__rail::before {
    content: "";
    position: absolute;
    left: 50%;
    top: 14px;
    bottom: -15px;
    width: 1px;
    background: var(--seq-line);
    transform: translateX(-50%);
  }
  .tl__item:last-child .tl__rail::before { display: none; }
  .tl__dot {
    position: absolute;
    left: 50%;
    top: 5px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    transform: translateX(-50%);
    background: var(--tl-dot, var(--dsw-alias-label-tertiary));
    box-shadow: 0 0 0 3px var(--seq-surface);
  }
  .tl__item[data-state="ok"] { --tl-dot: var(--seq-ok); }
  .tl__item[data-state="warn"] { --tl-dot: var(--seq-warn); }
  .tl__item[data-state="error"] { --tl-dot: var(--seq-error); }
  .tl__item[data-state="pending"] .tl__dot {
    background: transparent;
    border: 1.5px solid var(--dsw-alias-label-tertiary);
  }
  .tl__body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .tl__title { font-size: 12.5px; font-weight: 500; line-height: 18px; color: var(--dsw-alias-label-primary); }
  .tl__item[data-state="pending"] .tl__title { font-weight: 400; color: var(--dsw-alias-label-secondary); }
  .tl__detail { font-size: 11.5px; line-height: 16px; color: var(--dsw-alias-label-secondary); }
`

const STEPS_STYLES = css`
  .st { position: relative; display: flex; list-style: none; margin: 0; padding: 0; min-width: 0; }
  .st__line {
    position: absolute;
    top: 11px;
    left: calc(50% / var(--st-n, 1));
    right: calc(50% / var(--st-n, 1));
    height: 2px;
    border-radius: 1px;
    background: var(--seq-line);
  }
  .st__fill {
    display: block;
    height: 100%;
    width: var(--st-fill, 0%);
    border-radius: 1px;
    background: var(--seq-ok);
  }
  .st__item {
    flex: 1 1 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    min-width: 0;
    position: relative;
  }
  .st__bullet {
    position: relative;
    z-index: 1;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-size: 11px;
    font-weight: 600;
    line-height: 1;
    background: var(--seq-surface);
    border: 1.5px solid var(--seq-line);
    color: var(--dsw-alias-label-tertiary);
  }
  .st__body { display: flex; flex-direction: column; align-items: center; gap: 2px; min-width: 0; }
  .st__label { font-size: 11px; line-height: 15px; color: var(--dsw-alias-label-secondary); text-align: center; }
  .st__detail { font-size: 10px; line-height: 14px; color: var(--dsw-alias-label-tertiary); text-align: center; }

  .st__item[data-state="ok"] .st__bullet { background: var(--seq-ok); border-color: var(--seq-ok); color: #fff; }
  .st__item[data-state="warn"] .st__bullet { background: var(--seq-warn); border-color: var(--seq-warn); color: #fff; }
  .st__item[data-state="error"] .st__bullet { background: var(--seq-error); border-color: var(--seq-error); color: #fff; }
  .st__item[data-state="running"] .st__bullet {
    border-color: var(--seq-run);
    color: var(--seq-run);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--seq-run) 16%, transparent);
  }
  .st__item[data-state="running"] .st__label { color: var(--dsw-alias-label-primary); font-weight: 600; }

  .st[data-direction="vertical"] { flex-direction: column; }
  .st[data-direction="vertical"] .st__line { display: none; }
  .st[data-direction="vertical"] .st__item {
    flex: 0 0 auto;
    flex-direction: row;
    align-items: flex-start;
    gap: 10px;
    padding-bottom: 15px;
  }
  .st[data-direction="vertical"] .st__item::before {
    content: "";
    position: absolute;
    left: 11px;
    top: 24px;
    bottom: 0;
    width: 1px;
    background: var(--seq-line);
  }
  .st[data-direction="vertical"] .st__item:last-child { padding-bottom: 0; }
  .st[data-direction="vertical"] .st__item:last-child::before { display: none; }
  .st[data-direction="vertical"] .st__body { align-items: flex-start; padding-top: 2px; }
  .st[data-direction="vertical"] .st__label,
  .st[data-direction="vertical"] .st__detail { text-align: left; }
`

/**
 * Render the heading both components share.
 * @param title - optional heading text.
 * @param count - optional right-aligned count label.
 * @returns the heading markup, or nothing when neither part exists.
 */
function heading(title: string | undefined, count: string | undefined): TemplateResult | typeof nothing {
  if (title === undefined && count === undefined) return nothing
  return html`<div class="seq__head">
    <span class="seq__title">${title ?? ''}</span>
    ${count === undefined ? nothing : html`<span class="seq__count">${count}</span>`}
  </div>`
}

/** Finished stages show a check; every other stage shows its position. */
function bullet(state: SequenceState | undefined, index: number): string {
  return state === 'ok' ? '✓' : String(index + 1)
}

/** Renders ordered events with a time label and a status dot. */
export class GenuiTimelineElement extends A2uiLitElement {
  static readonly tagName = 'dsh-genui-timeline'

  static override styles = [STATUS_TOKENS, SHARED_STYLES, TIMELINE_STYLES]

  private get parsed(): TimelineSpec | undefined {
    return parseTimelineSpec(this.controller?.props?.spec)
  }

  override render() {
    const spec = this.parsed
    if (spec === undefined) return html`<div class="seq__fallback">timeline: unsupported spec</div>`
    const hasTime = spec.items.some(item => item.at !== undefined)
    return html`<div class="seq">
      ${heading(spec.title, undefined)}
      <ol class="tl ${hasTime ? 'tl--time' : 'tl--notime'}">
        ${spec.items.map(item => html`<li class="tl__item" data-state=${item.status ?? 'pending'}>
          ${hasTime ? html`<span class="tl__at">${item.at ?? ''}</span>` : nothing}
          <span class="tl__rail"><span class="tl__dot"></span></span>
          <span class="tl__body">
            <span class="tl__title">${item.title}</span>
            ${item.detail === undefined ? nothing : html`<span class="tl__detail">${item.detail}</span>`}
          </span>
        </li>`)}
      </ol>
    </div>`
  }
}

/** Renders the stages of a process, horizontal when the box has room. */
export class GenuiStepsElement extends A2uiLitElement {
  static readonly tagName = 'dsh-genui-steps'

  static override styles = [STATUS_TOKENS, SHARED_STYLES, STEPS_STYLES]

  private boxWidth = 0
  private observer: ResizeObserver | undefined

  private get parsed(): StepsSpec | undefined {
    return parseStepsSpec(this.controller?.props?.spec)
  }

  override firstUpdated(): void { this.observeBox() }

  override connectedCallback(): void {
    super.connectedCallback()
    if (this.hasUpdated) this.observeBox()
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback()
    this.observer?.disconnect()
    this.observer = undefined
  }

  /** Track the box width so 'auto' can fall back to a vertical track. */
  private observeBox(): void {
    if (typeof ResizeObserver === 'undefined') return
    this.observer?.disconnect()
    this.observer = new ResizeObserver(entries => {
      const width = Math.round(entries[0]?.contentRect.width ?? 0)
      if (width === this.boxWidth) return
      this.boxWidth = width
      this.requestUpdate()
    })
    this.observer.observe(this)
  }

  private get width(): number {
    if (this.boxWidth > 0) return this.boxWidth
    const measured = this.getBoundingClientRect().width
    return measured > 0 ? Math.round(measured) : 0
  }

  override render() {
    const spec = this.parsed
    if (spec === undefined) return html`<div class="seq__fallback">steps: unsupported spec</div>`
    const states = resolveStepStates(spec)
    const done = completedSteps(states)
    const total = states.length
    const direction = resolveStepsDirection(spec, this.width)
    const lineFill = total > 1 ? Math.min(100, Math.round((done / (total - 1)) * 100)) : done > 0 ? 100 : 0
    const barFill = Math.round((done / total) * 100)
    const vars = '--st-n: ' + String(total) + '; --st-fill: ' + String(lineFill) + '%'
    return html`<div class="seq">
      ${heading(spec.title, String(done) + ' / ' + String(total))}
      ${direction === 'vertical'
        ? html`<div class="seq__bar"><span style="width: ${String(barFill)}%"></span></div>`
        : nothing}
      <ol class="st" data-direction=${direction} style=${vars}>
        ${direction === 'horizontal'
          ? html`<span class="st__line"><span class="st__fill"></span></span>`
          : nothing}
        ${spec.steps.map((step, index) => html`<li class="st__item" data-state=${states[index] ?? 'pending'}>
          <span class="st__bullet">${bullet(states[index], index)}</span>
          <span class="st__body">
            <span class="st__label">${step.title}</span>
            ${step.detail === undefined ? nothing : html`<span class="st__detail">${step.detail}</span>`}
          </span>
        </li>`)}
      </ol>
    </div>`
  }
}
