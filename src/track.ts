import { Vector3, CatmullRomCurve3 } from 'three'
export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export function smooth(x: number, a: number, b: number) {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
export const vec = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)
export const angle = (r: number) => Math.atan2(Math.sin(r), Math.cos(r))
export const rad = Math.PI / 180
export function random(seed: number) {
  return (a = 0, b = 1) => {
    seed = (Math.imul(48271, seed) >>> 0) % 2147483647
    return mix(a, b, seed / 2147483647)
  }
}
// 路线的正向是北、东、南、西。正舵角向车辆右侧，所有距离单位均为米。
const survey = [
  [-98, 148, 9],
  [-98, 121, 9],
  [-98, 97, 9],
  [-98, 80, 9],
  [-103, 65, 9.8],
  [-126, 48, 12],
  [-141, 29, 14],
  [-138, 9, 16.3],
  [-116, -11, 18],
  [-103, -31, 19.7],
  [-106, -49, 21],
  [-129, -72, 22],
  [-139, -93, 22],
  [-133, -118, 22],
  [-113, -133, 22],
  [-94, -136, 22],
  [-77, -136, 22],
  [-47, -136, 22],
  [-14, -136, 22],
  [10, -136, 22],
  [33, -136, 22],
  [57, -136, 22],
  [78, -131, 21],
  [96, -114, 18],
  [103, -95, 14.5],
  [108, -73, 10.9],
  [108, -56, 9],
  [108, -30, 9],
  [108, 0, 9],
  [108, 30, 9],
  [108, 55, 9],
  [107, 71, 9],
  [101, 89, 9],
  [87, 104, 9],
  [68, 111, 9],
  [49, 111, 9],
  [18, 111, 9],
  [-34, 111, 9],
  [-65, 111, 9],
  [-98, 111, 9],
]
const spine = new CatmullRomCurve3(survey.map(([x, z, y]) => vec(x, y, z)))
spine.arcLengthDivisions = 10000
export const length = Math.round(spine.getLength())
export type Point = { x: number; z: number }
export const route = Array.from({ length: length + 1 }, (_, i) => {
  let p = spine.getPointAt(i / length)
  if (p.z > 78 || (p.x > 104 && p.z >= -55)) p.y = 9
  if (p.x > -94 && p.x < 57 && p.z < -135) p.y = 22
  if (p.x < -90 && i < 67) p.x = -98
  return p
})
export function at(s: number, d = 0, h = 0) {
  const i = clamp(Math.floor(s), 0, length - 1),
    a = route[i],
    b = route[i + 1]
  const yaw = Math.atan2(b.x - a.x, a.z - b.z),
    p = a.clone().lerp(b, s - i)
  const u = clamp(s - 0.6, 0, length),
    v = clamp(s + 0.6, 0, length)
  const low = route[Math.floor(u)],
    high = route[Math.ceil(v)]
  const r = Math.atan2(high.x - low.x, low.z - high.z)
  const right = vec(Math.cos(r), 0, Math.sin(r))
  p.addScaledVector(right, d)
  p.y += h
  return { p, yaw, side: right, slope: b.y - a.y }
}
export function project(x: number, z: number, start = 0, end = length) {
  let best = Infinity,
    s = 0,
    d = 0
  for (let i = Math.max(0, Math.floor(start)); i < Math.min(end, length); i++) {
    const a = route[i],
      b = route[i + 1],
      dx = b.x - a.x,
      dz = b.z - a.z,
      ux = x - a.x,
      uz = z - a.z
    const t = clamp((dx * ux + dz * uz) / (dx * dx + dz * dz), 0, 1)
    const r = (dx * t - ux) ** 2 + (dz * t - uz) ** 2
    if (r < best) {
      best = r
      s = i + t
      d = (dx * uz - dz * ux) / Math.hypot(dx, dz)
    }
  }
  return { s, d, dist: Math.sqrt(best) }
}
export const works = project(-93, -136).s,
  lot = project(27, -136).s
export const chase = project(61, -135).s,
  span = project(108, 0).s,
  brake = project(64, 111).s
export const patrol = 55,
  gate = project(-132, -82).s
export const zones = ['橙门车库', '云杉校道', '北坡施工路', '观江台', '赤梁桥', '滨江直道', '操控场']
export const starts = [14, patrol, works, lot - 14, chase, brake, brake + 8, brake + 5]
export const area = (s: number) =>
  s < 54
    ? '橙门车库'
    : s < works - 8
      ? '云杉校道'
      : s < lot - 22
        ? '北坡施工路'
        : s < chase
          ? '观江台'
          : s < brake - 30
            ? '赤梁桥'
            : '滨江直道'
export const zoneRects = [
  [-125, -67, 81, 146, 9],
  [-69, 76, 91, 157, 9],
  [6, 51, -145, -118, 22],
]
export const ramp = (x: number, z: number) =>
  Math.abs(z - 140) < 3.65 && x <= 23 && x >= 12 ? (23 - x) * 0.204 : 0
export function roadInfo(x: number, z: number) {
  const q = project(x, z),
    a = at(q.s)
  let gap = 5.52 - q.dist,
    y = a.p.y
  for (const [x0, x1, z0, z1, h] of zoneRects) {
    const r = Math.min(x - x0, x1 - x, z - z0, z1 - z)
    if (r > gap) {
      gap = r
      y = h
    }
  }
  return { ...q, gap, y }
}
export const tasks = [
  '键盘驾驶',
  '车道保持',
  '施工绕行',
  '自动泊车',
  '弯道跟车',
  '紧急制动',
  '漂移恢复',
  '坡道飞跃',
  '自定义挑战',
  '嘉陵杯',
  '挑战老师',
]
export const names = ['巡山 01', '勘路 02', '凌峰 03']
export type Block = {
  x: number
  z: number
  yaw: number
  w: number
  l: number
  kind: 'cone' | 'barrier' | 'car' | 'lead'
}
export const parking: Block[] = [-3, -2, -1, 1, 2, 3].map((i) => ({
  x: 27 + i * 4.3,
  z: -126.6,
  yaw: 0,
  w: 2.12,
  l: 4.16,
  kind: 'car',
}))
export function obstacle(s: number, d: number, w = 3.55): Block {
  const { p, yaw } = at(s, d)
  return { x: p.x, z: p.z, yaw, w, l: 0.85, kind: 'barrier' }
}
export type Layout = { name: string; items: Block[]; points: Point[] }
export const sample: Layout = {
  name: '滨江折返',
  items: [
    { x: 28, z: 122, w: 6, l: 0.85, yaw: Math.PI / 2, kind: 'barrier' },
    { x: 1, z: 132, w: 0.6, l: 0.6, yaw: 0, kind: 'cone' },
  ],
  points: [
    { x: 54, z: 125 },
    { x: 28, z: 131 },
    { x: 1, z: 123 },
    { x: -34, z: 127 },
  ],
}
export function courseBlocks(stage: number, variant: number, layout: Layout): Block[] {
  if (stage === 8) return layout.items
  if (stage !== 2) return []
  const sign = variant ? -1 : 1
  return [
    obstacle(works + (variant ? 29 : 25), 1.62 * sign),
    obstacle(works + (variant ? 62 : 58), -1.62 * sign),
  ]
}

// 场地固定路锥，显示、碰撞和探头共享坐标
export const cones: Block[] = []
for (let i = 0; i < 11; i++)
  for (const z of [134.4, 145.6]) cones.push({ kind: 'cone', x: 28 - i * 3, z, w: 0.58, l: 0.58, yaw: 0 })
for (const s of [-1, 1])
  for (let i = 0; i < 5; i++)
    cones.push({ kind: 'cone', x: -98 + s * (6.62 + i * 0.6), z: 82.7 + i * 4, w: 0.58, l: 0.58, yaw: 0 })
