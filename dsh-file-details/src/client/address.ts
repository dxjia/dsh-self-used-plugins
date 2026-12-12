/**
 * Build one file's `dsh-resource://file/session/…` address.
 *
 * The grammar is the shared workspace-path helper's: every path segment is
 * component-encoded, with `:` left literal for Windows drive letters. The view
 * carries paths relative to the workspace root, which is exactly what a
 * session-scoped address holds.
 */

/** Component-encode one segment, keeping `:` literal. */
function encodeSegment(segment: string): string {
  return encodeURIComponent(segment).replace(/%3A/gi, ':')
}

/**
 * Build a Session-scoped file address.
 * @param sessionId - the Session whose workspace root resolves the path.
 * @param relativePath - workspace-relative `/`-separated path.
 * @returns the `dsh-resource://file/session/<id>/<path>` address.
 */
export function fileAddressFor(sessionId: string, relativePath: string): string {
  const normalized = relativePath.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '')
  const encoded = normalized.split('/').map(encodeSegment).join('/')
  return `dsh-resource://file/session/${encodeSegment(sessionId)}/${encoded}`
}
