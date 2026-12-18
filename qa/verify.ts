import {
  ChallengeSim,
  innerLength,
  inside,
  challengeRoad,
  challenge,
  speedLine,
  releaseLine,
  penaltySteps,
} from '../src/challenge'
import { pack, replay } from '../src/recording'
import assert from 'node:assert/strict'
import { PortSim, gates, route, portRoad, lapLength, spot, barriers } from '../src/circuit'
import { legs, mask, stamp, results, sum, verifyRun, summary } from '../src/race'
import { validReport, type Report } from '../src/report'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Simulation, idle, dt } from '../src/sim'
import { measure, action, type Output } from '../src/python'
import { devices, instructions, criteria } from '../src/programs'

assert.equal(devices.length, 11)
assert.equal(instructions.length, devices.length)
assert.equal(criteria.length, devices.length)
for (const [stage, allowed] of devices.entries()) {
  const sim = stage === challenge ? new ChallengeSim() : stage === 9 ? new PortSim() : new Simulation(stage)
  const initial = { ...sim.p }
  for (let i = 0; i < 1 / dt; ++i) sim.step(idle())
  assert.equal(sim.p.x, initial.x)
  assert.equal(sim.p.z, initial.z)
  assert.equal(sim.success, false)
  assert.ok(Math.abs(sim.time - 1) < 1e-8)
  const sample = measure(sim, allowed, ['KeyW'], true, 20, [])
  const fields = ['frame', 'time', 'speed', 'steering', 'focused', 'cameras']
  for (const k of ['keys', 'ultra', 'radar', 'dynamics', 'odom']) if (allowed.includes(k)) fields.push(k)
  assert.deepEqual(Object.keys(sample).sort(), fields.sort())
}
const keyboard = new Simulation(0)
assert.deepEqual(measure(keyboard, devices[0], ['KeyW'], false, 0, []).keys, [])
assert.deepEqual(measure(keyboard, devices[0], ['KeyW'], true, 0, []).keys, ['KeyW'])
assert.notDeepEqual(new Simulation(1, 1).p, new Simulation(1, 2).p)

const command = (drive: Output['drive']) => action({ drive } as Output)
assert.deepEqual(command(null), idle())
assert.throws(() => command([NaN, 0, false, false, []]), /指令超出范围/)
assert.throws(() => command([0, Math.PI, false, false, []]), /指令超出范围/)
assert.deepEqual(command([0, 0, true, false, []]), { ...idle(), brake: true })
console.log('11 项任务的静止状态、输入权限、键盘焦点、起点与指令范围检查通过。')

assert.deepEqual(legs, [[0], [1, 2], [0, 1], [0], [0], [0]])
assert.equal(mask('0123456789'), '•••• 6789')
assert.equal(mask('001'), '••••')
assert.equal(sum(results([])), undefined)
assert.equal(stamp(7199), '00:59.992')
assert.equal(stamp(7200), '01:00.000')
assert(!devices[9].includes('keys'))
assert.equal(gates.length, 4)
assert.equal(gates[3], lapLength)
assert(route[0].distanceTo(route.at(-1)!) < 1e-6)
for (let m = 0; m < lapLength; m++) {
  const a = spot(m).p,
    b = spot(m + 1).p
  assert(Math.abs(a.y - b.y) < 0.2)
  assert(a.distanceTo(b) < 1.2)
  assert(portRoad(a.x, a.z).gap > 5.5)
}
assert.notDeepEqual(barriers(1), barriers(2))
const reverse = new PortSim()
for (let j = 0; j < 480; j++) reverse.step({ ...idle(), v: -4 })
assert(reverse.status && !reverse.success)
console.log('赛道闭环、高差、反向、资格工况、时间格式和隐私检查通过。')
assert(!devices[challenge].includes('keys'))
assert(innerLength > 128 && innerLength < 134)
assert.equal(releaseLine - speedLine, 38)
assert.equal(penaltySteps, 600)
for (let i = 0; i < innerLength; i += 0.5) {
  const p = inside(i).p,
    q = challengeRoad(p.x, p.z)
  assert(q.gap > 3.8 && Math.abs(q.y - p.y) < 0.14)
  assert(Math.abs(inside(i + 0.5).p.y - p.y) < 0.08)
}
assert(challengeRoad(144, -55).gap < 0)
const portStart = new PortSim()
assert.deepEqual(portStart.obstacles(), portStart.blocks)
const challengeStart = new ChallengeSim()
assert.equal(
  challengeStart.obstacles().length,
  challengeStart.blocks.length + new Simulation(0).obstacles().length,
)
const onlyKeys = new Simulation(0)
onlyKeys.obstacles = () => {
  throw Error('键盘任务不应采集雷达和超声')
}
assert.deepEqual(measure(onlyKeys, devices[0], ['w'], true, 0, []).keys, ['w'])
const speed = new ChallengeSim()
while (speed.s < 119) speed.step({ ...idle(), v: 20 })
assert.equal(speed.penalties.length, 0)
while (speed.s < 160) speed.step({ ...idle(), v: 20 })
assert.equal(speed.penalties.length, 1)
assert.equal(speed.final - speed.steps, 600)
assert.equal(speed.penalties[0].reason, '超速')
const off = new ChallengeSim()
for (let i = 0; i < 360; i++) off.step({ ...idle(), v: 11, steer: 23 })
assert(off.exits > 0 && !off.status && !off.drifts.length)
const bad = new ChallengeSim()
for (let i = 0; i < 720; i++) bad.step({ ...idle(), v: -6 })
assert(!bad.splits.length && !bad.success)
const incomplete = pack([{ cmd: idle() }])
assert.throws(() => replay(incomplete))
assert.throws(() => replay(pack([{ cmd: { ...idle(), v: NaN } }])))
console.log('挑战老师 · 双线、限速区、脱困、禁止人工接管与非法记录拒绝通过。')
// Optional audit of actual, locally exported reports. No built-in driver or scores.
for (const path of process.argv.slice(2)) {
  const input = readFileSync(path)
  const data = JSON.parse((input[0] === 31 ? gunzipSync(input) : input).toString())
  const reports: Report[] = data.reports || [data]
  const ranked = reports
    .map(validReport)
    .filter((r) => r.success && !r.trial && r.version.startsWith('JL-3.0'))
  assert(ranked.length > 0)
  for (const r of ranked) {
    assert(verifyRun(r), r.stage + ' / ' + r.variant)
    assert.equal(verifyRun({ ...r, stats: { ...r.stats, time: r.stats.time + 0.1 } }), false)
  }
  const table = ranked.map((r) => summary(r, true))
  const best = results(table)
  for (const n of [1, 2]) {
    const group = best[n]
    if (!group) continue
    const [a, b] = group.runs
    assert(!results([a, { ...b, sourceHash: 'different' }])[n])
    assert(!results([a, { ...b, attempt: 'different' }])[n])
    assert(!results([a, a])[n])
  }
  const total = sum(best)
  console.log('已重算 ' + ranked.length + ' 次通过记录。' + (total ? '六项总用时 ' + stamp(total) : ''))
}
