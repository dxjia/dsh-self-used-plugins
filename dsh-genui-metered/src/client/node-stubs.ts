/**
 * Browser stubs for Node built-ins the streaming compiler imports but never
 * calls in a browser: file-backed catalog providers and on-disk skill output
 * are host-only paths. Bundled in place of fs/path so the lazy chunk loads
 * without a synchronous require('fs') or require('path').
 */

function unavailable(name: string): never {
  throw new Error(name + ' is unavailable in the browser')
}

/** fs members referenced by @a2ui/agent's file-backed catalog and skill output. */
export function readFileSync(): never { return unavailable('fs.readFileSync') }
export function existsSync(): never { return unavailable('fs.existsSync') }
export function realpathSync(): never { return unavailable('fs.realpathSync') }
export function mkdirSync(): never { return unavailable('fs.mkdirSync') }
export function rmSync(): never { return unavailable('fs.rmSync') }
export function writeFileSync(): never { return unavailable('fs.writeFileSync') }

/** path members referenced by @a2ui/agent's on-disk skill output. */
export const sep = '/'
export function dirname(): never { return unavailable('path.dirname') }
export function join(): never { return unavailable('path.join') }
function isAbsolute(): boolean { return false }
export const posix = { dirname, join, sep: '/', isAbsolute }
export const win = { dirname, join, sep: '\\', isAbsolute }
export const win32 = win
