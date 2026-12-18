// Loopback integration test only. Isolated room, no production records, no finishes.
// Each connection sends constant straight-line input for 15 s. No renderer or Python worker.
import { encodeFrame, decodeFrame } from '../src/protocol.ts'
import { WebSocket } from 'ws'
import { PortSim } from '../src/circuit.ts'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdtempSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
const test = {
  kind: 'frame',
  n: 65537,
  steps: 90,
  hash: 'a0b1c2d3'.repeat(8),
  x: -123.999,
  z: 0.01,
  commands: [
    [-0, Math.PI, true, false, true, false],
    [27, -36, false, true, false, true],
  ],
}
for (const packet of [test, { ...test, commands: test.commands.slice(0, 1) }]) {
  const wire = Buffer.from(encodeFrame(packet))
  const offset = Buffer.concat([Buffer.alloc(7), wire]).subarray(7)
  assert.deepEqual(decodeFrame(offset), packet)
  assert.throws(() => decodeFrame(wire.subarray(1)))
  wire[wire.length - 1] = 16
  assert.throws(() => decodeFrame(wire))
}
const cwd = mkdtempSync(join(tmpdir(), 'CARLAB-room-'))
// Optional release comparison. Only program files enter the temporary room.
const bin = process.argv[2] || 'teacher/bin'
for (const file of ['tower.html', 'room.cjs', 'observer.js', 'observer.html']) {
  if (existsSync(join(bin, file))) copyFileSync(join(bin, file), join(cwd, file))
}
const port = 5198,
  host = '127.0.0.1:' + port
const hash = createHash('sha256').update('car.drive(4,0)').digest('hex')
const server = spawn(process.execPath, ['room.cjs'], {
  env: { ...process.env, CUP_PORT: String(port) },
  cwd,
  windowsHide: true,
})
server.stderr.pipe(process.stderr)
const sockets = []
async function until(check) {
  const end = Date.now() + 7000
  while (!check()) {
    if (Date.now() > end) throw Error('Room timeout')
    await sleep(10)
  }
}
function socket(admin, handler) {
  const ws = new WebSocket('ws://' + host + (admin ? '/tower' : '/cup'), {
    origin: 'http://' + (admin ? host : '127.0.0.1:5188'),
  })
  sockets.push(ws)
  ws.on('message', (msg) => handler(JSON.parse(msg.toString())))
  return ws
}
async function load(size) {
  let board,
    dist = [],
    failures = [],
    rejoins = 0
  const admin = socket(true, (d) => {
    if (d.kind === 'board') board = d
  })
  await until(() => board && !board.start)
  const room = board.room
  const seats = Array.from({ length: size }, (_, i) => ({
    no: 'test_' + i,
    n: 0,
    pending: [],
    sim: new PortSim(),
    ready: false,
  }))
  function connect(seat) {
    const ws = (seat.ws = socket(false, (m) => {
      if (m.kind === 'ready') {
        if (seat.ticket) rejoins++
        if (!process.argv[2]) assert.equal(m.wire, 1)
        seat.binary = m.wire === 1
        seat.ticket = m.ticket
        seat.ready = true
        seat.start = m.start
        seat.pending.filter((x) => x.n >= m.n).forEach((x) => ws.send(x.data))
      }
      if (m.kind === 'start') seat.start = m.start
      if (m.kind === 'ack') {
        const msg = seat.pending.find((x) => x.n === m.n - 1)
        if (msg) dist.push(performance.now() - msg.time)
        seat.pending = seat.pending.filter((x) => x.n >= m.n)
      }
      if (m.kind === 'receipt' || m.kind === 'rejected') failures.push(m.message)
    }))
    ws.on('open', () =>
      ws.send(
        JSON.stringify({
          kind: 'join',
          name: '本机压测',
          no: seat.no,
          passed: 6,
          version: 'JL-CUP/3.0.1',
          room,
          ticket: seat.ticket,
          hash,
        }),
      ),
    )
  }
  seats.forEach(connect)
  await until(() => seats.every((s) => s.ready) && board.list.length === size)
  admin.send('start')
  await until(() => seats.every((s) => s.start))
  const start = seats[0].start
  assert(seats.every((s) => s.start === start))
  const packets = 150
  let jsonBytes = 0,
    binaryBytes = 0,
    sentBytes = 0
  for (let n = 0; n < packets; n++) {
    await sleep(Math.max(0, start + (n + 1) * 100 - Date.now()))
    if (n === 60) {
      seats[0].ready = false
      seats[0].ws.terminate()
    }
    if (n === 71) connect(seats[0])
    for (const s of seats) {
      const car = s.sim
      for (let j = 0; j < 12; j++) car.step({ v: 4, steer: 0, brake: false, hand: false })
      assert(!car.status)
      const input = [4, 0, false, false, false, false]
      const frame = {
        kind: 'frame',
        n,
        hash,
        steps: car.steps,
        x: car.p.x,
        z: car.p.z,
        commands: [input, input],
      }
      const encoded = encodeFrame(frame),
        legacy = JSON.stringify(frame)
      jsonBytes += Buffer.byteLength(legacy)
      binaryBytes += encoded.byteLength
      const data = !s.binary || s === seats.at(-1) ? legacy : encoded
      sentBytes += Buffer.byteLength(data)
      s.pending.push({ data, n, time: performance.now() })
      if (s.ready) s.ws.send(data)
    }
    assert.equal(failures.length, 0, failures[0])
  }
  await until(
    () =>
      seats.every((s) => !s.pending.length) &&
      board.list.length === size &&
      board.list.every((x) => x.steps === 12 * packets && x.live),
  )
  assert.equal(rejoins, 1)
  assert.equal(dist.length, size * packets)
  dist.sort((a, b) => a - b)
  const quant = (p) => +dist[Math.floor(dist.length * p)].toFixed(2)
  console.log(
    JSON.stringify({
      connections: size,
      seconds: packets / 10,
      verifiedSteps: 12 * packets * size,
      packets: dist.length,
      sentBytes,
      jsonBytes,
      binaryBytes,
      rejoins,
      p50ms: quant(0.5),
      p95ms: quant(0.95),
      p99ms: quant(0.99),
      rejected: failures.length,
    }),
  )
  admin.send('reset')
  await until(() => board.room !== room && !board.list.length)
  admin.close()
}
try {
  await once(server.stdout, 'data', { signal: AbortSignal.timeout(8000) })
  for (const count of [50, 100]) await load(count)
} finally {
  for (const ws of sockets) ws.terminate()
  server.kill()
}
