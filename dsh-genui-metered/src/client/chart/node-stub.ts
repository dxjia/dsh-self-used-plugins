/** Browser stand-in for node builtins that vega's node-only paths require. */
const noop = (): undefined => undefined

class Readable {}
class Writable {}
class Duplex {}
class Transform {}

const base: Record<string, unknown> = {
  Readable,
  Writable,
  Duplex,
  Transform,
  readFileSync: noop,
  existsSync: () => false,
  createReadStream: noop,
  createWriteStream: noop,
  readFile: noop,
  writeFile: noop,
}

/** Any member access yields a noop unless explicitly defined. */
export default new Proxy(base, {
  get: (target, prop) => (prop in target ? target[prop as string] : noop),
})