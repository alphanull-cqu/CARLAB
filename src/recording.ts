import { ChallengeSim, maxFrames } from './challenge'
import type { Command } from './sim'

// Little-endian doubles preserve Python commands exactly, including steering rounding.
// One control lasts six physics steps, except the final command which can end at any step.
export function pack(ticks: { cmd: Command }[]) {
  if (!ticks.length || ticks.length > maxFrames) throw Error('无效记录长度')
  const data = new DataView(new ArrayBuffer(17 * ticks.length))
  ticks.forEach(({ cmd }, i) => {
    data.setFloat64(i * 17, cmd.v, true)
    data.setFloat64(i * 17 + 8, cmd.steer, true)
    data.setUint8(i * 17 + 16, +cmd.brake + 2 * +cmd.hand)
  })
  let raw = ''
  for (const byte of new Uint8Array(data.buffer)) raw += String.fromCharCode(byte)
  return btoa(raw)
}
export function replay(raw: string) {
  if (!raw || raw.length > maxFrames * 24) throw Error('无效长度')
  const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0))
  if (!bytes.length || bytes.length % 17 || bytes.length > maxFrames * 17) throw Error('无效帧')
  const data = new DataView(bytes.buffer),
    sim = new ChallengeSim()
  for (let i = 0; i < bytes.length; i += 17) {
    const v = data.getFloat64(i, true),
      steer = data.getFloat64(i + 8, true),
      flag = bytes[i + 16]
    if (
      sim.status ||
      !Number.isFinite(v) ||
      v < -7 ||
      v > 27 ||
      !Number.isFinite(steer) ||
      Math.abs(steer) > 36.000001 ||
      flag > 3
    )
      throw Error('无效控制')
    const cmd = { v, steer, hand: !!(flag & 2), brake: !!(flag & 1) }
    for (let j = 0; j < 6 && !sim.status; j++) sim.step(cmd)
  }
  if (!sim.success || sim.lap !== 3 || sim.splits.length !== 12 || sim.branches.length !== 3)
    throw Error('未通过全程复算')
  return sim.score()
}
