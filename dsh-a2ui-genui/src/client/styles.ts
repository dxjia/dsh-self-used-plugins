/** Stylesheet installation for the genui card chrome. */
import type { Context } from '@deepseek-ai/cordis'

const CSS = `
.dsh-a2ui-genui-row {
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
.dsh-a2ui-genui-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-a2ui-genui-card__title {
  font-size: 12px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary);
}
.dsh-a2ui-genui-card__surface {
  /* Adaptive height: the card grows with its content; no inner scroll container. */
  overflow-x: auto;
}
.dsh-a2ui-genui-card__surface { position: relative; }
.dsh-a2ui-genui-card__fade { position: absolute; left: 0; right: 0; bottom: 0; height: 56px; pointer-events: none; background: linear-gradient(to bottom, transparent, var(--dsw-alias-bg-layer-1)); }
.dsh-a2ui-genui-card__toggle { align-self: flex-start; padding: 3px 12px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-xs); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-size: 12px; cursor: pointer; }
.dsh-a2ui-genui-row--error {
  color: var(--dsw-alias-label-danger, var(--dsw-alias-label-secondary));
}
.dsh-a2ui-genui-note {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.dsh-a2ui-genui-card__header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.dsh-a2ui-genui-card__zoom { display: inline-grid; width: 24px; height: 24px; place-items: center; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-xs); background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.dsh-a2ui-genui-card__zoom:hover { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-selected); }
.dsh-a2ui-genui-zoom { position: fixed; inset: 0; z-index: 9999; display: flex; align-items: center; justify-content: center; padding: 24px; background: var(--dsw-alias-bg-mask-2); }
.dsh-a2ui-genui-zoom__panel { display: flex; flex-direction: column; width: min(92vw, 1100px); max-height: 86vh; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-layer-1); box-shadow: 0 18px 50px rgb(0 0 0 / 35%); overflow: hidden; }
.dsh-a2ui-genui-zoom__head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; border-bottom: 0.5px solid var(--dsw-alias-border-l2); }
.dsh-a2ui-genui-zoom__title { font-size: 14px; font-weight: 600; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-a2ui-genui-zoom__close { display: inline-grid; width: 28px; height: 28px; place-items: center; border: 0; border-radius: var(--dsw-radius-xs); background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
.dsh-a2ui-genui-zoom__close:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.dsh-a2ui-genui-zoom__body { overflow: auto; padding: 14px; }
.dsh-a2ui-genui-dfx { display: flex; flex-direction: column; gap: 10px; }
.dsh-a2ui-genui-dfx__picker { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dsh-a2ui-genui-dfx__search { flex: 1 1 180px; max-width: 280px; padding: 4px 8px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-xs); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 12px; }
.dsh-a2ui-genui-dfx__section { margin-top: 6px; font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.dsh-a2ui-genui-dfx__section--muted { color: var(--dsw-alias-label-secondary); font-weight: 500; }
.dsh-a2ui-genui-dfx__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
.dsh-a2ui-genui-dfx__metric { display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); }
.dsh-a2ui-genui-dfx__metric-label { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.dsh-a2ui-genui-dfx__metric-value { font-size: 20px; font-weight: 650; color: var(--dsw-alias-label-primary); font-variant-numeric: tabular-nums; }
.dsh-a2ui-genui-dfx__metric--accent .dsh-a2ui-genui-dfx__metric-value { color: var(--dsw-alias-brand-text); }
.dsh-a2ui-genui-dfx__metric--accent { border-color: var(--dsw-alias-border-selected); }
.dsh-a2ui-genui-dfx__metric-hint { font-size: 10px; line-height: 1.4; color: var(--dsw-alias-label-tertiary); }
.dsh-a2ui-genui-dfx__rows { display: flex; flex-direction: column; gap: 3px; font-size: 12px; color: var(--dsw-alias-label-primary); }
.dsh-a2ui-genui-dfx__rows > div { display: flex; justify-content: space-between; gap: 12px; }
.dsh-a2ui-genui-dfx__rows > div > span:last-child { font-variant-numeric: tabular-nums; }
.dsh-a2ui-genui-dfx__rows--muted { color: var(--dsw-alias-label-secondary); }
.dsh-a2ui-genui-dfx__select { max-width: 420px; padding: 4px 8px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-xs); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }
.dsh-a2ui-genui-dfx__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 6px 16px; font-size: 12px; color: var(--dsw-alias-label-primary); }
.dsh-a2ui-genui-dfx__export { align-self: flex-start; padding: 4px 12px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-xs); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); cursor: pointer; }
`

/** Install the plugin stylesheet for the lifetime of the fiber. */
export function installStyles(ctx: Context): void {
  ctx.effect(() => {
    if (typeof document === 'undefined') return () => {}
    const style = document.createElement('style')
    style.dataset.plugin = 'dsh-a2ui-genui'
    style.dataset.path = 'a2ui-genui.css'
    style.textContent = CSS
    document.head.append(style)
    return () => { style.remove() }
  }, 'a2ui-genui: styles')
}