import { physicsHz } from './timing'
import {
  Block,
  Point,
  heading,
  type roadFrame,
  Layout,
  parking,
  courseBlocks,
  at,
  roadInfo,
  clamp,
  rad,
  angle,
  starts,
  gate,
  works,
  span,
  ramp,
  sample,
  cones,
} from './track'
import type { Pose } from './view'
export type Command = { v: number; steer: number; brake: boolean; hand: boolean }
export const idle = (): Command => ({ v: 0, steer: 0, brake: false, hand: false })
export const dt = 1 / physicsHz
export const stop = (x: number, step: number) => clamp(x, -step, step)
const forward = (yaw: number) => ({ x: Math.sin(yaw), z: -Math.cos(yaw) })
const right = (yaw: number) => ({ x: Math.cos(yaw), z: Math.sin(yaw) })
const add = (p: Point, q: Point, a: number) => ({ x: p.x + q.x * a, z: p.z + q.z * a })
const sub = (a: Point, b: Point) => ({ x: a.x - b.x, z: a.z - b.z })
const dot = (p: Point, q: Point) => p.x * q.x + p.z * q.z
export const range = (p: Point, q: Point) => Math.hypot(q.x - p.x, q.z - p.z)
export function resetPose(s: number, d = 0): Pose {
  return stationary(at(s, d))
}
export function stationary(a: ReturnType<typeof roadFrame>): Pose {
  return {
    x: a.p.x,
    y: a.p.y,
    z: a.p.z,
    yaw: a.yaw,
    pitch: Math.atan(a.slope),
    speed: 0,
    steer: 0,
    distance: 0,
    acc: 0,
    lat: 0,
    air: 0,
  }
}
export function spawn(stage: number, variant = 0, layout = sample) {
  const p = resetPose(
    starts[stage] ?? 14,
    stage === 1 && variant ? (variant === 2 ? -1.18 : 1.18) : stage === 4 ? 1.62 : 0,
  )
  if (stage === 1 && variant) p.yaw += (variant === 2 ? -3 : 3) * rad
  if (stage === 2 || stage === 3) {
    p.yaw = Math.PI / 2
    p.z = -136
  }
  if (stage >= 5) {
    p.yaw = -Math.PI / 2
    p.z = stage === 7 ? 140 : stage === 6 ? 127 : 111
  }
  if (stage === 8) {
    const [a, b] = layout.points
    p.x = a.x
    p.z = a.z
    p.yaw = heading(a, b)
  }
  return p
}
// 分离轴检测相交的两个有向矩形，超声波用同一组轮廓求交
function hit(p: Pose, b: Block) {
  const f = forward(p.yaw),
    r = right(p.yaw),
    l = forward(b.yaw),
    w = right(b.yaw)
  const delta = sub(p, b)
  for (const v of [f, r, l, w]) {
    if (
      Math.abs(dot(v, delta)) >
      Math.abs(dot(f, v)) * 2.23 +
        Math.abs(dot(r, v)) * 1.072 +
        Math.abs(dot(l, v)) * b.l * 0.5 +
        Math.abs(dot(w, v)) * b.w * 0.5
    )
      return false
  }
  return true
}
function ray(p: Point, dir: Point, b: Block) {
  let a = 0,
    c = Infinity
  const delta = sub(b, p)
  for (const [axis, width] of [
    [forward(b.yaw), b.l],
    [right(b.yaw), b.w],
  ] as const) {
    const v = dot(dir, axis),
      mid = dot(delta, axis)
    if (Math.abs(v) < 1e-6) {
      if (Math.abs(mid) > width / 2) return Infinity
      continue
    }
    a = Math.max(a, mid / v - (width * 0.5) / Math.abs(v))
    c = Math.min(c, mid / v + (width * 0.5) / Math.abs(v))
    if (a > c) return Infinity
  }
  return a
}
const specs = [
  [21, 5.6, 9.45],
  [19, 5.2, 10.2],
  [27, 6.45, 11.6],
]
const parkObjects = [...parking, ...cones]
export class Simulation {
  p: Pose
  origin: Pose
  lead: Pose | null = null
  leadS = 0
  phase = 0
  blocks: Block[]
  steps = 0
  get time() {
    return this.steps * dt
  }
  slip = 0
  vy = 0
  travel = 0
  airtime = 0
  landX = 0
  s = 0
  d = 0
  hold = 0
  best = 0
  stable = 0
  changes = 0
  lastSign = 0
  reversing = false
  peak = 0
  sum = 0
  jitter = 0
  collisions = 0
  exits = 0
  error = 0
  gap = 100
  status = ''
  success = false
  lastCrash = -2
  usedCamera = false
  readRadar = false
  readUltra = false
  closed = false
  cameraFrames = 0
  latencies: number[] = []
  constructor(
    public stage: number,
    public variant = 0,
    public id = 0,
    public layout: Layout = sample,
    initial?: { p: Pose; blocks: Block[] },
  ) {
    this.p = initial?.p ?? spawn(stage, variant, layout)
    this.origin = { ...this.p }
    this.s = initial ? 0 : (starts[stage] ?? 14)
    this.blocks = initial?.blocks ?? courseBlocks(stage, variant, layout)
    if (stage === 4 || stage === 5) {
      this.leadS = this.s + (stage === 4 ? 17.3 : variant ? 44 : 48)
      this.lead = resetPose(this.leadS, stage === 4 ? 1.62 : 0)
      if (stage === 5) {
        this.lead.z = 111
        this.lead.yaw = -Math.PI / 2
      } else this.lead.speed = 7.2
    }
  }
  surface = roadInfo
  trackGrade(s: number, dx: number, dz: number) {
    const spot = at(s)
    return spot.slope * dot({ x: dx, z: dz }, forward(spot.yaw))
  }
  // 3.2 ChallengeSim inherits these fixtures, including their echoes and collision
  // checks. Only the separate three-lap PortSim has its own fixture set.
  protected includeFixtures = true
  private scenery: Block[] = []
  private layoutRef?: Block[]
  obstacles() {
    if (this.layoutRef !== this.blocks) {
      this.layoutRef = this.blocks
      this.scenery = this.includeFixtures ? [...this.blocks, ...parkObjects] : this.blocks
    }
    if (!this.lead) return this.scenery
    const moving: Block = { ...this.lead, kind: 'lead', w: 2.15, l: 4.45 }
    return [...this.scenery, moving]
  }
  radar(obstacles = this.obstacles()) {
    const { p, time } = this,
      f = forward(p.yaw),
      r = right(p.yaw)
    const readings = []
    const velocity = forward(p.yaw + this.slip)
    for (const b of obstacles) {
      const rel = sub(b, p)
      if (Math.abs(rel.x) > 88 || Math.abs(rel.z) > 88) continue
      const dist = range(b, p)
      if (dist > 88 || dist < 1e-5) continue
      const bearing = Math.atan2(dot(r, rel), dot(f, rel))
      if (Math.abs(bearing) > 54 * rad) continue
      const v = b.kind === 'lead' ? this.lead?.speed || 0 : 0
      const longitudinal = dot(forward(b.yaw), rel)
      const rate = (v * longitudinal - p.speed * dot(velocity, rel)) / dist
      const radius =
        (Math.abs(longitudinal / dist) * b.l) / 2 + (Math.abs(dot(right(b.yaw), rel) / dist) * b.w) / 2
      readings.push({ distance: Math.max(0, dist - 2.225 - radius), bearing, rate, time })
    }
    return readings.sort((a, b) => a.bearing - b.bearing)
  }
  yawRate = 0
  released = true
  keyedMotion = [false, false, false]
  revoke() {
    this.p.speed = this.p.steer = this.p.acc = this.p.lat = this.slip = this.yawRate = this.vy = 0
  }
  ultrasonic(obstacles: Block[]) {
    const p = this.p,
      f = forward(p.yaw),
      r = right(p.yaw)
    const limit = 14
    const near = obstacles.filter((b) => {
      const reach = limit + b.w + b.l
      return Math.abs(p.x - b.x) < reach && Math.abs(p.z - b.z) < reach && range(p, b) < reach
    })
    const echo = (dir: Point, offset: number, lateral = 0) => {
      const start = add(add(p, dir, offset), r, lateral)
      let best = limit
      for (const b of near) best = Math.min(best, ray(start, dir, b))
      // The union of pavement strips and rectangles has a 1-Lipschitz clearance.
      // Keep the original sample positions. Only skip queries provably inside.
      let clearUntil = 0
      for (let a = 0.14; a < best; a += 0.36) {
        if (a < clearUntil) continue
        const q = add(start, dir, a)
        const gap = this.surface(q.x, q.z).gap
        if (gap < 0) {
          best = a
          break
        }
        clearUntil = a + gap - 1e-8
      }
      return +best.toFixed(3)
    }
    return {
      front: echo(f, 2.22),
      fl: echo(f, 2.22, -0.88),
      fr: echo(f, 2.22, 0.88),
      rear: echo(forward(p.yaw + Math.PI), 2.22),
      left: echo(right(p.yaw + Math.PI), 1.06),
      right: echo(r, 1.06),
    }
  }
  odometry() {
    const { p, origin, travel } = this
    const delta = sub(p, origin)
    return {
      distance: travel,
      signed: p.distance,
      forward: dot(delta, forward(origin.yaw)),
      right: dot(delta, right(origin.yaw)),
      yaw: angle(p.yaw - origin.yaw),
    }
  }
  dynamics() {
    const { p, slip } = this
    return {
      speed: p.speed,
      steering: p.steer,
      yaw_rate: this.yawRate,
      grounded: p.air === 0,
      slip,
      acc: p.acc,
      lateral: p.lat,
      height: p.air,
      pitch: p.pitch,
    }
  }
  result(ok: boolean, why: string) {
    if (this.status) return
    this.success = ok
    this.status = why
  }
  crash(text: string, off: boolean) {
    if (this.time - this.lastCrash > 0.45) {
      this.lastCrash = this.time
      if (off) this.exits++
      else this.collisions++
    }
    this.p.speed = 0
    this.slip = 0
    if (this.stage > 0 && this.stage !== 6) this.result(false, text)
  }
  acceleration() {
    return 1
  }
  step(cmd: Command) {
    if (this.status) return
    this.steps++
    const p = this.p,
      spec = specs[this.id]
    const goal = clamp(cmd.v, -7, spec[0]),
      steer = clamp(cmd.steer, -36, 36) * rad
    const moving = Math.abs(p.speed),
      demand = cmd.brake ? 0 : goal
    const rate = cmd.brake ? 11.8 : demand * p.speed < 0 ? 8.7 : Math.abs(goal) < moving ? 6.8 : spec[1]
    p.steer += stop(steer - p.steer, dt * 132 * rad)
    const oldSpeed = p.speed,
      oldYaw = p.yaw
    const slopeComp = p.speed === 0 && goal === 0 ? 0 : Math.sin(p.pitch) * 9.81
    if (p.air < 0.01) {
      const a = Math.max(2, rate - slopeComp * Math.sign(demand - p.speed))
      p.speed += stop(
        demand - p.speed,
        dt * a * (demand > p.speed && p.speed >= 0 && !cmd.brake ? this.acceleration() : 1),
      )
      if (cmd.hand) p.speed -= stop(p.speed, dt * 4.8)
    }
    p.acc = (p.speed - oldSpeed) / dt
    const desired = Math.atan(Math.tan(p.steer) * 0.5),
      grip = spec[2] * (cmd.hand ? 0.48 : 1)
    const yawRate = (p.speed * Math.cos(desired) * Math.tan(p.steer)) / 2.64
    const limited = stop(yawRate, grip / Math.max(1, moving))
    const drift = cmd.hand && moving > 4
    const angular = drift ? stop(yawRate, 1.82) : limited
    const excess = (yawRate - limited) * Math.sign(p.speed)
    const target = desired - stop(excess * (drift ? 0.48 : 0.125), drift ? 0.92 : 0.43)
    this.slip += (target - this.slip) * (1 - Math.exp(-dt * (drift ? 5.8 : 11)))
    p.lat = limited * p.speed
    if (p.air < 0.01) p.yaw = angle(p.yaw + angular * dt)
    this.yawRate = p.air < 0.01 ? angular : 0
    const dist = p.speed * dt * Math.cos(p.pitch),
      q = add(p, forward(p.yaw + this.slip), dist)
    const info = this.surface(q.x, q.z)
    const f = forward(p.yaw),
      r = right(p.yaw)
    const over =
      info.gap < 2.49 &&
      [-1, 1].some((a) =>
        [-1, 1].some((b) => {
          const u = add(add(q, f, a * 2.15), r, b * 1.067)
          return this.surface(u.x, u.z).gap < 0.13
        }),
      )
    if (over || (this.surface === roadInfo && q.z > 143.05 && q.x < -69)) {
      p.yaw = oldYaw
      this.crash('驶出铺装边界 · 降低入弯速度并提前回舵', true)
      return
    }
    for (const b of this.obstacles()) {
      const reach = b.w + b.l + 3
      if (
        Math.abs(q.x - b.x) > reach ||
        Math.abs(q.z - b.z) > reach ||
        range(q, b) > reach ||
        (p.air > 1 && b.kind === 'cone')
      )
        continue
      if (hit({ ...p, ...q }, b)) {
        p.yaw = oldYaw
        this.crash(
          b.kind === 'car'
            ? '擦碰邻车 · 复查右侧空位边缘与倒车起点'
            : b.kind === 'lead'
              ? '追尾 · 复查雷达径向速度和制动距离'
              : '碰撞障碍 · 检查左右探头与侧移时机',
          false,
        )
        return
      }
    }
    const rampY = this.surface === roadInfo ? ramp(q.x, q.z) : 0
    if (p.air <= 0 && rampY + info.y > p.y + 0.28) {
      p.yaw = oldYaw
      this.crash('碰到跳台侧面 · 从黄线入口驶入', false)
      return
    }
    const deck = info.y + rampY
    const airborne = p.air > 0 || p.y > deck + 0.17
    if (airborne) {
      if (!p.air) this.vy = p.speed * Math.sin(p.pitch)
      this.vy -= 9.81 * dt
      p.y += this.vy * dt
      p.air = Math.max(0, p.y - deck)
      this.airtime += dt
      p.pitch -= dt * 0.42
      if (!p.air) {
        this.landX = q.x
        p.y = deck
        p.pitch = 0
      }
    } else {
      p.y = deck
      const grade = rampY ? -0.204 * f.x : this.trackGrade(info.s, f.x, f.z)
      p.pitch = Math.atan(grade)
    }
    Object.assign(p, q)
    this.s = info.s
    this.d = info.d
    p.distance += dist
    this.travel += Math.abs(dist)
    if (Math.abs(p.speed) > 0.12 && Math.sign(p.speed) !== this.lastSign) {
      if (this.lastSign) this.changes++
      this.lastSign = Math.sign(p.speed)
      if (this.lastSign < 0) this.reversing = true
    }
    if (this.lead) {
      if (this.stage === 4) {
        const speed = this.variant
          ? 7.4 + 2.25 * Math.sin(this.time * 0.83)
          : 7.8 + 0.83 * Math.sin(this.time * 0.6)
        this.leadS += speed * dt
        this.lead = { ...resetPose(this.leadS, 1.62), speed, distance: this.leadS - starts[4] }
      }
      this.gap = range(p, this.lead) - 4.45
    }
    this.check(cmd)
  }
  check(cmd: Command) {
    const { stage, p, d, s, time } = this,
      v = Math.abs(p.speed),
      stopped = v < 0.055
    if (stage < 0) return
    const error = Math.abs(stage === 4 ? this.gap - 12 : d)
    this.error = error
    this.peak = Math.max(this.peak, error)
    this.sum += error * error * dt
    this.jitter += Math.abs(p.lat) * dt
    // Keyboard driving has a real-time deadline shared by all of its program runs.
    if (stage !== 0 && time > (stage === 8 ? 240 : 100)) {
      this.result(false, '达到时间上限 · 检查车速、相机和循环状态')
      return
    }
    switch (stage) {
      case 0: {
        if (this.keyedMotion[0] && !this.phase && p.z <= 118 && Math.abs(p.x + 98) < 6 && p.speed > 0)
          this.phase++
        if (this.keyedMotion[1] && this.phase === 1 && p.z >= 131 && Math.abs(p.x + 98) < 6 && p.speed < 0)
          this.phase++
        if (
          this.phase === 2 &&
          this.keyedMotion[2] &&
          this.released &&
          Math.abs(p.x + 87) < 3.15 &&
          Math.abs(p.z - 107) < 4.1 &&
          stopped &&
          cmd.v === 0
        )
          this.hold += dt
        else this.hold = 0
        if (this.hold > 0.65) this.result(true, '交接完成 · 已完成键盘驾驶')
        break
      }
      case 1:
        if (Math.abs(d) > 3.66 || s < 43) {
          this.exits++
          this.result(
            false,
            (d > 0 ? '向右' : '向左') +
              '偏离车道 ' +
              Math.abs(d).toFixed(2) +
              ' m · 请对照最后几帧与转向指令',
          )
        } else if (s >= gate)
          this.result(
            this.cameraFrames > 35,
            this.cameraFrames > 35 ? '通过巡检计时门' : '缺少前视像素 · 检查前视相机采样记录',
          )
        break
      case 2:
        if (Math.abs(d) > 4.22 || s < works - 6) this.result(false, '超出施工路段 · 复核横向里程与转角')
        if (s > works + 82) {
          if (Math.abs(d) > 1.1) this.result(false, '绕过围挡后未回中 · 检查最后一次回舵')
          else if (!(this.usedCamera || this.readUltra)) this.result(false, '需要实际读取相机或超声波')
          else this.result(true, '两处围挡均已绕过 · 已返回车道')
        }
        break
      case 3: {
        const a = Math.abs(angle(p.yaw)),
          x = Math.abs(p.x - 27),
          z = Math.abs(p.z + 126.6)
        const parked =
          a < 10 * rad &&
          x + Math.abs(Math.sin(a)) * 2.23 + Math.cos(a) * 1.08 < 2.15 &&
          z + Math.cos(a) * 2.23 + Math.sin(a) * 1.08 < 3.34
        this.hold = parked && stopped ? this.hold + dt : 0
        if (this.hold >= 2)
          this.result(
            this.reversing && this.readUltra,
            this.reversing && this.readUltra ? 'P04 已停稳两秒' : '需用超声波搜位并倒车入库',
          )
        break
      }
      case 4:
        if (this.gap > 40 || this.gap < 3.5 || Math.abs(d) > 4.08)
          this.result(false, '跟车超出范围 · 检查雷达方位、车距与相对速度')
        if (this.gap >= 8 && this.gap <= 17) this.stable += dt
        if (s >= span + 33) {
          const ok = this.stable / time > 0.73 && error < 4 && this.readRadar
          this.result(ok, ok ? '跟车稳定 · 通过赤梁桥' : '稳定跟车不足 73% 或终点车距不在 8–16 m 内')
        }
        break
      case 5:
        if (Math.abs(d) > 1.8) this.result(false, '偏离制动直道 · 保持直线')
        this.best = Math.max(this.best, p.speed)
        if (this.gap < 25 && v > 6) this.closed = true
        if (this.closed && cmd.brake && p.acc < -3) this.phase = 1
        this.hold = this.closed && stopped ? this.hold + dt : 0
        if (this.hold > 0.83) {
          const ok = this.readRadar && this.phase === 1 && this.gap >= 1 && this.gap <= 5
          this.result(ok, ok ? '制动有效 · 余距符合要求' : '须在接近后制动并留出 1–5 m · 检查制动阈值')
        }
        break
      case 6:
        if (Math.abs(this.slip) > 0.235 && v > 6) this.best += dt
        this.hold = this.best > 0.24 && Math.abs(this.slip) < 0.046 && v > 3 ? this.hold + dt : 0
        if (this.hold > 0.73) this.result(true, '侧滑后恢复直行')
        break
      case 7:
        if (this.airtime > 0.28 && p.air === 0) {
          if (this.landX > 0 || this.landX < -17 || Math.abs(p.z - 140) > 4.5)
            this.result(false, '落点偏离绿色区域 · 调整起跳速度和方向')
          else if (stopped && p.x > -60) this.result(true, '飞跃成功 · 落地并刹停')
        }
        break
      case 8:
        if (range(p, this.layout.points[this.phase + 1]) < 2.5) {
          this.phase++
          if (this.phase === this.layout.points.length - 1) this.result(true, '全部检查点已按顺序通过')
        }
    }
  }
  stats() {
    const rms = Math.sqrt(this.sum / Math.max(0.001, this.time)),
      stable = this.stable / Math.max(0.001, this.time)
    const precise = range(this.p, { x: 27, z: -126.6 })
    const penalty =
      [
        this.collisions * 5 + this.exits * 5,
        rms * 16 + (this.jitter / this.time) * 1.7,
        Math.abs(this.d) * 10,
        precise * 16 + Math.max(0, this.changes - 1) * 4,
        (1 - stable) * 60 + Math.abs(this.gap - 12) * 3,
        Math.abs(this.gap - 3) * 12,
      ][this.stage] ?? 0
    const waits = [...this.latencies].sort((a, b) => a - b)
    return {
      controlP95ms: waits[Math.floor(waits.length * 0.95)] ?? 0,
      cameraFrames: this.cameraFrames,
      score: this.success ? clamp(Math.round(100 - (penalty || 0)), 60, 100) : 0,
      time: this.time,
      distance: this.travel,
      rms,
      max: this.peak,
      collisions: this.collisions,
      exits: this.exits,
      meanLateral: this.jitter / Math.max(0.001, this.time),
      parkError: precise,
      adjustments: this.changes,
      stable,
      gap: this.gap,
      peakSpeed: this.best,
      airtime: this.airtime,
      landing: this.landX,
    }
  }
}
export function keyboard(keys: string[], speed: number): Command {
  const held = (k: string) => keys.includes(k)
  return {
    v: held('w') ? (held('shift') ? 21 : 11) : held('s') ? -5 : 0,
    steer: (+held('d') - +held('a')) * clamp(48 - 2.55 * Math.abs(speed), 9, 34),
    brake: held('space'),
    hand: held('j'),
  }
}
