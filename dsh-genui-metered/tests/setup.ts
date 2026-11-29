/** jsdom gaps: constructable stylesheets and canvas 2d used by the A2UI basic catalog and vega. */
if (typeof CSSStyleSheet !== 'undefined' && typeof CSSStyleSheet.prototype.replaceSync !== 'function') {
  CSSStyleSheet.prototype.replaceSync = function replaceSync(): void {}
}
if (typeof HTMLCanvasElement !== 'undefined') {
  const graceful = (): unknown => ({ measureText: (text: unknown) => ({ width: String(text).length * 8 }) })
  HTMLCanvasElement.prototype.getContext = function getContext(): unknown {
    return graceful()
  }
}
