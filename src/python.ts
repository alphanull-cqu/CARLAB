import type { Command, Simulation } from './sim'
import { rad } from './track'
export type Picture = { name: string; w: number; h: number; data: Uint8Array }
export type Output = {
  executed: number[]
  variables: Record<string, string>
  kind: 'wait' | 'end' | 'error' | 'ready'
  opened: string[]
  reads: string[]
  drive: [number, number, boolean, boolean, number[]] | null
  log: string[]
  images: Picture[]
  plots: Record<string, number>
  text?: string
}
export type Inputs = {
  frame: number
  time: number
  speed: number
  steering: number
  focused: boolean
  keys?: string[]
  cameras: string[]
  ultra?: Record<string, number | null>
  radar?: ReturnType<Simulation['radar']>
  odom?: ReturnType<Simulation['odometry']>
  dynamics?: ReturnType<Simulation['dynamics']>
}
export function measure(
  sim: Simulation,
  enabled: string[],
  keys: string[],
  focused: boolean,
  frame: number,
  cameras: string[],
): Inputs {
  // Positive allow-list. Never send the sim, level, world pose, hidden target IDs or score.
  const input: Inputs = {
    frame,
    time: +sim.time.toFixed(6),
    speed: sim.p.speed,
    steering: sim.p.steer,
    focused: focused && enabled.includes('keys'),
    cameras,
  }
  if (enabled.includes('keys')) input.keys = focused ? keys : []
  const ultra = enabled.includes('ultra'),
    radar = enabled.includes('radar')
  if (ultra || radar) {
    const obstacles = sim.obstacles()
    if (ultra)
      input.ultra = Object.fromEntries(
        Object.entries(sim.ultrasonic(obstacles)).map(([k, x]) => [k, x >= 14 ? null : x]),
      )
    if (radar) input.radar = sim.radar(obstacles)
  }
  if (enabled.includes('odom')) input.odom = sim.odometry()
  if (enabled.includes('dynamics')) input.dynamics = sim.dynamics()
  return input
}
export function action(out: Output): Command {
  const d = out.drive
  if (!d) return { v: 0, steer: 0, brake: false, hand: false }
  if (
    !Array.isArray(d) ||
    !Number.isFinite(d[0]) ||
    !Number.isFinite(d[1]) ||
    Math.abs(d[1]) > Math.PI / 5 + 1e-8 ||
    d[0] < -7 ||
    d[0] > 27
  )
    throw Error('指令超出范围')
  return { v: d[0], steer: d[1] / rad, brake: d[2] === true, hand: d[3] === true }
}
export class Python {
  private worker = new Worker('./driver.js')
  private deadline = 0
  private resolve?: (value: Output) => void
  private reject?: (reason: Error) => void
  private bytes!: Uint8Array
  private sync!: Int32Array
  private encoder = new TextEncoder()
  ready: Promise<Output>
  constructor() {
    this.ready = this.listen(90000)
    this.ready.catch(() => {})
    this.worker.onmessage = (e) => {
      clearTimeout(this.deadline)
      this.resolve?.(e.data)
    }
    this.worker.onerror = (e) => {
      clearTimeout(this.deadline)
      this.reject?.(new Error(e.message || 'Python 加载失败'))
    }
  }
  private listen(ms = 3500) {
    return new Promise<Output>((resolve, reject) => {
      this.resolve = resolve
      this.reject = reject
      this.deadline = window.setTimeout(() => {
        this.worker.terminate()
        reject(
          new Error(
            ms > 3500 ? 'Python 加载超时' : '单周期执行超过 3.5 秒 · 检查死循环或耗时运算，已强制停车',
          ),
        )
      }, ms)
    })
  }
  async start(code: string, devices: string[], tracing: boolean, weights?: string) {
    const ready = await this.ready
    if (ready.kind !== 'ready') return ready
    const buffer = new SharedArrayBuffer(65536 + 224 * 126 * 8)
    this.bytes = new Uint8Array(buffer)
    this.sync = new Int32Array(buffer, 0, 2)
    const next = this.listen()
    this.worker.postMessage({ code, devices, tracing, weights, buffer })
    return next
  }
  step(input: Inputs | undefined, photos: Record<string, Uint8Array> = {}) {
    const { bytes, sync } = this
    // Some Chromium versions disallow encodeInto on a SharedArrayBuffer view.
    const json = this.encoder.encode(JSON.stringify(input || {}))
    if (json.length > 65528) throw Error('测量数据超过缓冲区')
    bytes.set(json, 8)
    for (const name of input?.cameras || [])
      bytes.set(photos[name], 65536 + (name === 'rear' ? 224 * 126 * 4 : 0))
    const next = this.listen()
    Atomics.store(sync, 0, input ? json.length : -1)
    Atomics.notify(sync, 0)
    return next
  }
  close() {
    this.worker.terminate()
    clearTimeout(this.deadline)
    this.reject?.(new Error('已停止'))
  }
}
