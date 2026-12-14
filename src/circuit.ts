import { CatmullRomCurve3 } from 'three'
import { clamp, vec, angle, rad, type Block } from './track'
import type { Pose } from './view'
import { Simulation, range, dt, type Command } from './sim'

// Surveyed in metres. The south straight runs eastbound, the pit lane is on the river side.
const points = [
  [-105, 112, 7],
  [-80, 112, 7],
  [-36, 112, 7],
  [20, 112, 7],
  [70, 112, 7],
  [113, 112, 7],
  [141, 108, 7],
  [163, 84, 8],
  [164, 55, 10],
  [145, 28, 13],
  [134, 6, 15],
  [139, -19, 17],
  [159, -43, 19],
  [160, -72, 21],
  [143, -99, 22],
  [116, -110, 22],
  [84, -110, 22],
  [50, -110, 22],
  [14, -110, 22],
  [-18, -110, 22],
  [-43, -104, 21],
  [-65, -83, 19],
  [-87, -76, 17],
  [-112, -87, 15],
  [-143, -83, 12],
  [-164, -55, 9],
  [-165, -12, 7],
  [-165, 20, 7],
  [-165, 59, 7],
  [-153, 92, 7],
  [-131, 109, 7],
]
const curve = new CatmullRomCurve3(
  points.map(([x, z, h]) => vec(x, h, z)),
  true,
)
curve.arcLengthDivisions = 12000
export const lapLength = Math.round(curve.getLength())
export const route = Array.from({ length: lapLength + 1 }, (_, i) => {
  const p = curve.getPointAt(i / lapLength)
  if (i < 214) {
    p.z = 112
    p.y = 7
  }
  if (p.x < -161 && p.z >= -15 && p.z <= 59) p.y = 7
  return p
})
const grid = new Map<string, number[]>()
for (let i = 0; i < lapLength; i++) {
  const p = route[i],
    u = Math.floor(p.x / 32),
    v = Math.floor(p.z / 32)
  for (let a = u - 1; a <= u + 1; a++)
    for (let b = v - 1; b <= v + 1; b++) {
      const key = a + ',' + b,
        ids = grid.get(key) ?? []
      ids.push(i)
      grid.set(key, ids)
    }
}
export function spot(m: number, d = 0, h = 0) {
  const s = ((m % lapLength) + lapLength) % lapLength,
    i = Math.floor(s),
    a = route[i],
    b = route[i + 1]
  const p = a.clone().lerp(b, s - i),
    u = route[(i + lapLength - 1) % lapLength],
    v = route[(i + 2) % lapLength]
  const yaw = s < 210 ? Math.PI / 2 : Math.atan2(v.x - u.x, u.z - v.z)
  p.x += Math.cos(yaw) * d
  p.y += h
  p.z += Math.sin(yaw) * d
  return { p, yaw, slope: b.y - a.y }
}
export function portRoad(x: number, z: number) {
  let s = 0,
    d = 0,
    min = Infinity
  const candidates = grid.get(Math.floor(x / 32) + ',' + Math.floor(z / 32)) ?? []
  for (const i of candidates) {
    const a = route[i],
      b = route[i + 1],
      dx = b.x - a.x,
      dz = b.z - a.z,
      ux = x - a.x,
      uz = z - a.z
    const t = clamp((ux * dx + uz * dz) / (dx * dx + dz * dz), 0, 1)
    const dist = (ux - dx * t) ** 2 + (uz - dz * t) ** 2
    if (dist < min) {
      min = dist
      s = i + t
      d = (dx * uz - dz * ux) / Math.hypot(dx, dz)
    }
  }
  const dist = Math.sqrt(min),
    pit = Math.min(x + 79, 100 - x, z - 109, 131 - z)
  return { s, d, dist, gap: Math.max(5.65 - dist, pit), y: pit >= 0 ? 7 : spot(s).p.y }
}
export function pose(s: number, d = 0): Pose {
  const { p, yaw, slope } = spot(s, d)
  return {
    x: p.x,
    y: p.y,
    z: p.z,
    yaw,
    pitch: Math.atan(slope),
    distance: 0,
    speed: 0,
    steer: 0,
    acc: 0,
    lat: 0,
    air: 0,
  }
}
export const barriers = (lap: number): Block[] => {
  const fixed: Block[] = [-25, -19, -13, -7, -1, 5, 11, 17, 23, 29, 35, 41, 47].map((x) => ({
    x,
    z: 119,
    kind: 'barrier',
    yaw: 0,
    l: 0.68,
    w: 5.94,
  }))
  for (const [meter, side] of [
    [120 + lap * 6, 1],
    [164 + lap * 6, -1],
  ]) {
    // The work zone is on the high quay, well beyond the pit exit.
    const { p, yaw } = spot(415 + meter, side * (lap === 2 ? -1 : 1) * 2.37)
    fixed.push({ kind: 'barrier', x: p.x, z: p.z, w: 4.55, l: 0.88, yaw })
  }
  return fixed
}
export const gates = [0.315, 0.59, 0.855, 1].map((x) => Math.round(lapLength * x))
export const portStages = ['发车直道', '高台施工区', '峡湾组合弯', '滨江折返']
export class PortSim extends Simulation {
  override surface = portRoad
  lap = 1
  progress = 0
  laps: number[] = []
  sectors: number[] = []
  events: string[] = []
  pit = 0
  pitHold = 0
  convoyTime = 0
  closeTime = 0
  emergencyStop = false
  brakeHold = 0
  slowing = false
  traffic = false
  trafficEnd = false
  constructor(
    public free = false,
    id = 0,
  ) {
    super(free ? -1 : 9, 0, id)
    this.p = pose(0)
    this.origin = { ...this.p }
    this.s = 0
    this.blocks = barriers(1)
  }
  override trackGrade(s: number, x: number, z: number) {
    const a = spot(s)
    return a.slope * (x * Math.sin(a.yaw) - z * Math.cos(a.yaw))
  }
  override obstacles() {
    const rows = this.blocks.slice()
    if (this.lead) rows.push({ ...this.lead, kind: 'lead', w: 2.15, l: 4.45 })
    return rows
  }
  event(text: string) {
    this.events.push(this.time.toFixed(2) + ' s　' + text)
  }
  override step(cmd: Command) {
    if (this.status) return
    const prev = this.s
    this.trafficStep()
    super.step(cmd)
    if (this.status || this.free) return
    let delta = this.s - prev
    if (delta > lapLength * 0.5) delta -= lapLength
    if (delta < -lapLength * 0.5) delta += lapLength
    this.progress += delta
    if (this.progress < -8 || Math.abs(delta) > 1.25) {
      this.result(false, '逆向通过计时门或离开赛道')
      return
    }
    const gate = this.sectors.length % 4
    if (this.progress + 1e-7 >= gates[gate]) {
      this.sectors.push(this.steps)
      this.event('第 ' + this.lap + ' 圈　' + portStages[gate] + ' 完成')
      if (gate === 3) this.cross()
    }
  }
  private cross() {
    if (this.lap === 2 && (this.convoyTime < 1 || this.closeTime < this.convoyTime * 0.5)) {
      this.result(false, '第二圈跟车距离未达要求')
      return
    }
    if (this.lap === 3 && !this.emergencyStop) {
      this.result(false, '未完成应急停车')
      return
    }
    this.laps.push(this.steps)
    if (this.lap === 3) {
      const ok = this.pit === 3 && this.readRadar && this.usedCamera
      this.result(
        ok,
        this.pit !== 3 ? '未完成进站、泊车与返回主路' : ok ? '嘉陵杯 · 三圈完赛' : '缺少前视或雷达记录',
      )
      return
    }
    this.progress -= lapLength
    this.lap++
    this.blocks = barriers(this.lap)
    this.traffic = false
    this.trafficEnd = false
    this.lead = null
  }
  private trafficStep() {
    if (this.free || this.lap === 1 || this.trafficEnd) return
    const start = this.lap === 2 ? gates[1] + 6 : gates[2] - 9
    if (!this.traffic && this.progress >= start) {
      this.traffic = true
      this.leadS = start + (this.lap === 2 ? 21 : 41)
      this.lead = pose(this.leadS)
      this.lead.speed = this.lap === 2 ? 7 : 5
      this.event(this.lap === 2 ? '弯道交通车进入测区' : '前方制动测试')
    }
    if (!this.lead) return
    const target =
      this.lap === 2
        ? 7.1 + 1.4 * Math.sin((this.leadS - start) * 0.106)
        : this.emergencyStop
          ? 18
          : this.leadS > start + 48 || this.gap < 29
            ? 0
            : 5
    const velocity = this.lead.speed + clamp(target - this.lead.speed, -7 * dt, 4.8 * dt)
    this.leadS += velocity * dt
    this.lead = { ...pose(this.leadS), speed: velocity, distance: this.leadS }
    if ((this.lap === 2 && this.leadS >= gates[2] - 4) || (this.lap === 3 && this.leadS >= lapLength + 25)) {
      this.lead = null
      this.trafficEnd = true
    }
  }
  override check(cmd: Command) {
    if (this.free) return
    if (this.time > 900) {
      this.result(false, '超过 15 分钟仿真时限')
      return
    }
    const { x, z, yaw, speed } = this.p
    if (this.pit === 0 && x < -26 && x >= -78 && z > 120) {
      this.pit = 1
      this.event('进入维修区')
    }
    if (this.pit === 1) {
      const a = Math.abs(angle(yaw - Math.PI / 2))
      const inside =
        a < 12 * rad &&
        Math.abs(x - 16) + 2.23 * Math.cos(a) + 1.08 * Math.sin(a) < 6 &&
        Math.abs(z - 125) + 2.23 * Math.sin(a) + 1.08 * Math.cos(a) < 2.6
      this.pitHold = inside && Math.abs(speed) < 0.055 ? this.pitHold + 1 : 0
      if (this.pitHold >= 240) {
        this.pit = 2
        this.event('泊车完成')
      }
      if (z < 117) this.pit = 0
    }
    if (this.pit === 2 && z < 117) {
      this.pit = x > 49 && x < 104 ? 3 : 0
      if (this.pit === 3) this.event('驶出维修区')
    }
    if (this.traffic && this.lead) {
      const dist = range(this.p, this.lead) - 4.45
      if (this.lap === 2) {
        this.convoyTime += dt
        if (dist >= 5 && dist <= 27) this.closeTime += dt
        if (this.leadS < this.progress || dist < 2.5 || dist > 45)
          this.result(false, '失去跟车目标或未保持安全车距')
      }
      if (this.lap === 3 && !this.emergencyStop) {
        if (dist < 27 && speed > 3) this.closed = true
        if (this.closed && cmd.brake && this.p.acc < -2) this.slowing = true
        this.brakeHold =
          this.slowing && this.lead.speed === 0 && Math.abs(speed) < 0.055 && dist >= 1 && dist <= 8
            ? this.brakeHold + 1
            : 0
        if (this.brakeHold >= 100) {
          this.emergencyStop = true
          this.event('应急制动完成')
        }
        if (this.progress > this.leadS) this.result(false, '未在目标车后停车')
      }
    }
  }
}
