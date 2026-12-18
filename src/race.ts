import { controlSteps, validControl } from './protocol'
import { ChallengeSim, challenge as mode, season } from './challenge'
import type { Report, Tick } from './report'
import { Simulation } from './sim'
import { PortSim } from './circuit'
import { starts, gate, works, span } from './track'
import { devices } from './programs'

export const edition = 'JL-3.0 / 120 Hz'
export const rules = 'MT-01.1'
export const legs = [[0], [1, 2], [0, 1], [0], [0], [0]]
export const labels = [
  ['前进越线', '倒车返回', '交接停稳'],
  ['上坡', '连续 S 弯', '出弯过门'],
  ['第一处围挡', '第二处围挡', '回中'],
  ['搜位', '换向倒车', '车位停稳'],
  ['入弯', '上桥', '跟车过门'],
  ['接近目标', '主动制动', '停车'],
]
export const stamp = (steps: number) => {
  const ms = Math.round((steps * 1000) / 120)
  return (
    String(Math.floor(ms / 60000)).padStart(2, '0') +
    ':' +
    String(Math.floor(ms / 1000) % 60).padStart(2, '0') +
    '.' +
    String(ms % 1000).padStart(3, '0')
  )
}
export const difference = (steps: number) =>
  (steps > 0 ? '+' : steps < 0 ? '−' : '±') + (Math.abs(steps) / 120).toFixed(3) + ' s'
export function sector(s: Simulation) {
  const i = s.stage
  if (i === 0) return s.phase
  if (i === 1)
    return +(s.s >= starts[1] + (gate - starts[1]) * 0.33) + +(s.s >= starts[1] + (gate - starts[1]) * 0.72)
  if (i === 2) return +(s.s > works + 34) + +(s.s > works + 68)
  if (i === 3) return s.hold > 0 ? 2 : s.reversing ? 1 : 0
  if (i === 4) return +(s.s >= starts[4] + (span - starts[4]) * 0.48) + +(s.s >= span - 25)
  if (i === 5) return s.phase ? 2 : s.closed ? 1 : 0
  return 0
}
// The replay judge receives recorded commands and device reads. It never generates steering.
export function observe(s: Simulation, input: Tick['input'], reads: string[], cmd: Tick['cmd']) {
  const keyed = input.keys?.some((k) => reads.includes('key:' + k)) ?? false
  s.released = !input.keys?.length
  s.keyedMotion[0] ||= keyed && cmd.v > 0 && s.phase === 0
  s.keyedMotion[1] ||= keyed && cmd.v < 0 && s.phase === 1
  s.keyedMotion[2] ||= keyed && cmd.steer > 0 && s.phase === 2
  if (reads.includes('front') && input.cameras.includes('front')) {
    s.cameraFrames++
    s.usedCamera = true
  }
  s.readRadar ||= reads.includes('radar')
  s.readUltra ||= s.stage === 3 ? reads.includes('ultra:right') : reads.some((x) => x.startsWith('ultra:'))
}
export function split(s: Simulation, points: number[]) {
  const passed = sector(s)
  while (points.length < passed) points.push(s.steps)
  if (s.success && s.stage < 6) points.push(s.steps)
}
export function eligible(r: Report) {
  return (
    r.version === edition &&
    r.rules === rules &&
    r.idCar === 0 &&
    r.success === true &&
    r.trial === false &&
    !!r.attempt &&
    !!r.uid &&
    legs[r.stage]?.includes(r.variant) &&
    r.steps! > 0 &&
    r.ticks.length === Math.ceil(r.steps! / 6) &&
    r.splits?.length === 3 &&
    r.splits[2] === r.steps &&
    Math.abs(r.stats.time - r.steps! / 120) < 1e-6
  )
}
export function verifyRun(r: Report) {
  const duel = r.stage === mode
  const port = r.stage === 9
  if (port) {
    if (
      r.version !== edition ||
      r.rules !== 'PORT-01.1' ||
      r.idCar !== 0 ||
      !r.success ||
      r.trial ||
      !r.cup ||
      !r.attempt ||
      r.steps !== r.cup.laps[2] ||
      r.cup.pit !== 3 ||
      Math.abs(r.stats.time - r.steps / 120) > 1e-6
    )
      return false
  } else if (duel) {
    if (r.rules !== season || r.idCar !== 0 || r.trial || !r.success || !r.attempt || !r.challenge)
      return false
  } else if (!eligible(r)) return false
  const sim = duel ? new ChallengeSim() : port ? new PortSim() : new Simulation(r.stage, r.variant, 0)
  const points: number[] = []
  for (const t of r.ticks) {
    if (
      sim.status ||
      Math.abs(t.input.time - sim.time) > 1e-5 ||
      !Array.isArray(t.input.cameras) ||
      t.input.cameras.some((x) => !devices[r.stage].includes(x)) ||
      !t.reads.every(
        (x) =>
          typeof x === 'string' &&
          devices[r.stage].includes(x.startsWith('key:') ? 'keys' : x.split(':')[0]),
      ) ||
      !validControl(t.cmd.v, t.cmd.steer, 36.00001) ||
      typeof t.cmd.hand !== 'boolean' ||
      typeof t.cmd.brake !== 'boolean' ||
      (!t.sent && (t.cmd.v || t.cmd.steer || t.cmd.brake || t.cmd.hand))
    )
      return false
    observe(sim, t.input, t.reads, t.cmd)
    for (let n = 0; n < controlSteps && !sim.status; n++) {
      sim.step(t.cmd)
      if (!port) split(sim, points)
    }
    if (
      Math.abs(sim.time - t.t) > 1e-6 ||
      Math.hypot(sim.p.x - t.vehicle.x, sim.p.z - t.vehicle.z) > 1e-4 ||
      !Number.isFinite(t.vehicle.yaw) ||
      Math.abs(sim.p.yaw - t.vehicle.yaw) > 1e-5
    )
      return false
  }
  if (!sim.success || sim.steps !== r.steps) return false
  const stats = sim.stats()
  for (const key of Object.keys(stats) as Array<keyof typeof stats>) {
    if (
      key !== 'controlP95ms' &&
      (!Number.isFinite(r.stats[key]) || Math.abs(stats[key] - r.stats[key]) > 1e-5)
    )
      return false
  }
  if (sim instanceof ChallengeSim) return JSON.stringify(sim.score()) === JSON.stringify(r.challenge)
  if (sim instanceof PortSim)
    return (
      JSON.stringify(sim.sectors) === JSON.stringify(r.cup!.sectors) &&
      JSON.stringify(sim.laps) === JSON.stringify(r.cup!.laps)
    )
  return JSON.stringify(points) === JSON.stringify(r.splits)
}
export type Entry = Pick<
  Report,
  | 'verified'
  | 'id'
  | 'uid'
  | 'student'
  | 'studentNo'
  | 'course'
  | 'stage'
  | 'variant'
  | 'trial'
  | 'hash'
  | 'success'
  | 'steps'
  | 'splits'
  | 'attempt'
  | 'rules'
  | 'stats'
  | 'message'
  | 'version'
> & { challenge?: Report['challenge']; sourceHash?: string; valid: boolean }
export function summary(r: Report, valid: boolean): Entry {
  const {
    id,
    uid,
    student,
    studentNo,
    course,
    stage,
    variant,
    trial,
    hash,
    success,
    steps,
    splits,
    attempt,
    rules,
    stats,
    message,
    version,
    sourceHash,
  } = r
  return {
    verified: r.verified,
    id,
    uid,
    student,
    studentNo,
    course,
    stage,
    variant,
    trial,
    hash,
    success,
    steps,
    splits,
    attempt,
    rules,
    stats,
    message,
    version,
    sourceHash,
    challenge: r.stage === mode && valid ? r.challenge : undefined,
    valid: valid && !!eligible(r),
  }
}
export type Best = { stage: number; steps: number; runs: Entry[] }
export function results(entries: Entry[]) {
  const groups = new Map<string, Entry[]>()
  for (const e of entries) {
    if (!e.valid || !e.studentNo || !e.attempt || !e.sourceHash || e.rules !== rules) continue
    const id = JSON.stringify([e.studentNo, e.stage, e.attempt, e.sourceHash])
    const group = groups.get(id) ?? []
    if (!group.some((r) => r.variant === e.variant)) group.push(e)
    groups.set(id, group)
  }
  const best: (Best | undefined)[] = Array(6).fill(undefined)
  for (const runs of groups.values()) {
    const stage = runs[0].stage
    if (!legs[stage]?.every((v) => runs.some((r) => r.variant === v))) continue
    runs.sort((a, b) => a.variant - b.variant)
    const steps = runs.reduce((n, r) => n + r.steps!, 0)
    if (!best[stage] || best[stage]!.steps > steps) best[stage] = { stage, steps, runs }
  }
  return best
}
export const sum = (best: ReturnType<typeof results>) =>
  best.every(Boolean) ? best.reduce((n, r) => n + r!.steps, 0) : undefined
export function mask(no: string) {
  return no.length > 4 ? '•••• ' + no.slice(-4) : '••••'
}
