// Shared by the browser, LAN referee and offline/cloud replay engines.
// Keep separate steering tolerances for historical recording formats.
export const cupVersion = 'JL-CUP/3.0.1'
export const controlSteps = 6
export const controlBytes = 17

export function validControl(v: number, steer: number, limit: number) {
  return Number.isFinite(v) && v >= -7 && v <= 27 && Number.isFinite(steer) && Math.abs(steer) <= limit
}

export function putControl(view: DataView, i: number, v: number, steer: number, flags: number) {
  view.setFloat64(i, v, true)
  view.setFloat64(i + 8, steer, true)
  view.setUint8(i + 16, flags)
}

export function getControl(view: DataView, i: number) {
  return { v: view.getFloat64(i, true), steer: view.getFloat64(i + 8, true), flags: view.getUint8(i + 16) }
}

export function teacherHost(addr: string) {
  const [ip, p] = addr.split(':')
  const port = p ? Number(p) : 5194
  if (
    !/^(localhost|(?:\d{1,3}\.){3}\d{1,3})(:\d{1,5})?$/.test(addr) ||
    (ip !== 'localhost' && ip.split('.').some((x) => Number(x) > 255 || String(Number(x)) !== x)) ||
    port < 1 ||
    port > 65535
  )
    return
  return ip + ':' + port
}

export type Receipt = { number: number; room: string; ok: boolean; steps: number; message: string }
export type Packet = {
  kind: 'frame'
  n: number
  steps: number
  x: number
  z: number
  commands: [number, number, boolean, boolean, boolean, boolean][]
  hash: string
}

// Negotiated on ready. Header: sequence, step, two doubles, 32-byte program SHA-256.
// The legacy JSON path uses the same Packet and the same independent verifier.
const header = 56
export function encodeFrame(p: Packet) {
  if ((p.commands.length !== 1 && p.commands.length !== 2) || !/^[a-f0-9]{64}$/.test(p.hash))
    throw Error('无效比赛帧')
  const buf = new ArrayBuffer(header + p.commands.length * controlBytes)
  const view = new DataView(buf)
  view.setUint32(0, p.n, true)
  view.setUint32(4, p.steps, true)
  view.setFloat64(8, p.x, true)
  view.setFloat64(16, p.z, true)
  for (let i = 0; i < 32; i++) view.setUint8(24 + i, parseInt(p.hash.slice(2 * i, 2 * i + 2), 16))
  p.commands.forEach(([v, steer, brake, hand, front, radar], i) =>
    putControl(
      view,
      header + i * controlBytes,
      v,
      steer,
      +brake | (+hand << 1) | (+front << 2) | (+radar << 3),
    ),
  )
  return buf
}

const hex = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))
export function decodeFrame(bytes: Uint8Array): Packet {
  const n = bytes.byteLength - header
  if (n !== controlBytes && n !== 2 * controlBytes) throw Error('无效帧长度')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let hash = ''
  for (let i = 24; i < header; i++) hash += hex[bytes[i]]
  const commands: Packet['commands'] = []
  for (let i = header; i < bytes.length; i += controlBytes) {
    const { v, steer, flags } = getControl(view, i)
    if (flags > 15) throw Error('无效帧标志')
    commands.push([v, steer, !!(flags & 1), !!(flags & 2), !!(flags & 4), !!(flags & 8)])
  }
  return {
    kind: 'frame',
    n: view.getUint32(0, true),
    steps: view.getUint32(4, true),
    x: view.getFloat64(8, true),
    z: view.getFloat64(16, true),
    commands,
    hash,
  }
}
