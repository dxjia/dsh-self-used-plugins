/** Stylesheet installation for the genui card chrome. */
import type { Context } from '@deepseek-ai/cordis'

const CSS = `
.dsh-genui-metered-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}
.dsh-genui-metered-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-genui-metered-card__title {
  font-size: 12px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary);
}
.dsh-genui-metered-card__surface {
  /* Adaptive height: the card grows with its content; no inner scroll container. */
  overflow-x: auto;
}
.dsh-genui-metered-card__surface { position: relative; }
/* Cross-fade: the content is invisible under the skeleton overlay, then both
   transition at once so the card reads as "generated" rather than "popped in". */
.dsh-genui-metered-card__content { opacity: 0; transition: opacity 240ms ease; }
.dsh-genui-metered-card__surface.is-revealed .dsh-genui-metered-card__content { opacity: 1; }
.dsh-genui-metered-card__skeleton {
  position: absolute; inset: 0; padding: 14px 16px; z-index: 2;
  opacity: 1; pointer-events: none; transition: opacity 240ms ease;
}
.dsh-genui-metered-card__surface.is-revealed .dsh-genui-metered-card__skeleton { opacity: 0; }
.dsh-genui-metered-skeleton { display: flex; flex-direction: column; gap: 8px; }
.dsh-genui-metered-skeleton__bar {
  border-radius: 6px;
  background: linear-gradient(90deg, var(--dsw-alias-bg-layer-2, #f2f4f7) 25%, var(--dsw-alias-bg-layer-3, rgba(127, 140, 160, 0.18)) 37%, var(--dsw-alias-bg-layer-2, #f2f4f7) 63%);
  background-size: 400% 100%;
  animation: dsh-genui-shimmer 1.4s ease infinite;
}
@keyframes dsh-genui-shimmer {
  0% { background-position: 100% 0; }
  100% { background-position: -100% 0; }
}
.dsh-genui-metered-card__fade { position: absolute; left: 0; right: 0; bottom: 0; height: 56px; pointer-events: none; background: linear-gradient(to bottom, transparent, var(--dsw-alias-bg-layer-1)); }
.dsh-genui-metered-card__toggle { align-self: flex-start; padding: 3px 12px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-xs); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-size: 12px; cursor: pointer; }
.dsh-genui-metered-row--error {
  color: var(--dsw-alias-label-danger, var(--dsw-alias-label-secondary));
}
/* Map the A2UI catalog's theme tokens onto the host palette so surfaces follow
   light and dark mode instead of always painting a light card. */
.dsh-genui-metered-surface {
  --a2ui-color-background: var(--dsw-alias-bg-base, var(--dsw-alias-bg-layer-1, #ffffff));
  --a2ui-color-on-background: var(--dsw-alias-label-primary, #101828);
  --a2ui-color-surface: var(--dsw-alias-bg-layer-1, #ffffff);
  --a2ui-color-on-surface: var(--dsw-alias-label-primary, #101828);
  --a2ui-color-border: var(--dsw-alias-border-l2, rgba(16, 24, 40, 0.12));
  --a2ui-color-input: var(--dsw-alias-bg-layer-2, #ffffff);
  --a2ui-color-on-input: var(--dsw-alias-label-primary, #101828);
  --a2ui-color-secondary: var(--dsw-alias-bg-layer-2, #f2f4f7);
  --a2ui-color-on-secondary: var(--dsw-alias-label-primary, #101828);
  --a2ui-color-secondary-hover: var(--dsw-alias-bg-layer-3, rgba(127, 140, 160, 0.18));
  --a2ui-color-primary: var(--dsw-alias-brand-fill, var(--dsw-alias-brand-text, #2f6fed));
  --a2ui-color-on-primary: #ffffff;
  --a2ui-color-primary-hover: var(--dsw-alias-brand-fill, var(--dsw-alias-brand-text, #2f6fed));
  --a2ui-color-primary-dark: var(--dsw-alias-brand-fill, var(--dsw-alias-brand-text, #2f6fed));
  --a2ui-color-primary-light: var(--dsw-alias-brand-fill, var(--dsw-alias-brand-text, #2f6fed));
  color: var(--dsw-alias-label-primary, #101828);
}
/* Markdown tables arrive from Text with no styling at all: cells get 1px of
   padding and share the body font, so a table reads as run-together text. The
   model writes tables often, so give them the same quiet treatment as charts. */
.dsh-genui-metered-surface table {
  width: 100%;
  margin: 6px 0;
  border-collapse: collapse;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.dsh-genui-metered-surface th,
.dsh-genui-metered-surface td {
  padding: 6px 10px;
  text-align: left;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}
.dsh-genui-metered-surface th {
  font-size: 11px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary);
}
.dsh-genui-metered-surface tbody tr:last-child td { border-bottom: 0; }
.dsh-genui-metered-surface table code { font-size: 11px; }
/* The A2UI image element sizes itself from an inner img that uses
   max-width:100%, so inside a centre-aligned column the two widths depend on
   each other and both collapse to zero. Giving the host element an explicit
   width restores the intrinsic aspect ratio of the image. */
a2ui-image { display: block; width: 100%; min-width: 0; }
a2ui-image > img { width: 100%; height: auto; }
.dsh-genui-metered-note {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.dsh-genui-metered-card__header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.dsh-genui-metered-card__actions { position: relative; display: flex; align-items: center; gap: 6px; }
.dsh-genui-metered-card__menu { position: absolute; top: calc(100% + 4px); right: 0; z-index: 30; display: flex; flex-direction: column; min-width: 180px; padding: 4px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); box-shadow: 0 8px 24px rgb(0 0 0 / 18%); }
.dsh-genui-metered-card__menu-item { display: block; width: 100%; text-align: left; padding: 6px 8px; border: 0; border-radius: var(--dsw-radius-xs); background: transparent; color: var(--dsw-alias-label-primary); font-size: 12px; white-space: nowrap; cursor: pointer; }
.dsh-genui-metered-card__menu-item:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.dsh-genui-metered-card__menu-item:disabled { color: var(--dsw-alias-label-tertiary); cursor: not-allowed; }
.dsh-genui-metered-card__zoom, .dsh-genui-metered-card__export { display: inline-grid; width: 24px; height: 24px; place-items: center; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-xs); background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.dsh-genui-metered-card__zoom:hover, .dsh-genui-metered-card__export:hover { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-selected); }
.dsh-genui-metered-zoom { position: fixed; inset: 0; z-index: 9999; display: flex; align-items: center; justify-content: center; padding: 24px; background: var(--dsw-alias-bg-mask-2); }
.dsh-genui-metered-zoom__panel { display: flex; flex-direction: column; width: min(92vw, 1100px); max-height: 86vh; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-layer-1); box-shadow: 0 18px 50px rgb(0 0 0 / 35%); overflow: hidden; }
.dsh-genui-metered-zoom__head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; border-bottom: 0.5px solid var(--dsw-alias-border-l2); }
.dsh-genui-metered-zoom__title { font-size: 14px; font-weight: 600; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-genui-metered-zoom__close { display: inline-grid; width: 28px; height: 28px; place-items: center; border: 0; border-radius: var(--dsw-radius-xs); background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.dsh-genui-metered-zoom__close:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.dsh-genui-metered-zoom__body { overflow: auto; padding: 14px; }
.dsh-genui-metered-dfx { display: flex; flex-direction: column; gap: 10px; }
.dsh-genui-metered-dfx__panels { display: flex; flex-direction: column; gap: 10px; transition: opacity 120ms ease; }
.dsh-genui-metered-dfx__panels--loading { opacity: 0.55; }
.dsh-genui-metered-dfx__picker { position: relative; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dsh-genui-metered-dfx__search { flex: 1 1 180px; max-width: 280px; padding: 4px 8px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-xs); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 12px; }
.dsh-genui-metered-dfx__section { margin-top: 6px; font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.dsh-genui-metered-dfx__section--muted { color: var(--dsw-alias-label-secondary); font-weight: 500; }
.dsh-genui-metered-dfx__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
.dsh-genui-metered-dfx__metric { display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); }
.dsh-genui-metered-dfx__metric-label { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.dsh-genui-metered-dfx__metric-value { font-size: 20px; font-weight: 650; color: var(--dsw-alias-label-primary); font-variant-numeric: tabular-nums; }
.dsh-genui-metered-dfx__metric--accent .dsh-genui-metered-dfx__metric-value { color: var(--dsw-alias-brand-text); }
.dsh-genui-metered-dfx__metric--accent { border-color: var(--dsw-alias-border-selected); }
.dsh-genui-metered-dfx__metric-hint { font-size: 10px; line-height: 1.4; color: var(--dsw-alias-label-tertiary); }
.dsh-genui-metered-dfx__rows { display: flex; flex-direction: column; gap: 3px; font-size: 12px; color: var(--dsw-alias-label-primary); }
.dsh-genui-metered-dfx__rows > div { display: flex; justify-content: space-between; gap: 12px; }
.dsh-genui-metered-dfx__rows > div > span:last-child { font-variant-numeric: tabular-nums; }
.dsh-genui-metered-dfx__rows--muted { color: var(--dsw-alias-label-secondary); }
.dsh-genui-metered-dfx__dropdown { position: absolute; top: calc(100% + 4px); left: 0; z-index: 20; width: min(100%, 340px); border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); box-shadow: 0 8px 24px rgb(0 0 0 / 18%); }
.dsh-genui-metered-dfx__list { max-height: 320px; overflow-y: auto; display: block; padding: 4px; }
.dsh-genui-metered-dfx__item { display: block; width: 100%; text-align: left; padding: 6px 8px; border: 0; border-radius: var(--dsw-radius-xs); background: transparent; color: var(--dsw-alias-label-primary); font-size: 12px; cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-genui-metered-dfx__item:hover { background: var(--dsw-alias-bg-layer-2); }
.dsh-genui-metered-dfx__item--active { color: var(--dsw-alias-brand-text); }
.dsh-genui-metered-dfx__item--archived { color: var(--dsw-alias-label-tertiary); }
.dsh-genui-metered-dfx__badge { margin-left: 6px; padding: 0 4px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-xs); font-size: 10px; }
.dsh-genui-metered-dfx__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 6px 16px; font-size: 12px; color: var(--dsw-alias-label-primary); }
.dsh-genui-metered-dfx__more { display: block; width: 100%; text-align: center; padding: 6px 8px; border: 0; border-top: 0.5px solid var(--dsw-alias-border-l2); background: transparent; color: var(--dsw-alias-label-secondary); font-size: 12px; cursor: pointer; }
.dsh-genui-metered-dfx__more:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.dsh-genui-metered-dfx__export { align-self: flex-start; padding: 4px 12px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-xs); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); cursor: pointer; }
`

/** Install the plugin stylesheet for the lifetime of the fiber. */
export function installStyles(ctx: Context): void {
  ctx.effect(() => {
    if (typeof document === 'undefined') return () => {}
    const style = document.createElement('style')
    style.dataset.plugin = 'dsh-genui-metered'
    style.dataset.path = 'a2ui-genui.css'
    style.textContent = CSS
    document.head.append(style)
    return () => { style.remove() }
  }, 'a2ui-genui: styles')
}