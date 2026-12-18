import { ChallengeSim, maxFrames } from './challenge'
import { controlSteps, controlBytes, getControl, putControl, validControl } from './protocol'
import type { Command } from './sim'

// Little-endian doubles preserve Python commands exactly, including steering rounding.
// One control lasts six physics steps, except the final command which can end at any step.
export function pack(ticks: { cmd: Command }[]) {
  if (!ticks.length || ticks.length > maxFrames) throw Error('无效记录长度')
  const data = new DataView(new ArrayBuffer(controlBytes * ticks.length))
  ticks.forEach(({ cmd }, i) => {
    putControl(data, i * controlBytes, cmd.v, cmd.steer, +cmd.brake + 2 * +cmd.hand)
  })
  let raw = ''
  for (const byte of new Uint8Array(data.buffer)) raw += String.fromCharCode(byte)
  return btoa(raw)
}
export function replay(raw: string) {
  if (!raw || raw.length > maxFrames * 24) throw Error('无效长度')
  const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0))
  if (!bytes.length || bytes.length % controlBytes || bytes.length > maxFrames * controlBytes)
    throw Error('无效帧')
  const data = new DataView(bytes.buffer),
    sim = new ChallengeSim()
  for (let i = 0; i < bytes.length; i += controlBytes) {
    const { v, steer, flags: flag } = getControl(data, i)
    if (sim.status || !validControl(v, steer, 36.000001) || flag > 3) throw Error('无效控制')
    const cmd = { v, steer, hand: !!(flag & 2), brake: !!(flag & 1) }
    for (let j = 0; j < controlSteps && !sim.status; j++) sim.step(cmd)
  }
  if (!sim.success || sim.lap !== 3 || sim.splits.length !== 12 || sim.branches.length !== 3)
    throw Error('未通过全程复算')
  return sim.score()
}
