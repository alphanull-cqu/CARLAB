import { createServer } from 'node:http'
import { randomBytes, createHash } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Worker, isMainThread, parentPort } from 'node:worker_threads'
import { season } from '../src/challenge.ts'
import { replay } from '../src/recording.ts'

if (!isMainThread) {
  parentPort.on('message', (record) => {
    try {
      // A new simulator is constructed for every record, even on a warm worker.
      parentPort.postMessage(replay(record))
    } catch {
      parentPort.postMessage(null)
    }
  })
} else {
  const folder = resolve(process.env.LEAGUE_DATA || 'league-data')
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(folder, season + '.sqlite'))
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS players(
      id INTEGER PRIMARY KEY, token TEXT UNIQUE NOT NULL, teacher INTEGER NOT NULL,
      team TEXT NOT NULL, nick TEXT NOT NULL, best TEXT, total INTEGER DEFAULT 0, first INTEGER,
      UNIQUE(team,nick));
    CREATE TABLE IF NOT EXISTS receipts(
      race TEXT PRIMARY KEY, player INTEGER NOT NULL, final INTEGER NOT NULL, at INTEGER NOT NULL,
      candidate TEXT);
    CREATE TABLE IF NOT EXISTS baseline(id INTEGER PRIMARY KEY CHECK(id=1),score TEXT NOT NULL);
  `)
  const sql = (q) => db.prepare(q)
  const hash = (s) => createHash('sha256').update(s).digest('hex')
  const baseline = () => JSON.parse(sql('SELECT score FROM baseline').get()?.score || 'null')
  const transact = (fn) => {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  const [command = 'serve', team, prefix, num] = process.argv.slice(2)
  if (command === 'issue' || command === 'teacher') {
    const teacher = Number(command === 'teacher'),
      count = teacher ? 1 : Number(num)
    const valid = (s) => typeof s === 'string' && /^[\p{L}\p{N}_-]{1,16}$/u.test(s)
    if (
      !valid(team) ||
      (!teacher && !valid(prefix)) ||
      !Number.isInteger(count) ||
      count < 1 ||
      count > 500
    )
      throw Error('issue 班级 昵称前缀 数量   或   teacher 教师昵称')
    const rows = transact(() =>
      Array.from({ length: count }, (_, i) => {
        const code = randomBytes(24).toString('base64url')
        const group = teacher ? '教师组' : team,
          nick = teacher ? team : prefix + String(i + 1).padStart(3, '0')
        sql('INSERT INTO players(token,teacher,team,nick) VALUES (?,?,?,?)').run(
          hash(code),
          teacher,
          group,
          nick,
        )
        return [group, nick, code]
      }),
    )
    for (const row of rows) console.log(row.join('\t'))
  } else if (command === 'candidates') {
    for (const row of sql(
      'SELECT nick,race,final FROM players p JOIN receipts r ON p.id=r.player WHERE teacher=1 ORDER BY final',
    ).all())
      console.log(row.nick, row.race, (row.final / 120).toFixed(3) + 's')
  } else if (command === 'select') {
    transact(() => {
      if (baseline()) throw Error('本期已封榜基准，不能更换')
      const target = sql(
        'SELECT candidate,final FROM receipts JOIN players ON players.id=player WHERE teacher=1 AND race=?',
      ).get(team)
      if (!target?.candidate) throw Error('需要教师本人通过复算的场次号')
      sql('INSERT INTO baseline VALUES (1,?)').run(target.candidate)
      sql(
        'UPDATE players SET first=(SELECT MIN(at) FROM receipts WHERE player=players.id AND final<?) WHERE teacher=0',
      ).run(target.final)
      sql('UPDATE receipts SET candidate=NULL').run()
    })
    console.log(season, '教师基准已固定', team)
  } else if (command === 'serve') serve()
  else throw Error('可用命令 serve / issue / teacher / candidates / select')
  function board() {
    const teacher = baseline()
    const all = sql(
      'SELECT team,nick,best,total,first FROM players WHERE teacher=0 AND best IS NOT NULL ORDER BY first IS NULL,first,id',
    ).all()
    const rows = all.map((r) => {
      const s = JSON.parse(r.best)
      return {
        team: r.team,
        nick: r.nick,
        final: s.final,
        penalty: s.final - s.raw,
        drifts: s.drifts.length,
      }
    })
    const first = all[0]?.first ? rows[0] : null
    rows.sort((a, b) => a.final - b.final)
    return {
      season,
      teacher,
      first,
      rows,
      repeat: all.filter((p) => p.total >= 2).length,
      beaten: all.filter((p) => p.first != null).length,
      teams: sql('SELECT DISTINCT team FROM players WHERE teacher=0 ORDER BY team')
        .all()
        .map((x) => x.team),
    }
  }
  function accept(race, id, score) {
    return transact(() => {
      const p = sql('SELECT * FROM players WHERE id=?').get(id)
      const base = baseline(),
        at = Date.now()
      const info = JSON.stringify(score)
      sql('INSERT INTO receipts VALUES (?,?,?,?,?)').run(
        race,
        id,
        score.final,
        at,
        p.teacher && !base ? info : null,
      )
      const best = !p.best || JSON.parse(p.best).final > score.final
      const first = !p.teacher && base && score.final < base.final ? at : null
      sql('UPDATE players SET total=total+1,best=?,first=COALESCE(first,?) WHERE id=?').run(
        best ? info : p.best,
        first,
        id,
      )
      return { race, final: score.final, best }
    })
  }
  function serve() {
    // One job at a time per worker. Keep only recently used judges; the active set bounds concurrency.
    const idle = new Map()
    function judge(record) {
      return new Promise((resolve, reject) => {
        let w = idle.keys().next().value
        if (w) {
          clearTimeout(idle.get(w))
          idle.delete(w)
        } else {
          w = new Worker(__filename, { resourceLimits: { maxOldGenerationSizeMb: 96 } })
          w.on('error', () => w.terminate())
          w.once('exit', () => {
            clearTimeout(idle.get(w))
            idle.delete(w)
          })
        }
        const timer = setTimeout(() => w.terminate(), 15000)
        const failed = () => {
          clearTimeout(timer)
          reject(Error('复算中断或超时'))
        }
        w.once('exit', failed)
        w.once('message', (score) => {
          clearTimeout(timer)
          w.off('exit', failed)
          idle.set(
            w,
            setTimeout(() => {
              idle.delete(w)
              w.terminate()
            }, 30000),
          )
          resolve(score)
        })
        w.postMessage(record)
      })
    }
    // data_version covers other CLI connections, total_changes() covers this connection.
    const revision = sql('SELECT data_version, total_changes() AS writes FROM pragma_data_version')
    let cache
    function publicBoard(req, res) {
      const { data_version, writes } = revision.get()
      if (!cache || data_version !== cache.data_version || writes !== cache.writes) {
        const data = Buffer.from(JSON.stringify(board()))
        const etag = '"' + createHash('sha256').update(data).digest('hex') + '"'
        cache = { data_version, writes, data, etag }
      }
      res.setHeader('Cache-Control', 'private, no-cache')
      res.setHeader('ETag', cache.etag)
      if (req.headers['if-none-match'] === cache.etag) return res.writeHead(304).end()
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      return res.end(cache.data)
    }
    const active = new Set(),
      counters = new Map()
    const cap = Math.max(1, Math.min(8, parseInt(process.env.JUDGE_JOBS) || 2))
    const origins = (process.env.ALLOW_ORIGINS || '').split(',').filter(Boolean)
    const rate = (key, max) => {
      const now = Date.now()
      let state = counters.get(key)
      if (!state || state.until <= now) counters.set(key, (state = { n: 0, until: now + 60000 }))
      return ++state.n > max
    }
    setInterval(() => {
      for (const [key, v] of counters) if (v.until <= Date.now()) counters.delete(key)
    }, 60000).unref()
    const files = new Map([
      ['/', ['index.html', 'text/html']],
      ['/screen.js', ['screen.js', 'text/javascript']],
      ['/board.css', ['board.css', 'text/css']],
    ])
    const server = createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
      const send = (status, body) => {
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify(typeof body === 'string' ? { error: body } : body))
      }
      try {
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader(
          'Content-Security-Policy',
          "default-src 'self'; frame-ancestors 'none'; base-uri 'none'",
        )
        // Accept both a path-preserving proxy and a proxy that strips the mount point.
        const mount = '/carlab-league'
        if (req.url === mount) return res.writeHead(308, { Location: mount + '/' }).end()
        if (req.url.startsWith(mount + '/')) req.url = req.url.slice(mount.length)
        const origin = req.headers.origin
        if (origin) {
          if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin) && !origins.includes(origin))
            return send(403, '未允许的来源')
          res.setHeader('Access-Control-Allow-Origin', origin)
          res.setHeader('Vary', 'Origin')
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        }
        if (req.method === 'GET' && req.url === '/favicon.ico') return res.writeHead(204).end()
        if (req.method === 'OPTIONS') return send(204, {})
        if (req.method === 'GET' && files.has(req.url)) {
          const [name, type] = files.get(req.url)
          res.setHeader('Content-Type', type + '; charset=utf-8')
          return res.end(readFileSync(join(__dirname, name)))
        }
        if (rate('ip:' + req.socket.remoteAddress, 3000)) return send(429, '访问过于频繁')
        if (req.method === 'GET' && req.url === '/board') return publicBoard(req, res)
        if (req.method !== 'POST' || !['/me', '/finish'].includes(req.url)) return send(404, '无此接口')
        const max = 420000
        if (Number(req.headers['content-length']) > max) return send(413, '提交过大')
        const code = /^Bearer ([\w-]{32})$/.exec(req.headers.authorization || '')?.[1]
        const user = code && sql('SELECT * FROM players WHERE token=?').get(hash(code))
        if (!user) return send(401, '请检查个人参赛码')
        if (rate('id:' + user.id, 36)) return send(429, '请一分钟后再试')
        if (req.url === '/me')
          return send(200, { season, team: user.team, nick: user.nick, teacher: !!user.teacher })
        if (!req.headers['content-type']?.startsWith('application/json')) return send(415, '需要 JSON')
        let size = 0,
          parts = []
        for await (const chunk of req) {
          if ((size += chunk.length) > max) return send(413, '提交过大')
          parts.push(chunk)
        }
        let body
        try {
          body = JSON.parse(Buffer.concat(parts))
        } catch {
          return send(400, '格式错误')
        }
        if (
          !body ||
          Object.keys(body).sort().join() !== 'race,record,season' ||
          body.season !== season ||
          typeof body.record !== 'string' ||
          typeof body.race !== 'string' ||
          !/^([\da-f]{8})-([\da-f]{4}-){3}[\da-f]{12}$/i.test(body.race)
        )
          return send(400, '榜期或格式不符')
        const { race, record } = body
        const prev = sql('SELECT player,final FROM receipts WHERE race=?').get(race)
        if (prev)
          return prev.player === user.id
            ? send(200, { race, final: prev.final, repeated: true })
            : send(409, '场次冲突')
        if (active.size >= cap || active.has(race)) return send(503, '裁判忙，请稍后补交')
        active.add(race)
        try {
          const score = await judge(record)
          if (!score) return send(422, '记录不完整或未通过复算')
          return send(200, accept(race, user.id, score))
        } finally {
          active.delete(race)
        }
      } catch {
        if (!res.headersSent) send(500, '服务暂时不可用')
      }
    })
    const host = process.env.LEAGUE_HOST || '127.0.0.1',
      port = Number(process.env.LEAGUE_PORT || 5210)
    server.listen(port, host, () =>
      console.log('CARLAB', season, 'http://' + host + ':' + server.address().port),
    )
  }
}
