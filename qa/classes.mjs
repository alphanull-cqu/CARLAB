// Optional arguments: two actual complete .carlab archives, optional xlsx verification destination.
// All tests use a disposable data directory and loopback. No student programs are run by the host.
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'
import { WebSocket } from 'ws'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'

const dir = mkdtempSync(join(tmpdir(), 'CARLAB-grade-'))
for (const f of ['room.cjs', 'tower.html']) copyFileSync('teacher/bin/' + f, join(dir, f))
const origin = 'http://127.0.0.1:5208',
  clients = []
let host
async function start() {
  host = spawn(process.execPath, ['room.cjs'], {
    cwd: dir,
    env: { ...process.env, CUP_PORT: '5208' },
    windowsHide: true,
  })
  host.stderr.pipe(process.stderr)
  await Promise.race([
    once(host.stdout, 'data'),
    once(host, 'exit').then(() => {
      throw Error('启动失败')
    }),
  ])
}
async function stop() {
  for (const ws of clients) ws.terminate()
  if (host?.exitCode === null) {
    host.kill()
    await once(host, 'exit')
  }
}
const api = (op, data) =>
  fetch(
    origin + '/api/' + op,
    data
      ? {
          method: 'POST',
          headers: { origin, 'content-type': 'application/json' },
          body: JSON.stringify(data),
        }
      : {},
  ).then((r) => r.json())
const status = (id) => api('status?id=' + id)
async function open(msg) {
  const ws = new WebSocket(origin.replace('http', 'ws') + '/class-link', { origin: 'http://127.0.0.1:5188' })
  const inbox = []
  clients.push(ws)
  ws.on('message', (buf) => inbox.push(JSON.parse(buf.toString())))
  await once(ws, 'open')
  ws.send(JSON.stringify({ kind: 'join', ...msg }))
  async function read(...types) {
    for (let i = 0; i < 800; i++) {
      const j = inbox.findIndex((x) => types.includes(x.kind))
      if (j >= 0) return inbox.splice(j, 1)[0]
      await sleep(10)
    }
    throw Error('消息超时 ' + types)
  }
  async function submit(group, ok = true) {
    ws.send(gzipSync(JSON.stringify(group)))
    const r = await read('receipt', 'invalid')
    assert.equal(r.kind, ok ? 'receipt' : 'invalid', r.message)
    if (ok)
      assert.equal(
        r.steps,
        group.reduce((t, x) => t + x.steps, 0),
      )
    return r.id
  }
  return { ws, read, submit, login: await read('joined', 'denied') }
}
try {
  await start()
  assert.equal((await fetch(origin + '/api/create', { method: 'POST' })).status, 403)
  const { id } = await api('create', { name: '实机验收 · 智能车 01 班' })
  const { code } = (await status(id)).classes[0]
  const other = (await api('create', { name: '隔离班级' })).id
  assert.equal((await open({ name: '验证', no: '0000', code: '000000' })).login.kind, 'denied')
  const packs = process.argv.slice(2, 4).map((p) => JSON.parse(gunzipSync(readFileSync(p))))
  for (const { player, reports } of packs) {
    const { name, no } = player,
      msg = { name, no, code }
    const conn = await open(msg),
      { login, submit } = conn
    assert.equal(login.kind, 'joined')
    assert.equal((await open(msg)).login.kind, 'denied')
    const groups = Array.from({ length: 6 }, (_, i) =>
      reports.filter((r) => r.stage === i).sort((a, b) => a.variant - b.variant),
    )
    const one = groups[5][0],
      two = groups[1]
    await submit([{ ...one, steps: one.steps - 1 }], false)
    await submit([{ ...one, studentNo: 'other' }], false)
    await submit([{ ...one, trial: true }], false)
    await submit([{ ...one, sourceHash: '0'.repeat(64) }], false)
    const broken = structuredClone(one)
    broken.ticks[10].vehicle.x += 0.1
    await submit([broken], false)
    await submit(two.slice(0, 1), false)
    await submit([two[0], { ...two[1], attempt: 'wrong' }], false)
    let last
    for (const group of groups) last = await submit(group)
    assert.equal(await submit(groups[5]), last)
    const query = '?id=' + id + '&seat=' + login.seat
    assert.equal((await api('history' + query)).length, 6)
    assert.deepEqual((await api('report' + query + '&run=' + last))[0], one)
    const { rows } = await conn.read('board')
    assert.equal(JSON.stringify(rows).includes(no), false)
    assert(rows.every((x) => !x.hash && !x.code && !x.ticket))
    const { token } = await api('transfer', { id, seat: login.seat })
    assert.equal((await open({ ...msg, transfer: token })).login.seat, login.seat)
    assert.equal((await open({ ...msg, ticket: login.ticket })).login.kind, 'denied')
    const rebound = await open({ ...msg, transfer: (await api('transfer', { id, seat: login.seat })).token })
    await rebound.submit(groups[5].map((r) => ({ ...r, playerId: 'moved-device' })))
    assert.equal((await api('history' + query)).length, 6)
    const row = (await status(id)).rows.find((x) => x.no === no)
    assert.deepEqual(
      row.times,
      groups.map((g) => g.reduce((n, r) => n + r.steps, 0)),
    )
    console.log('双工况、复核、防重、换机、复盘通过', name, row.times)
  }
  assert.equal((await status(other)).rows.length, 0)
  const otherCode = (await status(other)).classes.find((c) => c.id === other).code
  const startMs = Date.now()
  const peers = await Promise.all(
    Array.from({ length: 100 }, (_, i) =>
      open({ name: '测试连接', no: 'T' + String(i).padStart(4, '0'), code: otherCode }),
    ),
  )
  await Promise.all(
    peers.map(async (p) => {
      assert.equal(p.login.kind, 'joined')
      p.ws.send(JSON.stringify({ kind: 'status', stage: -1, mode: 'free', passed: 0 }))
      await p.read('alive')
    }),
  )
  const roster = (await status(other)).rows
  assert.equal(roster.filter((r) => r.online && r.activity?.passed === 0).length, 100)
  assert(roster.every((r) => r.times.every((t) => t == null)))
  console.log('隔离班级 100 个回环连接在线，未注入成绩', Date.now() - startMs, 'ms')
  await api('toggle', { id })
  assert.equal((await open({ name: '验证', no: '0', code })).login.kind, 'denied')
  await api('toggle', { id })
  await stop()
  await start()
  const st = await status(id)
  assert.equal(st.rows.length, packs.length)
  const x = Buffer.from(await (await fetch(origin + '/api/export?id=' + id)).arrayBuffer())
  assert.equal(x.subarray(0, 2).toString(), 'PK')
  if (process.argv[4]) writeFileSync(process.argv[4], x)
  console.log('跨班隔离、暂停、重启和 XLSX 通过', x.length)
} finally {
  await stop()
}
