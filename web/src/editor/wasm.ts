/** The engine as WebAssembly, or what reads Figma files. It keeps what one desk has open. */
type Wasm = {
  memory: WebAssembly.Memory
  blood_alloc: (size: number, align: number) => number
  blood_free: (at: number, size: number) => void
  dy_new: () => bigint
  dy_call: (desk: bigint, name: number, nameSize: number, args: number, argsSize: number) => number
  /** Only what reads Figma files has it. */
  dy_file?: (desk: bigint, data: number, size: number) => number
  dy_answer: (desk: bigint, out: number, size: number) => void
  __wasm_call_ctors: () => void
}
const parts = ['blood_alloc', 'blood_free', 'dy_new', 'dy_call', 'dy_answer', '__wasm_call_ctors']
const isWasm = (it: WebAssembly.Exports): it is WebAssembly.Exports & Wasm =>
  it.memory instanceof WebAssembly.Memory && parts.every((name) => typeof it[name] === 'function')

const write = new TextEncoder()

export const openDesk = async (code: WebAssembly.Module) => {
  const { exports: wasm } = await WebAssembly.instantiate(code)
  if (!isWasm(wasm)) throw new Error('The design engine does not fit this page. Load the page again.')
  wasm.__wasm_call_ctors()
  const desk = wasm.dy_new()
  const put = (bytes: Uint8Array): [number, number] => {
    const at = wasm.blood_alloc(bytes.length || 1, 16) >>> 0
    new Uint8Array(wasm.memory.buffer).set(bytes, at)
    return [at, bytes.length]
  }
  const drop = ([at, size]: [number, number]) => wasm.blood_free(at, size || 1)
  const answer = (size: number) => {
    const out = wasm.blood_alloc(size || 1, 16) >>> 0
    wasm.dy_answer(desk, out, size)
    const bytes = new Uint8Array(wasm.memory.buffer, out, size).slice()
    drop([out, size])
    return bytes
  }
  return {
    /** Calls the engine. What another engine answered goes in as it is. */
    call(method: string, args: unknown) {
      const name = put(write.encode(method))
      const given = put(args instanceof Uint8Array ? args : write.encode(JSON.stringify(args)))
      const size = wasm.dy_call(desk, ...name, ...given) >>> 0
      drop(name)
      drop(given)
      return answer(size)
    },
    /** Opens the `canvas.fig` of a Figma file. */
    file(bytes: Uint8Array) {
      const data = put(bytes)
      const size = (wasm.dy_file?.(desk, ...data) ?? 0) >>> 0
      drop(data)
      return answer(size)
    },
  }
}
