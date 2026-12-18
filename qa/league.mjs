// Two independent local classes. Requires two real three-lap reports (or QA controls) with different times.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { replay, pack } from '../src/recording.ts'
import { season } from '../src/challenge.ts'

const runs = process.argv
  .slice(2)
  .map((name) => {
    const r = JSON.parse(readFileSync(name, 'utf8'))
    const record = pack(r.ticks || r.seq.map((cmd) => ({ cmd })))
    const score = replay(record)
    assert.deepEqual(score, r.challenge || r.score)
    assert.throws(() => replay(record.slice(0, 100)))
    return { record, score }
  })
  .sort((a, b) => b.score.final - a.score.final)
assert(runs.length === 2 && runs[0].score.final !== runs[1].score.final, '需要两次不同的有效完赛')
const folder = mkdtempSync(join(tmpdir(), 'carlab-qa-'))
const env = { ...process.env, LEAGUE_DATA: folder, LEAGUE_HOST: '127.0.0.1', LEAGUE_PORT: 0 }
const cli = (...args) =>
  execFileSync(
    process.execPath,
    ['--disable-warning=ExperimentalWarning', 'league/bin/league.cjs', ...args],
    { env, encoding: 'utf8', stdio: 'pipe' },
  ).trim()
const code = (...args) => cli(...args).split('\t')[2]
let server, url
async function boot() {
  server = spawn(process.execPath, ['league/bin/league.cjs'], { env, windowsHide: true })
  const out = await once(server.stdout, 'data')
  url = out[0].toString().trim().split(' ').at(-1)
}
const read = async () => await (await fetch(url + '/board')).json()
const send = async (key, run, id = randomUUID(), extra = {}, expected = 200) => {
  const r = await fetch(url + '/finish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({ race: id, season, record: run.record, ...extra }),
  })
  const result = await r.json()
  assert.equal(r.status, expected, JSON.stringify(result))
  if (expected === 200) assert.equal(result.final, run.score.final)
  return result
}
async function stop() {
  if (server?.exitCode === null && server.signalCode === null) {
    server.kill()
    await once(server, 'exit')
  }
}
try {
  const a = code('issue', '测试一班', '蓝', 1),
    b = code('issue', '测试二班', '橙', 1),
    teacher = code('teacher', '测试席')
  await boot()
  assert.equal((await read()).teacher, null)
  const root = url
  url += '/carlab-league'
  assert.equal((await fetch(url, { redirect: 'manual' })).status, 308)
  const page = await (await fetch(url + '/')).text()
  assert(page.includes('./board.css') && page.includes('./screen.js'))
  for (const file of ['screen.js', 'board.css']) assert.equal((await fetch(url + '/' + file)).status, 200)
  const origin = 'http://127.0.0.1:5188'
  const cors = await fetch(url + '/finish', { method: 'OPTIONS', headers: { Origin: origin } })
  assert.equal(cors.status, 204)
  assert.equal(cors.headers.get('access-control-allow-origin'), origin)
  const me = await fetch(url + '/me', {
    method: 'POST',
    headers: { Origin: origin, Authorization: 'Bearer ' + a },
  })
  assert.equal((await me.json()).team, '测试一班')
  assert.deepEqual(await read(), await (await fetch(root + '/board')).json())
  await send('invalid', runs[0], randomUUID(), {}, 401)
  await send(a, runs[0], randomUUID(), { season: 'old' }, 400)
  await send(a, runs[0], randomUUID(), { code: 'invalid' }, 400)
  await send(a, { record: 'AAAA' }, randomUUID(), {}, 422)
  await send(a, { record: 'a'.repeat(421000) }, randomUUID(), {}, 413)
  const first = await send(a, runs[0])
  assert.throws(() => cli('select', first.race))
  assert.equal((await send(a, runs[0], first.race)).repeated, true)
  await send(b, runs[0], first.race, {}, 409)
  const base = await send(teacher, runs[0])
  const initial = await fetch(url + '/board')
  const tag = initial.headers.get('etag')
  assert(tag)
  assert.equal((await initial.json()).teacher, null)
  const conditional = () => fetch(url + '/board', { headers: { 'If-None-Match': tag } })
  const hit = await conditional()
  assert.equal(hit.status, 304)
  assert.equal((await hit.text()).length, 0)
  cli('select', base.race)
  const fresh = await conditional()
  assert.equal(fresh.status, 200)
  assert.deepEqual((await fresh.json()).teacher, runs[0].score)
  assert.throws(() => cli('select', base.race))
  await send(b, runs[1])
  const mid = await read()
  assert.deepEqual(mid.teacher, runs[0].score)
  assert.equal(mid.rows.length, 2)
  assert.equal(mid.repeat, 0)
  assert.equal(mid.beaten, 1)
  assert.equal(mid.first.team, '测试二班')
  await send(a, runs[1])
  const final = await read()
  assert.deepEqual(final.teams, ['测试一班', '测试二班'])
  assert.equal(final.repeat, 1)
  assert.equal(final.beaten, 2)
  assert.equal(final.first.team, '测试二班')
  assert.equal(final.rows[0].final, final.rows[1].final)
  for (const key of [a, b, teacher, first.race]) assert(!JSON.stringify(final).includes(key))
  await stop()
  await boot()
  assert.deepEqual(await read(), final)
  console.log('联调通过', JSON.stringify({ final, local: runs.map((x) => x.score.final) }))
} finally {
  await stop()
  rmSync(folder, { recursive: true, force: true })
}
