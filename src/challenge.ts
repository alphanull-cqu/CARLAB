import { CatmullRomCurve3 } from 'three'
import { spot, portRoad, gates, lapLength, pose } from './circuit'
import { Simulation, type Command } from './sim'
import { angle, clamp, vec, type Block } from './track'

// All distances are in metres. Shared by the browser, the mesh builder and the headless judge.
export const season = 'JL32-01'
export const challenge = 10
export const fork = 370,
  join = 530,
  speedLine = 120,
  releaseLine = 158,
  divider = 587
export const driftStart = 937,
  driftEnd = 1021
export const titles = ['发车限速', '高架选线与施工', '峡湾组合弯', '滨江漂移弯']
export type Faces = { speed: 30 | 50; side: -1 | 1; offset: number }
const heats: Faces[] = [
  { speed: 30, side: -1, offset: 0 },
  { speed: 50, side: 1, offset: 0 },
  { speed: 30, side: 1, offset: 0 },
]
export const signAt = (direction: boolean, f: Faces) => (direction ? 547 : 62) + f.offset
const path = new CatmullRomCurve3([
  spot(fork).p,
  vec(131.5, 16.08, -8),
  vec(128.1, 17.14, -22),
  vec(128, 18.52, -42),
  vec(128.5, 19.92, -63),
  vec(128, 21.32, -86),
  vec(125.4, 22, -100),
  vec(118.4, 22, -107.4),
  spot(join).p,
])
path.arcLengthDivisions = 2400
export const innerLength = path.getLength()
const n = Math.ceil(innerLength)
export const inner = path.getSpacedPoints(n)
export function inside(m: number, d = 0, h = 0) {
  const s = clamp((m * n) / innerLength, 0, n),
    i = Math.min(n - 1, Math.floor(s))
  const a = inner[i],
    b = inner[i + 1],
    p = a.clone().lerp(b, s - i)
  const u = inner[Math.max(i - 1, 0)],
    v = inner[Math.min(i + 2, n)]
  const yaw = Math.atan2(v.x - u.x, u.z - v.z)
  p.x += Math.cos(yaw) * d
  p.z += Math.sin(yaw) * d
  p.y += h
  return { p, yaw, slope: ((b.y - a.y) * n) / innerLength }
}
export const halfB = 3.88
export function shortcut(x: number, z: number) {
  let best = Infinity,
    index = 0,
    d = 0
  for (let i = 0; i < n; i++) {
    const a = inner[i],
      b = inner[i + 1],
      u = x - a.x,
      v = z - a.z,
      dx = b.x - a.x,
      dz = b.z - a.z
    const t = clamp((u * dx + v * dz) / (dx * dx + dz * dz), 0, 1)
    const dist = (u - t * dx) ** 2 + (v - t * dz) ** 2
    if (dist < best) {
      best = dist
      index = i + t
      d = (dx * v - dz * u) / Math.hypot(dx, dz)
    }
  }
  return { m: (index * innerLength) / n, dist: Math.sqrt(best), d }
}
export function challengeRoad(x: number, z: number) {
  const a = portRoad(x, z)
  // Pit road is closed. The union at each trumpet is paved, the void between decks is not.
  a.gap = 5.65 - a.dist
  if (x < 92 || x > 150 || z > 9 || z < -118) return { ...a, inner: false, m: 0 }
  const b = shortcut(x, z),
    gap = Math.max(a.gap, halfB - b.dist)
  if (b.dist >= a.dist || b.m <= 0 || b.m >= innerLength) return { ...a, gap, inner: false, m: b.m }
  return { ...b, s: fork + ((join - fork) * b.m) / innerLength, inner: true, gap, y: inside(b.m).p.y }
}
function furniture() {
  const { p, yaw } = spot(divider)
  const blocks: Block[] = [{ kind: 'barrier', x: p.x, z: p.z, yaw, w: 2.15, l: 0.81 }]
  for (const [m, side] of [
    [49, 1],
    [70, -1],
  ]) {
    for (let i = 0; i < 3; i++) {
      const a = inside(m + i * 1.3, side * (2.66 - i * 0.52))
      blocks.push({ kind: 'cone', x: a.p.x, z: a.p.z, yaw: a.yaw, w: 0.62, l: 0.62 })
    }
  }
  return blocks
}
export type Fault = '超速' | '导向错误' | '撞障碍' | '越界'
export type Penalty = { lap: number; at: number; reason: Fault }
export type Branch = { path: 'A' | 'B'; steps: number }
export type Score = {
  raw: number
  final: number
  penalties: Penalty[]
  drifts: number[]
  splits: number[]
  branches: Branch[]
}
export const penaltySteps = 600,
  maxFrames = 18000
export const segment = (splits: number[], i: number) => splits[i] - (splits[i - 1] || 0)
export function gaps(mine: Score, teacher: Score) {
  return mine.splits.map((_, i) => segment(mine.splits, i) - segment(teacher.splits, i))
}

export class ChallengeSim extends Simulation {
  override surface = challengeRoad
  lap = 1
  penalties: Penalty[] = []
  drifts: number[] = []
  branches: Branch[] = []
  splits: number[] = []
  branch?: 'A' | 'B'
  private entered = 0
  private speedFault = false
  private passedDivider = false
  private eligibleDrift = true
  private sliding = 0
  private slideDistance = 0
  private slideYaw = 0
  private linked = false
  private settled = 0
  boostUntil = 0
  private lastHitTravel = -100
  private lastOff = false
  private safe: { travel: number; p: Simulation['p'] }[] = []
  message = ''
  private prevS = 0
  constructor(public practice?: Faces) {
    super(challenge, 0, 0)
    this.p = pose(0)
    this.origin = { ...this.p }
    this.s = 0
    this.blocks = furniture()
  }
  get faces() {
    return this.practice ?? heats[this.lap - 1]
  }
  get final() {
    return this.steps + penaltySteps * this.penalties.length
  }
  score(): Score {
    return {
      raw: this.steps,
      final: this.final,
      penalties: this.penalties,
      drifts: this.drifts,
      splits: this.splits,
      branches: this.branches,
    }
  }
  override trackGrade(s: number, x: number, z: number) {
    const a = challengeRoad(this.p.x, this.p.z)
    const q = a.inner ? inside(a.m) : spot(s)
    return q.slope * (x * Math.sin(q.yaw) - z * Math.cos(q.yaw))
  }
  override acceleration() {
    return this.steps <= this.boostUntil ? 1.2 : 1
  }
  private penalize(reason: Fault) {
    this.penalties.push({ lap: this.lap, at: this.steps, reason })
    this.message = reason + '　+5.000 s'
  }
  override crash(_text: string, off: boolean) {
    if (
      this.travel - this.lastHitTravel > 10 ||
      (off !== this.lastOff && this.travel - this.lastHitTravel > 3)
    ) {
      this.penalize(off ? '越界' : '撞障碍')
      if (off) this.exits++
      else this.collisions++
    }
    this.lastOff = off
    this.lastCrash = this.time
    this.lastHitTravel = this.travel
    if (this.s >= driftStart && this.s <= driftEnd) {
      this.eligibleDrift = false
      if (this.drifts.at(-1) === this.lap) this.drifts.pop()
    }
    this.boostUntil = 0
    // Only return to a witnessed point. Preserve clock, odometer and all gate latches.
    const safe = this.safe.filter((q) => q.travel <= this.travel - 6).at(-1)
    if (safe) {
      this.p = { ...safe.p, distance: this.p.distance }
      this.safe = this.safe.filter((q) => q.travel < safe.travel)
    } else if (this.travel < 10) this.p = { ...this.origin, distance: this.p.distance }
    else {
      const r = challengeRoad(this.p.x, this.p.z)
      this.p.yaw = (r.inner ? inside(r.m) : spot(r.s)).yaw
    }
    this.revoke()
    const info = this.surface(this.p.x, this.p.z)
    this.s = info.s
    this.d = info.d
  }
  override step(cmd: Command) {
    if (this.status) return
    this.message = ''
    this.prevS = this.s
    super.step(cmd)
    if (this.steps >= 6 * maxFrames && !this.status)
      this.result(false, '已达 15 分钟仿真时限，请检查漏门或停车位置')
  }
  override check(cmd: Command) {
    const { s, prevS: a, p } = this
    const road = this.surface(p.x, p.z)
    const axis = road.inner ? inside(road.m) : spot(s)
    const aligned = Math.abs(angle(p.yaw - axis.yaw))
    if (
      p.speed > 0 &&
      aligned < 0.32 &&
      road.gap > 2.3 &&
      this.travel - (this.safe.at(-1)?.travel ?? -1) > 0.8
    ) {
      this.safe.push({ travel: this.travel, p: { ...p, yaw: axis.yaw } })
      if (this.safe.length > 16) this.safe.shift()
    }
    const finish = a > lapLength - 2 && s < 2
    const forward = finish || (s > a && s - a < 15)
    const passed = (gate: number) => forward && !finish && a < gate && s >= gate
    if (
      s >= speedLine &&
      s < releaseLine &&
      !this.speedFault &&
      Math.abs(p.speed) * 3.6 > this.faces.speed + 1e-7
    ) {
      this.speedFault = true
      this.penalize('超速')
    }
    const k = this.splits.length % 4
    if (k === 1) {
      if (!this.entered && passed(fork)) this.entered = this.steps
      if (this.entered && this.branches.length < this.lap && a >= 450 && s < 450) this.branch = undefined
      if (this.entered && !this.branch && passed(450)) {
        this.branch = road.inner ? 'B' : 'A'
        this.message = this.branch + ' 线　中间门通过'
      }
      if (this.branch && this.branches.length < this.lap && passed(join)) {
        this.branches.push({ path: this.branch, steps: this.steps - this.entered })
        this.message = this.branch + ' 线　' + ((this.steps - this.entered) / 120).toFixed(3) + ' s'
      }
      if (this.branches.length === this.lap && passed(divider) && !this.passedDivider) {
        this.passedDivider = true
        if (this.d * this.faces.side <= 0) this.penalize('导向错误')
      }
    }
    if (k === 3 && s >= driftStart && s <= driftEnd) this.drift(cmd, forward ? s - a : 0, aligned)
    if (!((k === 3 && finish) || (k < 3 && passed(gates[k])))) return
    if (k === 1 && (!this.passedDivider || this.branches.length !== this.lap)) {
      this.message = '漏过分路门或施工区，返回补过'
      return
    }
    this.splits.push(this.final)
    if (k !== 3) return
    if (this.lap === (this.practice ? 1 : 3)) {
      this.result(true, this.practice ? '单圈完成' : '挑战老师 · 三圈完赛')
      return
    }
    this.lap++
    this.speedFault = this.passedDivider = this.linked = false
    this.eligibleDrift = true
    this.entered = this.sliding = this.slideDistance = this.slideYaw = this.settled = 0
    this.branch = undefined
    this.safe = []
    this.origin = pose(0)
  }
  private drift(cmd: Command, delta: number, aligned: number) {
    if (!this.eligibleDrift) return
    if (delta <= 0 || this.p.speed < 7 || aligned > 1 || this.p.air > 0) {
      this.eligibleDrift = false
      return
    }
    if (!this.linked) {
      if (cmd.hand && this.slip > 0.078 && this.yawRate < -0.47 && this.s < 995) {
        this.sliding++
        this.slideDistance += delta
        this.slideYaw -= this.yawRate / 120
        this.linked = this.sliding >= 25 && this.slideDistance >= 2.5 && this.slideYaw > 0.21
      } else this.sliding = this.slideDistance = this.slideYaw = 0
    } else {
      const stable =
        !cmd.hand && Math.abs(this.slip) < 0.058 && aligned < 0.18 && Math.abs(this.yawRate) < 0.65
      this.settled = stable ? this.settled + 1 : 0
      if (this.s >= 996 && this.settled >= 32) {
        this.eligibleDrift = false
        this.drifts.push(this.lap)
        this.boostUntil = this.steps + 180
        this.message = '稳定出弯　+100 技巧　加速 1.5 s'
      }
    }
  }
}
