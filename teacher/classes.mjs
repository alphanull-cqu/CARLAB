import { DatabaseSync } from 'node:sqlite'
import { createHash, randomInt, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { gunzip } from 'node:zlib'
import { promisify } from 'node:util'
import { WebSocketServer } from 'ws'
import { identity } from '../src/vault.ts'
import { validReport } from '../src/report.ts'
import { summary, results, verifyRun, mask, legs } from '../src/race.ts'
import { workbook } from './workbook.mjs'

const unzip = promisify(gunzip)
const pin = () => String(randomInt(100000, 1000000))
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const send = (ws, data) => {
  if (ws.readyState === 1) ws.send(JSON.stringify(data))
}
function refuse(ws, message, retry = false) {
  send(ws, { kind: 'denied', message, retry })
  ws.close(1008)
}
function grade(input, member) {
  if (!Array.isArray(input) || ![1, 2].includes(input.length)) throw Error()
  if (input.some((r) => r?.playerId !== input[0]?.playerId)) throw Error()
  const checks = input.map((r) => {
    validReport(r)
    if (
      r.student !== member.name ||
      r.studentNo !== member.no ||
      r.stage < 0 ||
      r.stage >= 6 ||
      r.sourceHash !== digest(r.code) ||
      r.ticks.some(
        (t) =>
          typeof t.sent !== 'boolean' ||
          (t.input.keys != null && (!Array.isArray(t.input.keys) || t.input.keys.length > 100)),
      ) ||
      !verifyRun(r)
    )
      throw Error()
    return summary(r, true)
  })
  const best = results(checks)[input[0].stage]
  if (
    !best ||
    best.runs.length !== checks.length ||
    checks.length !== legs[best.stage].length ||
    new Set(input.map((r) => r.uid)).size !== input.length
  )
    throw Error()
  return best
}

export function createClasses({ hosts, port, address, interfaces }) {
  const db = new DatabaseSync(join(__dirname, '班级成绩.sqlite'))
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS classes(id TEXT PRIMARY KEY,name TEXT NOT NULL,code TEXT UNIQUE,open INTEGER DEFAULT 1);
    CREATE TABLE IF NOT EXISTS members(seat TEXT PRIMARY KEY,class TEXT REFERENCES classes, no TEXT NOT NULL,name TEXT NOT NULL,
      ticket TEXT, transfer TEXT, UNIQUE(class,no));
    CREATE TABLE IF NOT EXISTS runs(id INTEGER PRIMARY KEY, seat TEXT REFERENCES members,attempt TEXT,stage INTEGER,steps INTEGER,
      received INTEGER,hash TEXT,fingerprint TEXT,archive BLOB NOT NULL, UNIQUE(seat,attempt));
    CREATE INDEX IF NOT EXISTS byStage ON runs(seat,stage,steps);`)
  const sql = (query) => db.prepare(query)
  const getClass = sql('SELECT * FROM classes WHERE id=?')
  const bySeat = sql('SELECT * FROM members WHERE seat=?')
  const history = sql('SELECT id,stage,steps,received,hash FROM runs WHERE seat=? ORDER BY id DESC')
  const clients = new Map()
  const expireTransfers = new Map()
  sql('UPDATE members SET transfer=NULL WHERE transfer IS NOT NULL').run()
  const pending = new Set()
  function roster(id) {
    const rows = sql('SELECT seat,name,no FROM members WHERE class=? ORDER BY rowid').all(id)
    const table = new Map()
    for (const r of rows) {
      const ws = clients.get(r.seat)
      table.set(r.seat, r)
      Object.assign(r, { online: !!ws, activity: ws?.activity, times: Array(6).fill(null), last: 0 })
    }
    for (const x of sql(
      'SELECT seat,stage,min(steps) AS steps,max(received) AS last FROM runs JOIN members USING(seat) WHERE class=? GROUP BY seat,stage',
    ).all(id)) {
      const r = table.get(x.seat)
      r.times[x.stage] = x.steps
      r.last = Math.max(r.last, x.last)
    }
    return rows
  }
  function changed(id) {
    if (pending.has(id)) return
    pending.add(id)
    setTimeout(() => {
      pending.delete(id)
      const rows = roster(id).map(({ seat, name, no, times }) => ({
        seat,
        name: name.replaceAll(no, mask(no)),
        no: mask(no),
        times,
      }))
      const data = JSON.stringify({ kind: 'board', rows })
      for (const ws of clients.values())
        if (ws.member.class === id && ws.readyState === 1 && ws.bufferedAmount < 1000000) ws.send(data)
    }, 250)
  }
  function manage(op, value) {
    if (op === 'create') {
      const name = String(value.name ?? '').trim()
      if (!/^[^<>\x00-\x1f]{1,42}$/.test(name)) throw Error('请填写 1 至 42 字的班级名称')
      let code = pin()
      while (sql('SELECT id FROM classes WHERE code=?').get(code)) code = pin()
      const id = randomUUID()
      sql('INSERT INTO classes(id,name,code) VALUES(?,?,?)').run(id, name, code)
      return { id }
    }
    const c = getClass.get(value.id)
    if (!c) throw Error('请先选择班级')
    if (op === 'toggle') {
      sql('UPDATE classes SET open=? WHERE id=?').run(1 - c.open, c.id)
      if (c.open)
        for (const ws of clients.values())
          if (ws.member.class === c.id) refuse(ws, '教师已暂停收取，恢复后自动补交', true)
      return { id: c.id }
    }
    if (op === 'transfer') {
      const m = bySeat.get(value.seat)
      if (m?.class !== c.id) throw Error('请选择本班学生')
      const token = pin()
      sql('UPDATE members SET transfer=? WHERE seat=?').run(digest(token), m.seat)
      expireTransfers.set(m.seat, Date.now() + 600000)
      return { token }
    }
    throw Error('无此操作')
  }
  async function api(req, res) {
    res.setHeader('Content-Type', 'application/json;charset=utf-8')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const json = (value) => res.end(JSON.stringify(value))
    try {
      const url = new URL(req.url, address),
        op = url.pathname.slice('/api/'.length)
      if (req.method === 'POST') {
        if (req.headers.origin !== address || req.headers['content-type'] !== 'application/json') {
          res.writeHead(403)
          return res.end()
        }
        let body = ''
        req.setEncoding('utf8')
        for await (const part of req) {
          body += part
          if (body.length > 4096) throw Error('请求过长')
        }
        return json(manage(op, JSON.parse(body)))
      }
      if (req.method !== 'GET') throw Error('请求方法不正确')
      const q = (key) => url.searchParams.get(key) || ''
      const classes = sql('SELECT * FROM classes ORDER BY rowid DESC').all()
      const c = getClass.get(q('id')) || (!q('id') && classes[0])
      if (op === 'status')
        return json({ classes, hosts, port, interfaces, id: c?.id, rows: c ? roster(c.id) : [] })
      if (!c) throw Error('请选择班级')
      if (op === 'export') {
        const rows = roster(c.id)
        const bytes = workbook(
          c,
          rows,
          rows
            .flatMap((r) => history.all(r.seat).map((x) => ({ ...x, member: r })))
            .sort((a, b) => b.id - a.id),
        )
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        res.setHeader(
          'Content-Disposition',
          'attachment;filename=CARLAB-' +
            c.code +
            ".xlsx;filename*=UTF-8''" +
            encodeURIComponent('CARLAB-' + c.name.replace(/[\\/:*?"<>|]/g, '_') + '-' + c.code + '.xlsx'),
        )
        return res.end(bytes)
      }
      const m = bySeat.get(q('seat'))
      if (m?.class !== c.id) throw Error('未找到该学生')
      if (op === 'history') return json(history.all(m.seat))
      if (op === 'report') {
        const rec = sql('SELECT archive FROM runs WHERE seat=? AND id=?').get(m.seat, q('run'))
        if (!rec) throw Error('未找到提交记录')
        res.setHeader('Content-Encoding', 'gzip')
        return res.end(rec.archive)
      }
      throw Error('未找到接口')
    } catch (e) {
      res.statusCode = 400
      json({ error: e.message })
    }
  }

  const socket = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    maxPayload: 24 * 1024 * 1024,
  })
  function enroll(ws, msg) {
    const c = sql('SELECT * FROM classes WHERE code=?').get(msg.code)
    if (!c || (msg.id && msg.id !== c.id)) return refuse(ws, '班级码或教师地址不匹配，请重新核对')
    if (!c.open) return refuse(ws, '教师已暂停收取，恢复后自动补交', true)
    const { name, no } = identity(msg.name, msg.no)
    let member = sql('SELECT * FROM members WHERE class=? AND no=?').get(c.id, no)
    let ticket = msg.ticket
    if (!member) {
      if (msg.id) return refuse(ws, '班级绑定已变化，请联系教师')
      ticket = randomUUID()
      member = { seat: randomUUID(), class: c.id, name, no }
      sql('INSERT INTO members (seat,class,no,name,ticket) VALUES(?,?,?,?,?)').run(
        member.seat,
        c.id,
        no,
        name,
        digest(ticket),
      )
    } else {
      if (member.name !== name) return refuse(ws, '此学号的姓名不匹配，请核对个人档案')
      if (!ticket || digest(ticket) !== member.ticket) {
        if (
          !msg.transfer ||
          !(expireTransfers.get(member.seat) > Date.now()) ||
          digest(msg.transfer) !== member.transfer
        )
          return refuse(ws, '学号已绑定，请向教师获取换机码')
        expireTransfers.delete(member.seat)
        ticket = randomUUID()
        sql('UPDATE members SET transfer=NULL,ticket=? WHERE seat=?').run(digest(ticket), member.seat)
      }
      const old = clients.get(member.seat)
      if (old) refuse(old, '此档案已在另一台设备连接')
    }
    ws.member = member
    clients.set(member.seat, ws)
    send(ws, { kind: 'joined', seat: member.seat, id: c.id, name: c.name, ticket })
    changed(c.id)
  }
  // Limit simultaneous inflation. Only verified compressed records go to disk.
  let busy = 0,
    queuedBytes = 0
  const waiting = []
  // Bound memory and avoid making a room full of clients repeatedly upload the same archive.
  function schedule(ws, buf) {
    if (ws.busy || ws.queued || queuedBytes + buf.length > 64 * 1024 * 1024) {
      send(ws, { kind: 'wait' })
      return
    }
    ws.queued = true
    queuedBytes += buf.length
    waiting.push({ ws, buf })
    drain()
  }
  function drain() {
    while (busy < 3 && waiting.length) {
      const { ws, buf } = waiting.shift()
      queuedBytes -= buf.length
      ws.queued = false
      if (ws.readyState === 1 && clients.get(ws.member.seat) === ws) void accept(ws, buf)
    }
  }
  async function accept(ws, buf) {
    const m = ws.member
    busy++
    ws.busy = true
    try {
      let best, fingerprint
      try {
        const raw = await unzip(buf, { maxOutputLength: 96 * 1024 * 1024 })
        const group = JSON.parse(raw.toString())
        best = grade(group, m)
        // Local player IDs can change when restoring on a different computer.
        fingerprint = digest(JSON.stringify(group.map(({ playerId, verified, ...r }) => r)))
      } catch {
        return send(ws, {
          kind: 'invalid',
          message: '复核失败，请检查身份、程序、正式工况与轨迹，或重新挑战',
        })
      }
      if (clients.get(m.seat) !== ws || ws.readyState !== 1 || !getClass.get(m.class).open) return
      const r = best.runs[0]
      const old = sql('SELECT id,received,fingerprint FROM runs WHERE seat=? AND attempt=?').get(
        m.seat,
        r.attempt,
      )
      if (old && old.fingerprint !== fingerprint)
        return send(ws, { kind: 'invalid', message: '同一次挑战的内容不一致，教师保留原记录' })
      const received = old?.received ?? Date.now()
      const id =
        old?.id ??
        sql(
          'INSERT INTO runs(seat,attempt,stage,steps,received,hash,fingerprint,archive) VALUES(?,?,?,?,?,?,?,?)',
        ).run(m.seat, r.attempt, r.stage, best.steps, received, r.sourceHash, fingerprint, buf)
          .lastInsertRowid
      send(ws, { kind: 'receipt', attempt: r.attempt, stage: r.stage, steps: best.steps, id, received })
      if (!old) changed(m.class)
    } catch (e) {
      console.error('收件写入失败', e.message)
      refuse(ws, '主机写入失败，请老师检查存储空间', true)
    } finally {
      busy--
      ws.busy = false
      drain()
    }
  }
  function connect(ws) {
    ws.on('error', () => ws.terminate())
    const deadline = setTimeout(() => {
      if (!ws.member) ws.terminate()
    }, 10000)
    ws.alive = true
    ws.on('pong', () => {
      ws.alive = true
    })
    ws.on('close', () => {
      clearTimeout(deadline)
      if (ws.member && clients.get(ws.member.seat) === ws) clients.delete(ws.member.seat)
    })
    ws.on('message', (buf, binary) => {
      try {
        if (binary && ws.member && clients.get(ws.member.seat) === ws) {
          schedule(ws, buf)
          return
        }
        if (binary || buf.length > 2048) throw Error()
        const msg = JSON.parse(buf.toString())
        if (!ws.member && msg.kind === 'join' && /^\d{6}$/.test(msg.code)) {
          enroll(ws, msg)
          return
        }
        if (ws.member && msg.kind === 'status') {
          const { stage, mode, passed } = msg
          if (
            Number.isInteger(stage) &&
            stage >= -1 &&
            stage <= 9 &&
            Number.isInteger(passed) &&
            passed >= 0 &&
            passed <= 6 &&
            ['free', 'editor', 'run', 'done', 'pause'].includes(mode)
          )
            ws.activity = { stage, mode, passed }
          send(ws, { kind: 'alive' })
          return
        }
        throw Error()
      } catch {
        refuse(ws, '请核对班级、姓名和学号')
      }
    })
  }
  setInterval(() => {
    for (const ws of clients.values()) {
      if (!ws.alive) ws.terminate()
      else {
        ws.alive = false
        ws.ping()
      }
    }
  }, 15000).unref()
  return { api, upgrade: (req, sock, head) => socket.handleUpgrade(req, sock, head, connect) }
}
