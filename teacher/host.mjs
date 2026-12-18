// One room per process. Students run the interpreter and sensors locally.
// The host advances an independent physics judge from ordered, unmodified control packets.
import { WebSocketServer } from 'ws'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { randomInt, randomUUID } from 'node:crypto'
import { readFileSync, appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { createClasses } from './classes.mjs'
import { spawn } from 'node:child_process'
import { cupVersion as version, controlSteps, validControl, decodeFrame } from '../src/protocol.ts'
import { PortSim, route, lapLength } from '../src/circuit.ts'

const port = Number(process.env.CUP_PORT || 5194)
const bind = process.argv.includes('--lan') ? '0.0.0.0' : '127.0.0.1'
const address = 'http://127.0.0.1:' + port
// Keep all interfaces selectable, with classroom Ethernet / WLAN before virtual adapters.
const adapters =
  bind === '127.0.0.1'
    ? []
    : Object.entries(networkInterfaces())
        .flatMap(([name, list]) =>
          list
            .filter((x) => !x.internal && x.family === 'IPv4')
            .map((x) => ({
              ip: x.address,
              name,
              order: x.address.startsWith('169.254.')
                ? 2
                : Number(
                    /vmware|vmnet|vEthernet|virtual|wsl|docker|tun\d*\b|vpn|tailscale|虚拟/i.test(name),
                  ),
            })),
        )
        .sort((a, b) => a.order - b.order)
const hosts = bind === '127.0.0.1' ? ['127.0.0.1'] : adapters.map((a) => a.ip)
const interfaces = Object.fromEntries(adapters.map((a) => [a.ip, a.name]))
const runs = new Map(),
  spectators = new Set()
const code = () => String(randomInt(100000, 1000000))
let room = code(),
  start = 0,
  counter = 0
const deck = readFileSync(join(__dirname, 'tower.html'))
const school = createClasses({ hosts, port, address, interfaces })
const screens = new Map([
  ['/', 'school.html'],
  ['/school.js', 'school.js'],
  ['/school.css', 'school.css'],
  ['/observer', 'observer.html'],
  ['/observer.js', 'observer.js'],
])
const local = (req) => req.socket.remoteAddress === '127.0.0.1' && req.headers.host === '127.0.0.1:' + port
const send = (ws, msg) => {
  if (ws?.readyState === 1 && ws.bufferedAmount < 3000000)
    ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg))
}
const clock = () => Date.now()
const safe = (x) =>
  String(x ?? '')
    .replace(/[<>&\x00-\x1f]/g, '')
    .trim()
    .slice(0, 40)
const status = (r) =>
  r.done
    ? r.sim.success && !r.reason
      ? '完赛'
      : r.reason || r.sim.status
    : !r.ws
      ? '已断线'
      : start
        ? clock() < start
          ? '待发车'
          : '比赛中'
        : '已就绪'
function board() {
  const list = Array.from(runs.values()).sort((a, b) => {
    const rank = (r) => (r.done ? (r.sim.success && !r.reason ? 0 : 2) : 1)
    return (
      rank(a) - rank(b) ||
      (rank(a) === 0
        ? a.sim.steps - b.sim.steps
        : b.sim.lap - a.sim.lap || b.sim.progress - a.sim.progress) ||
      a.number - b.number
    )
  })
  let place = 0
  return list.map((r, i) => {
    const s = r.sim
    if (!i || !r.done || !s.success || r.reason || list[i - 1].sim.steps !== s.steps) place = i + 1
    return {
      number: r.number,
      name: r.name,
      no: r.no,
      rank: place,
      lap: s.lap,
      steps: s.steps,
      meters: Math.max(0, s.progress),
      pit: s.pit,
      laps: s.laps,
      sectors: s.sectors,
      events: s.events,
      pose: s.p,
      lead: s.lead,
      hash: r.hash,
      status: status(r),
      valid: r.done && s.success && !r.reason,
      live: !!r.ws && !r.done,
    }
  })
}
function csv() {
  const rows = [
    [
      '名次',
      '姓名',
      '学号',
      '状态',
      '总秒数',
      '一圈',
      '二圈',
      '三圈',
      '进站',
      '分段累计步数',
      '程序 SHA256',
    ],
    ...board().map((r) => [
      r.valid ? r.rank : '',
      r.name,
      r.no,
      r.status,
      (r.steps / 120).toFixed(3),
      ...[0, 1, 2].map((i) => (r.laps[i] ? ((r.laps[i] - (r.laps[i - 1] || 0)) / 120).toFixed(3) : '')),
      r.pit === 3 ? '已完成' : '未完成',
      r.sectors.join('/'),
      r.hash,
    ]),
  ]
  return (
    '\ufeff' +
    rows
      .map((line) =>
        line
          .map(
            (x) =>
              '"' +
              String(x)
                .replace(/^[=+@-]/, "'$&")
                .replaceAll('"', '""') +
              '"',
          )
          .join(','),
      )
      .join('\r\n')
  )
}
function finish(r, reason = '') {
  if (r.done) return
  r.done = true
  r.reason = reason
  const s = r.sim
  const receipt = {
    kind: 'receipt',
    ok: !reason && s.success,
    message: reason || s.status,
    steps: s.steps,
    room,
    number: r.number,
  }
  r.receipt = receipt
  try {
    appendFileSync(
      join(__dirname, '嘉陵杯记录.jsonl'),
      JSON.stringify({
        ...receipt,
        name: r.name,
        no: r.no,
        hash: r.hash,
        start,
        events: s.events,
        laps: s.laps,
        sectors: s.sectors,
        pit: s.pit,
      }) + '\n',
    )
  } catch {
    console.error('记录文件写入失败，请立即导出 CSV')
  }
  send(r.ws, receipt)
}
function reset() {
  for (const r of runs.values()) {
    if (!r.done) finish(r, '教师结束本场')
    r.ws?.close(1000, 'reset')
  }
  runs.clear()
  room = code()
  counter = 0
  start = 0
}
const server = createServer((req, res) => {
  if (!local(req)) {
    res.writeHead(403)
    res.end()
    return
  }
  res.setHeader('Cache-Control', 'no-store')
  if (req.url === '/favicon.ico') {
    res.writeHead(204)
    res.end()
    return
  }
  if (req.url.startsWith('/api/')) {
    if (req.headers['sec-fetch-site'] === 'cross-site') {
      res.writeHead(403)
      res.end()
      return
    }
    void school.api(req, res)
    return
  }
  if (req.url === '/table.csv') {
    res.setHeader('Content-Type', 'text/csv;charset=utf-8')
    res.setHeader('Content-Disposition', 'attachment;filename=CARLAB-' + room + '.csv')
    res.end(csv())
    return
  }
  if (screens.has(req.url)) {
    res.setHeader(
      'Content-Type',
      req.url.endsWith('.css')
        ? 'text/css;charset=utf-8'
        : req.url.endsWith('.js')
          ? 'text/javascript;charset=utf-8'
          : 'text/html;charset=utf-8',
    )
    res.end(readFileSync(join(__dirname, screens.get(req.url))))
    return
  }
  if (req.url !== '/race') {
    res.writeHead(404)
    res.end()
    return
  }
  res.setHeader('Content-Type', 'text/html;charset=utf-8')
  res.end(deck)
})
const wss = new WebSocketServer({ noServer: true, maxPayload: 65536, perMessageDeflate: false })
server.on('upgrade', (req, sock, head) => {
  const origin = req.headers.origin || ''
  if (req.url === '/class-link' && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin)) {
    school.upgrade(req, sock, head)
    return
  }
  const admin = req.url === '/tower' && local(req) && origin === address
  const client = req.url === '/cup' && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin)
  const viewer = req.url === '/watch' && local(req) && origin === address
  if (!admin && !client && !viewer) {
    sock.destroy()
    return
  }
  wss.handleUpgrade(req, sock, head, (ws) => {
    ws.on('error', () => ws.terminate())
    if (admin || viewer) {
      spectators.add(ws)
      send(ws, { kind: 'track', route: route.map((p) => [p.x, p.z]), length: lapLength, hosts, port })
      ws.on('message', (buf) => {
        if (!admin) return
        const cmd = buf.toString()
        if (cmd === 'start' && !start && [...runs.values()].some((r) => r.ws && !r.done)) {
          start = clock() + 5000
          for (const r of runs.values()) send(r.ws, { kind: 'start', start })
        }
        if (cmd === 'reset') reset()
      })
      ws.on('close', () => spectators.delete(ws))
      return
    }
    let r
    const deadline = setTimeout(() => {
      if (!r) ws.terminate()
    }, 10000)
    ws.once('close', () => clearTimeout(deadline))
    const reject = (msg) => {
      send(ws, { kind: 'rejected', message: msg })
      ws.close(1008, 'invalid')
    }
    ws.on('close', () => {
      if (r?.ws === ws) {
        r.ws = null
        r.offline = clock()
      }
    })
    ws.on('message', (buf, binary) => {
      try {
        const m = binary ? decodeFrame(buf) : JSON.parse(buf.toString())
        if (m.kind === 'ping') {
          send(ws, { kind: 'pong', t: m.t, server: clock() })
          return
        }
        if (!r && m.kind === 'join') {
          if (typeof m.no !== 'string' || typeof m.name !== 'string') return reject('请检查身份')
          if (m.room !== room || m.version !== version) return reject('房间号或游戏版本不匹配')
          if (
            !/^[a-zA-Z0-9_-]{1,40}$/.test(m.no) ||
            !safe(m.name) ||
            !/^[0-9a-f]{64}$/.test(m.hash) ||
            m.passed !== 6
          )
            return reject('请核对身份、六项资格及程序版本')
          const old = runs.get(m.no)
          if (old) {
            if (m.ticket !== old.ticket || m.hash !== old.hash) return reject('学号已经入场')
            old.ws?.close()
            r = old
            r.ws = ws
          } else {
            if (start || runs.size >= 100) return reject('已发车或房间已满')
            r = {
              ws,
              name: safe(m.name),
              no: m.no,
              number: ++counter,
              hash: m.hash,
              ticket: randomUUID(),
              sim: new PortSim(),
              n: 0,
              done: false,
            }
            runs.set(r.no, r)
          }
          clearTimeout(deadline)
          send(ws, { kind: 'ready', wire: 1, ticket: r.ticket, number: r.number, n: r.n, start })
          if (r.done) send(ws, r.receipt)
          return
        }
        if (!r || ws !== r.ws || r.done) return
        if (m.kind === 'leave') {
          if (start) finish(r, '主动退赛')
          else runs.delete(r.no)
          ws.close()
          return
        }
        if (
          m.kind !== 'frame' ||
          !start ||
          m.hash !== r.hash ||
          m.n !== r.n ||
          !Array.isArray(m.commands) ||
          m.commands.length > 2 ||
          !m.commands.length
        )
          throw Error()
        const s = r.sim
        if (clock() < start - 100 || s.time > (clock() - start) * 0.001 + 0.75) throw Error()
        for (const [v, steer, brake, hand, front, radar] of m.commands) {
          if (
            s.status ||
            !validControl(v, steer, 36.001) ||
            [brake, hand, front, radar].some((x) => typeof x !== 'boolean')
          )
            throw Error()
          s.usedCamera ||= front
          s.readRadar ||= radar
          const cmd = { v, steer, brake, hand }
          for (let i = 0; i < controlSteps && !s.status; i++) s.step(cmd)
        }
        if (
          m.steps !== s.steps ||
          !Number.isFinite(m.x) ||
          !Number.isFinite(m.z) ||
          Math.hypot(s.p.x - m.x, s.p.z - m.z) > 0.015
        )
          throw Error()
        r.n++
        send(ws, { kind: 'ack', n: r.n })
        if (s.status) finish(r)
      } catch {
        if (r && r.ws === ws) finish(r, '指令或物理校验异常')
        else reject('数据格式不符')
      }
    })
  })
})
let seq = 0
setInterval(() => {
  const now = clock()
  for (const r of runs.values())
    if (!r.done) {
      if (!r.ws && now - r.offline > 30000) {
        if (start) finish(r, '断线超过 30 秒')
        else runs.delete(r.no)
      }
      if (start && now - start > 1200000) finish(r, '比赛超时')
    }
  const ranking = ++seq % 5 === 0
  if (!spectators.size && (!ranking || !runs.size)) return
  const list = board()
  if (spectators.size) {
    const projection = list.map(({ no, hash, ...row }) => row)
    const message = JSON.stringify({ kind: 'board', room, start, now, list: projection })
    for (const ws of spectators) send(ws, message)
  }
  if (!ranking) return
  const top = list.slice(0, 10).map((r) => [r.number, r.name, r.lap, r.steps, r.pit])
  for (const r of list)
    if (r.live) send(runs.get(r.no).ws, { kind: 'rank', rank: r.rank, count: list.length, top })
}, 100)
server.on('error', (e) => {
  console.error(
    e.code === 'EADDRINUSE' ? '端口已占用，请先关闭之前启动的教师主机窗口，再重新启动。' : e.message,
  )
  process.exit(1)
})
server.listen(port, bind, () => {
  console.log('教师管理 ' + address + '   学生连接 ' + hosts.join(' / ') + '  嘉陵杯房间 ' + room)
  if (process.argv.includes('--open') && process.platform === 'win32') {
    const tab = spawn('explorer.exe', [address], { windowsHide: true, stdio: 'ignore', detached: true })
    tab.on('error', () => console.log('请手动打开 ' + address))
    tab.unref()
  }
})
