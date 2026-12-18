import * as T from 'three'
import { at, vec, gate, span, brake, lot, zoneRects, length, parking, Block, cones } from './track'
import {
  Batch,
  ink,
  mesh,
  grid,
  grain,
  box,
  label,
  group,
  light,
  PI,
  shadow,
  canvas,
  rod,
  bake,
} from './art'
import { carModel } from './vehicle'
const iron = 0x6c777c,
  ash = 0x42494c,
  bone = 0xcfcabc,
  yellow = 0xffb625,
  coal = 0x1c2228
const side = [-1, 1]
const white = ink(0xfdfaea, 0.75, 0, { emissive: 0x474849, side: T.DoubleSide })
const caution = ink(0xffffff, 0.68, 0, {
  map: canvas(256, 256, (c) => {
    c.fillStyle = '#212126'
    c.fillRect(0, 0, 256, 256)
    c.fillStyle = '#ffb72c'
    c.transform(1, -1, 0, 1, 0, 0)
    for (let j = 0; j < 600; j += 128) c.fillRect(0, j, 256, 61)
  }),
})
// Each parked car (or fixed cone) is the same rigid assembly. Preserve material
// boundaries and each child transform, submitting one draw per part.
function staticGroup(scene: T.Scene, blocks: Block[]) {
  if (!blocks.length) return
  const part = blockMesh(new T.Group(), blocks[0])
  part.position.x = part.position.z = part.rotation.y = 0
  part.updateMatrixWorld(true)
  const placement = new T.Matrix4()
  part.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    const batch = new T.InstancedMesh(o.geometry, o.material, blocks.length)
    blocks.forEach((b, i) => {
      placement.makeRotationY(-b.yaw).setPosition(b.x, 0, b.z)
      batch.setMatrixAt(i, placement.multiply(o.matrixWorld))
    })
    batch.castShadow = o.castShadow
    batch.receiveShadow = o.receiveShadow
    scene.add(batch)
  })
}
const coneOrange = ink(0xff5713, 0.55),
  coneBase = ink(0x28292c)
export function blockMesh(parent: T.Group, b: Block) {
  const g = group(parent, b.x, b.kind === 'car' ? 22 : 9, b.z, -b.yaw)
  if (b.kind === 'car') {
    const model = carModel(0, true)
    g.add(model.root)
    return g
  }
  const body = coneOrange,
    gray = coneBase
  if (b.kind === 'cone') {
    box(g, gray, 0, 0.047, 0, 0.62, 0.094, 0.62, 0.035)
    for (const [a, z, m] of [
      [0.09, 0.43, body],
      [0.43, 0.62, white],
      [0.62, 0.89, body],
    ] as const)
      rod(g, m, vec(0, a), vec(0, z), 0.276 - a * 0.26, 16, 0.276 - z * 0.26)
  } else {
    box(g, body, 0, 0.185, 0, b.w, 0.37, 0.81, 0.056)
    box(g, body, 0, 0.63, 0, b.w - 0.052, 0.97, 0.43, 0.061)
    for (const s of side) {
      box(g, body, 0, 1.069, 0.215 * s, b.w, 0.11, 0.071, 0.018)
      for (let x = -b.w / 2 + 0.38; x < b.w / 2 - 0.12; x += 0.58)
        box(g, white, x, 0.774, 0.222 * s, 0.25, 0.484, 0.023).rotation.z = -0.49
      for (let x = -b.w / 2 + 0.26; x < b.w / 2; x += 0.42) box(g, body, x, 1.136, 0, 0.19, 0.061, 0.23)
    }
  }
  bake(g)
  shadow(g, 0, 0.04, 0, b.w * 1.68, 1.34)
  return g
}
function bridge(scene: T.Scene) {
  const b = new Batch(scene),
    metal = grain('steel')
  const paint = ink(0xfff8f2, 0.48, 0.22, { map: metal })
  const red = 0xff5635,
    deep = 0x96301f
  const arch = (x: number, z: number) => vec(108 + 6.36 * x, 10.04 + 22.9 * (1 - (z / 62) ** 2), z)
  for (const s of side) {
    for (let z = -62; z < 62; z += 4) {
      const a = arch(s, z),
        e = arch(s, z + 4),
        low = vec(a.x, 8.79, z)
      b.beam(red, a, e, 0.96, 1.08, paint)
      for (const sign of side)
        b.beam(deep, a.clone().add(vec(0, sign * 0.53)), e.clone().add(vec(0, sign * 0.53)), 1.09, 0.11)
      b.beam(red, low, a, 0.34, 0.36, paint)
      b.cube(deep, a.x, 9.11, z, 0.76, 0.25, 0.78)
      for (let k = 0; k < 3; k++) b.cube(0x653226, a.x - s * 0.19, 9.45 + 0.19 * k, z, 0.04, 0.057, 0.058)
      if (z % 8 === -6 || z % 8 === 2) {
        b.beam(red, arch(s, z), vec(a.x, 9, z + 4), 0.22, 0.23, paint)
        b.beam(red, arch(s, z + 8), vec(a.x, 9, z + 4), 0.22, 0.23, paint)
      }
    }
    b.cube(red, 108 + s * 6.05, 8.22, 0, 0.63, 1.22, 125)
    for (const t of side) {
      b.cube(0x999184, 108 + s * 4.22, 3, t * 59, 3.6, 12, 5)
      b.cube(0xb2a599, 108, 7.2, t * 59, 14.8, 2.33, 5.41)
    }
  }
  for (let z = -50; z <= 50; z += 10) {
    b.beam(red, arch(-1, z), arch(1, z), 0.88, 0.63, paint)
    if (z < 50) for (const s of side) b.beam(red, arch(s, z), arch(-s, z + 10), 0.22, 0.19, paint)
    b.cube(deep, 108, 7.94, z, 12, 1.03, 0.48)
  }
  b.flush()
}
function streets(scene: T.Scene) {
  const road = grain('road'),
    wall = grain('concrete')
  const paved = ink(0xf2f2f6, 0.83, 0.04, {
    map: road,
    bumpMap: road,
    bumpScale: 0.015,
    envMapIntensity: 0.2,
    side: T.DoubleSide,
  })
  const stone = ink(0xdcd9d3, 0.95, 0, { map: wall, side: T.DoubleSide })
  const rail = new Batch(scene),
    mark = new Batch(scene),
    lamps = new Batch(scene)
  const verge = ink(0xb5b3aa, 0.76, 0, { side: T.DoubleSide })
  function ribbon(l: number, r: number, y: number, m: T.Material, start = 0, end = length, scale = 11) {
    const n = Math.ceil(end - start)
    return mesh(
      scene,
      grid(1, n, (i, j) => at(start + (j / n) * (end - start), i ? r : l, y).p, (r - l) / scale, n / scale),
      m,
      0,
      0,
      0,
      false,
    )
  }
  // 分段裁剪，加铺的场地与道路共用一套标高
  for (let i = 0; i < length; i += 80) ribbon(-5.56, 5.56, 0, paved, i, Math.min(i + 80, length))
  for (const [x0, x1, z0, z1, h] of zoneRects) {
    const plane = grid(
      1,
      1,
      (i, j) => vec(i ? x1 : x0, h - (x0 === -69 ? 0.019 : 0.012), j ? z0 : z1),
      (x1 - x0) / 11,
      (z1 - z0) / 11,
    )
    mesh(scene, plane, paved, 0, 0, 0, false)
    for (const s of side) {
      const x = s > 0 ? x1 : x0,
        z = s > 0 ? z1 : z0
      mesh(
        scene,
        grid(1, 1, (i, j) => vec(i ? x1 : x0, h - 0.04 - 25 * j, z), (x1 - x0) / 6, 5),
        stone,
      )
      mesh(
        scene,
        grid(1, 1, (i, j) => vec(x, h - 0.04 - 25 * j, i ? z1 : z0), (z1 - z0) / 6, 5),
        stone,
      )
    }
  }
  const edges = [
    [51, 458],
    [504, 801],
  ] as const
  for (const s of side) {
    for (const [a, b] of edges) {
      ribbon(s * 4.95, s * 5.14, 0.021, white, a, b)
      ribbon(s * 5.22, s * 5.53, 0.018, verge, a, b)
      for (let i = a; i < b; i += 3) {
        const u = (d: number, h: number, k = 0) => at(i + k, 5.42 * s + s * d, h).p
        const p = u(0, 0.46)
        rail.cube(iron, p.x, p.y, p.z, 0.115, 0.904, 0.137, -at(i).yaw)
        for (const h of [0.4, 0.83])
          rail.beam(h === 0.4 ? iron : 0x9fa4a3, u(0, h), u(0, h, Math.min(3, b - i)), 0.115, 0.135)
        if (i % 2 === 0) rail.cube(yellow, p.x, p.y + 0.34, p.z, 0.148, 0.14, 0.181, -at(i).yaw)
        if (i % 12 < 3)
          for (let j = 0; j < 5; j++) {
            const t = u(-0.079, 0.045, j * 0.053)
            mark.cube(ash, t.x, t.y, t.z, 0.231, 0.024, 0.029, -at(i).yaw)
          }
        if (i % 27 < 3 && Math.abs(i - span) > 58) {
          const turn = at(i + 10).yaw - at(i - 4).yaw
          if (turn * s < -0.19) {
            const v = u(0.6, 1.72)
            label(
              scene,
              s < 0 ? '❯❯❯' : '❮❮❮',
              v.x,
              v.y,
              v.z,
              2.64,
              0.94,
              -at(i).yaw - s * 0.32,
              '#14191c',
              '#ffcb23',
            )
            rail.cube(
              ash,
              v.x + Math.sin(at(i).yaw + s * 0.32) * 0.09,
              v.y - 0.78,
              v.z - Math.cos(at(i).yaw + s * 0.32) * 0.09,
              0.1,
              1.89,
              0.1,
            )
          }
        }
      }
    }
    for (const [a, b] of [
      [52, span - 61],
      [span + 61, 807],
    ]) {
      const n = Math.ceil(b - a)
      mesh(
        scene,
        grid(1, n, (i, j) => at(a + ((b - a) * j) / n, s * 5.545, -0.024 - 23 * i).p, 4, n / 5),
        stone,
        0,
        0,
        0,
        false,
      )
    }
  }
  mesh(
    scene,
    grid(1, 130, (i, j) => at(span - 65 + j, i ? 6.21 : -6.21, -0.15).p),
    verge,
  )
  for (let i = 54; i < length - 24; i += 5.4) {
    const { p, yaw, slope } = at(i)
    const rot = new T.Quaternion().setFromEuler(new T.Euler(Math.atan(slope), -yaw, 0, 'YXZ'))
    mark.add(dash, 0xf5e7cb, vec(p.x, p.y + 0.019, p.z), vec(0.113, 0.012, 2.3), rot)
    if (Math.abs(i - span) > 65 && i % 32.4 < 5.4 && Math.abs(i - lot) > 26 && i < brake) {
      const a = at(i, 6.56),
        v = a.p,
        t = at(i, 4.38, 6.93).p
      lamps.beam(iron, v.clone().add(vec(0, -3)), v.clone().add(vec(0, 6.79)), 0.076)
      lamps.beam(iron, v.clone().add(vec(0, 6.58)), t, 0.069)
      lamps.cube(ash, t.x, t.y, t.z, 1.06, 0.14, 0.38, -a.yaw)
    }
  }
  // 外侧平台护栏给出口留足车宽
  for (const [x0, z0, x1, z1, y] of [
    [-125, 81, -104, 81, 9],
    [-92, 81, -67, 81, 9],
    [-125, 81, -125, 146, 9],
    [-67, 81, -67, 91, 9],
    [-67, 91, 75, 91, 9],
    [76, 91, 76, 104, 9],
    [76, 118, 76, 157, 9],
    [-69, 157, 76, 157, 9],
    [-69, 146, -69, 157, 9],
    [-69, 146, -125, 146, 9],
    [6, -145, 51, -145, 22],
    [6, -118, 51, -118, 22],
    [6, -130, 6, -118, 22],
    [51, -130, 51, -118, 22],
  ]) {
    const a = vec(x0, y, z0),
      b = vec(x1, y, z1),
      n = Math.ceil(a.distanceTo(b) / 3)
    for (let i = 0; i <= n; i++) {
      const p = a.clone().lerp(b, i / n)
      rail.cube(iron, p.x, y + 0.45, p.z, 0.12, 0.95, 0.12)
    }
    for (const h of [0.4, 0.87])
      rail.beam(iron, a.clone().add(vec(0, h)), b.clone().add(vec(0, h)), 0.13, 0.13)
  }
  for (let i = 0; i < 8; i++) {
    mark.cube(0xfaf0d6, 27 + (i - 3.5) * 4.3, 22.015, -126.6, 0.105, 0.024, 6.8)
    if (i < 7) mark.cube(yellow, 27 + (i - 3) * 4.3, 22.07, -123.74, 2.49, 0.14, 0.319)
  }
  mark.cube(0x347767, 27, 22.008, -126.6, 4.1, 0.014, 6.7)
  for (const s of side) mark.cube(yellow, 27, 22.027, -126.6 + s * 3.31, 4.26, 0.016, 0.14)
  for (let i = 0; i < 8; i++) mark.cube(bone, -122 + i * 6, 9.012, 138, 0.119, 0.015, 12)
  mark.cube(0xfff0d5, -98, 9.012, 118, 13, 0.021, 0.3)
  mark.cube(0xffbb22, -98, 9.012, 131, 9, 0.021, 0.16)
  for (const s of side) {
    mark.cube(0x69efcc, -87 + s * 3, 9.017, 107, 0.156, 0.02, 8)
    mark.cube(0x69efcc, -87, 9.017, 107 + s * 4, 6, 0.02, 0.156)
  }
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 20; i++) {
      const { p, yaw } = at(gate + j * 0.48, (i - 9.5) * 0.48, 0.031)
      mark.cube((i + j) % 2 ? 0xe7e7df : 0x181d21, p.x, p.y, p.z, 0.48, 0.028, 0.48, -yaw)
    }
  const arch = at(gate),
    g = group(scene, arch.p.x, arch.p.y, arch.p.z, -arch.yaw)
  const steel = ink(ash)
  for (const s of side) box(g, steel, s * 5.24, 2.79, 0, 0.43, 5.58, 0.41)
  box(g, steel, 0, 5.43, 0, 11.14, 1.25, 0.53)
  label(g, '///  CARLAB   ·   云杉校道', 0, 5.47, 0.273, 8.9, 0.97)
  label(g, '02    山城巡检', 0, 5.47, -0.273, 6, 0.97, PI)
  box(g, light(0x49f4ce), 0, 4.84, 0.275, 10.9, 0.088, 0.05)
  for (let i = 0; i < 4; i++) {
    const x = 15 + 2 * i
    mark.cube(yellow, x, 9.04 + (23 - x) * 0.204, 140, 0.18, 0.05, 6.88)
  }
  for (const s of side) {
    rail.beam(yellow, vec(23, 9.04, 140 + 3.62 * s), vec(12, 11.28, 140 + 3.62 * s), 0.136, 0.131)
    for (let x = 12; x <= 22; x += 2) {
      rail.beam(
        ash,
        vec(x, 9, 140 + 3.45 * s),
        vec(x, 9.01 + (23 - x) * 0.204, 140 + 3.45 * s),
        0.148,
        0.15,
      )
      rail.beam(
        yellow,
        vec(x, 9 + (23 - x) * 0.204, 140 + 3.46 * s),
        vec(x + 1.7, 9, 140 + 3.46 * s),
        0.093,
        0.1,
      )
    }
  }
  mesh(
    scene,
    grid(1, 1, (i, j) => vec(23 - i * 11, 9.018 + i * 2.244, 136.35 + j * 7.3)),
    ink(0x454a52, 0.82, 0, { side: T.DoubleSide }),
  )
  mark.cube(0x498878, -8.5, 9.014, 140, 17, 0.017, 9)
  for (const s of side) mark.cube(bone, -8.5, 9.028, 140 + s * 4.42, 17, 0.012, 0.14)
  rail.flush()
  lamps.flush()
  mark.flush(false)
}
const dash = new T.BoxGeometry()
function depot(scene: T.Scene) {
  const garage = group(scene, -98, 9, 146, PI)
  const b = new Batch(garage),
    concrete = ink(0xe1e0d5, 0.92, 0, { map: grain('concrete') })
  const pane = ink(0x244356, 0.17, 0.38, { envMapIntensity: 1.52 })
  b.cube(ash, 0, 4.46, -9.71, 54, 8.92, 19.3)
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * 8.82
    b.cube(0xb1b1ab, x, 8.95, -9.23, 8.92, 0.29, 21.45)
    b.cube(0xff6310, x, 3.13, 0.014, 8.32, 6.26, 0.29)
    b.cube(0x191f26, x, 6.37, 0.2, 8.37, 0.29, 0.33)
    for (let j = 0; j < 34; j++)
      b.cube(j % 4 === 0 ? 0x853516 : 0xc44811, x, 0.17 + j * 0.18, 0.172, 8.32, 0.021, 0.019)
    for (let j = 0; j < 6; j++) {
      const u = x + (j - 2.5) * 1.322
      b.cube(coal, u, 2.31, 0.2, 1.247, 0.66, 0.09)
      b.cube(0x232d36, u, 2.31, 0.254, 1.094, 0.49, 0.032)
      b.cube(0x786547, u, 2.51, 0.275, 1.1, 0.061, 0.034)
      b.cube(j % 4 === 1 ? 0xd5b878 : 0x364956, u, 7.33, 0.135, 1.188, 1.41, 0.12)
    }
    label(garage, '0' + (i + 1), x, 4.38, 0.189, 2.98, 1.88, 0, '#fa5c11')
    // 北向大门上方的采光窗与锯齿形屋盖
    b.cube(0x353b42, x, 9.07, -9.23, 8.86, 0.19, 21.71)
    for (let j = 0; j < 5; j++) b.cube(0x707276, x, 9.21, -18 + j * 4.16, 8.69, 0.17, 0.121)
    const roof = box(garage, ink(0x5c6264), x, 9.98, -9.29, 9.09, 0.21, 20.43)
    roof.rotation.z = 0.197
    b.cube(0x92a8aa, x + 4.26, 9.88, -9.29, 0.17, 1.45, 19.9)
    b.cube(0xffedcb, x, 8.29, 0.83, 5.8, 0.101, 0.127)
  }
  for (let i = -3; i <= 3; i++) {
    const x = i * 8.82
    b.cube(0xeae7de, x, 4.44, 0.349, 0.689, 8.88, 0.738, 0, concrete)
    box(garage, caution, x, 1.32, 0.731, 0.66, 2.64, 0.081)
    b.cube(coal, x, 3.62, 0.745, 0.48, 0.84, 0.115)
    b.cube(0xffda92, x, 3.62, 0.817, 0.121, 0.58, 0.056)
    b.beam(coal, vec(x, 6.7, 0.61), vec(x, 8.69, 1.79), 0.08)
    for (const s of side) b.cube(0x636668, x + s * 0.375, 3.29, 0.53, 0.065, 6.58, 0.11)
  }
  for (const s of side)
    for (let j = 0; j < 11; j++) {
      b.cube(0xffffff, s * 27.04, 5.83, -1.2 - j * 1.63, 0.14, 3.24, 1.42, 0, pane)
      b.cube(0x919292, s * 27.04, 2.04, -1.2 - j * 1.63, 0.14, 3.89, 1.42)
    }
  label(garage, '///   CARLAB     山 地 试 验 园', 0, 8.25, 1.587, 17.21, 1.46)
  b.flush()
  staticGroup(scene, cones)
  plaza(scene)
}
function campus(scene: T.Scene) {
  const glass = ink(0x46637a, 0.18, 0.38),
    brick = ink(0xd8774f, 0.84, 0, { map: grain('concrete') })
  for (const [x, z, y, yaw, n, txt] of [
    [-168, 26, 16, PI / 2, 6, '智能网联实验中心'],
    [-76, -32, 20, -PI / 2, 6, 'CARLAB   研发楼'],
    [-93, -96, 22, 0, 7, '智能车开发与测试'],
    [42, 175, 9, PI, 9, '06    操控中心'],
    [38, -167, 23, 0, 8, '观江台    P4'],
  ] as const) {
    const g = group(scene, x, y, z, yaw),
      b = new Batch(g),
      w = n * 5.96
    b.cube(ash, 0, -4, 0, w + 1.95, 8, 18)
    b.cube(bone, 0, 6.04, 0, w, 12.08, 15.2)
    for (const s of side)
      for (let k = 0; k < 3; k++) {
        b.cube(0xc7c6b8, 0, k * 4.1, s * 7.84, w + 0.85, 0.3, 1.6)
        for (let i = 0; i < n; i++) {
          const u = (i - (n - 1) / 2) * 5.96
          b.cube(0xffe8d4, u, k * 4.1 + 0.8, s * 7.74, 5.89, 1.44, 0.47, 0, brick)
          b.cube(0xddd9cc, u - 2.91, k * 4.1 + 2, s * 7.97, 0.44, 4.1, 0.99)
          for (let j = -2; j <= 2; j++) {
            b.cube(0xffffff, u + j * 1.045, k * 4.1 + 2.68, s * 7.74, 0.986, 2.22, 0.219, 0, glass)
            b.cube(ash, u + j * 1.045, k * 4.1 + 3.18, s * 7.9, 1.045, 0.055, 0.09)
          }
        }
        for (let j = -3; j <= 3; j++)
          b.cube(0xffffff, s * (w / 2 + 0.04), k * 4.1 + 2.68, j * 1.94, 0.16, 2.29, 1.68, 0, glass)
      }
    b.cube(0xb4b0a3, 0, 12.41, 0, w + 1.86, 0.66, 17.24)
    for (const s of side) {
      b.cube(ash, 0, 12.95, s * 8.11, w + 1.29, 0.32, 0.25)
      for (let i = -4; i <= 4; i++) b.cube(iron, (w / 2) * s, 12.96, i * 1.94, 0.163, 0.44, 0.15)
      for (let j = 0; j < 2; j++) b.cube(iron, (w / 2) * s, 12.88 + j * 0.32, 0, 0.093, 0.086, 15.86)
      b.cube(0x536068, (w / 2) * s + 0.7 * s, 4.3, 0, 1.6, 0.2, 15.3)
      for (let k = -7; k <= 7; k++) b.cube(iron, (w / 2 + 1.44) * s, 4.74, k, 0.083, 0.94, 0.082)
      for (let j = 0; j < 2; j++)
        b.cube(0xa1a49e, (w / 2 + 1.44) * s, 4.65 + j * 0.47, 0, 0.067, 0.073, 15.33)
    }
    for (let i = 0; i < 4; i++)
      b.cube(0x928e81, 0, 0.09 - i * 0.107, 10.1 + i * 0.66, 13.05 + i, 0.22, 0.77)
    for (let i = 0; i < 6; i++) {
      b.cube(0x84847c, i * 4 - 11, 13.28, -3, 2.49, 1.26, 3.16)
      for (let j = 0; j < 5; j++) b.cube(ash, i * 4 - 11, 12.89 + j * 0.196, -1.39, 2.05, 0.098, 0.082)
    }
    b.cube(ash, 0, 4.84, 9, 13, 0.35, 4.57)
    label(g, txt, 0, 5.44, 11.33, 12.77, 1.48)
    for (const s of side) b.cube(iron, s * 5.84, 2.35, 10, 0.31, 4.69, 0.31)
    b.flush()
  }
}
function train(scene: T.Scene) {
  const track = new T.CatmullRomCurve3([
    vec(-202, 46, 285),
    vec(-202, 46, 137),
    vec(-197, 47, 37),
    vec(-204, 48, -106),
    vec(-175, 48, -175),
    vec(-102, 48, -193),
    vec(150, 48, -194),
    vec(285, 50, -122),
  ])
  const length = track.getLength(),
    b = new Batch(scene),
    p = (s: number) => track.getPointAt(Math.max(0, Math.min(1, s / length)))
  const girder = ink(0xb6b5af)
  for (let s = 0; s < length; s += 24) {
    const v = p(s)
    b.cube(0xb8b6ab, v.x, v.y - 24, v.z, 2.47, 46, 2.46)
    b.cube(0x8a8c88, v.x, v.y - 2.23, v.z, 4.28, 1.38, 4.32)
  }
  for (const [h, w, c] of [
    [0, 2.09, 0xbdbbb4],
    [-0.29, 1.14, 0x666966],
    [-1.34, 1.58, 0xb5b6ae],
  ]) {
    for (let i = 0; i < length; i += 4) b.beam(c, p(i).add(vec(0, h)), p(i + 4).add(vec(0, h)), w, w * 0.65)
  }
  b.flush()
  const carriage = new T.Group()
  {
    const g = carriage
    box(g, girder, 0, 2.43, 0, 3.44, 3.6, 14.4, 0.48)
    box(g, ink(0x1c3949, 0.21, 0.31), 0, 2.87, 0, 3.49, 1.58, 14.46, 0.29)
    const stripe = ink(0x2ca892)
    for (const s of side) {
      box(g, stripe, s * 1.74, 1.86, 0, 0.047, 0.39, 13.69)
      for (let j = -4; j <= 4; j++) box(g, girder, s * 1.762, 2.77, j * 1.45, 0.061, 1.67, 0.141)
    }
    box(g, ink(iron), 0, 4.28, 0, 2.05, 0.43, 8.81, 0.135)
    bake(g)
  }
  const cars = Array.from({ length: 6 }, (_, i) => {
    const car = i ? carriage.clone() : carriage
    scene.add(car)
    return car
  })
  return (time: number) =>
    cars.forEach((c, i) => {
      const s = (time * 12 + 226 + i * 15) % length
      c.position.copy(p(s))
      c.lookAt(p(s + 1))
    })
}
export function park(scene: T.Scene) {
  streets(scene)
  bridge(scene)
  depot(scene)
  campus(scene)
  staticGroup(scene, parking)
  return train(scene)
}

// 滨江实训场的排水槽、边缘安全色、科目分区和观测灯杆
function plaza(scene: T.Scene) {
  const b = new Batch(scene),
    poles = new Batch(scene)
  for (const z of [91.65, 156.23]) {
    for (let i = 0; i < 71; i++) {
      const x = -66 + 2 * i
      b.cube(i % 2 ? 0xe46536 : 0xe0d7b9, x, 9.026, z, 1.99, 0.056, 0.62)
      b.cube(0x303235, x, 9.014, z + (z < 100 ? 0.69 : -0.69), 1.986, 0.019, 0.27)
      for (let j = 0; j < 9; j++)
        b.cube(0x696e70, x - 0.88 + 0.218 * j, 9.034, z + (z < 100 ? 0.69 : -0.69), 0.075, 0.021, 0.247)
    }
  }
  for (const x of [-62, -18, 26, 69])
    for (const z of [90.4, 157.7]) {
      poles.beam(iron, vec(x, 7, z), vec(x, 20.9, z), 0.14)
      for (let j = -2; j <= 2; j++)
        for (let k = 0; k < 2; k++) {
          poles.cube(ash, x + j * 0.86, 20.69 + k * 0.56, z, 0.81, 0.51, 0.39)
          poles.cube(
            0xffe7b8,
            x + j * 0.86,
            20.69 + k * 0.56,
            z + (z < 100 ? 0.205 : -0.205),
            0.68,
            0.42,
            0.048,
          )
        }
    }
  for (let i = 0; i < 36; i++) {
    const x = -65 + i * 4
    for (const z of [105.85, 116.15]) b.cube(bone, x, 9.009, z, 3.91, 0.013, 0.145)
    for (const z of [117.3, 153.5]) b.cube(0xe3bb66, x, 9.007, z, 2.41, 0.015, 0.118)
  }
  for (let i = 0; i < 6; i++) {
    const x = 54 - i * 16
    b.cube(0xb18b51, x, 9.012, 102, 0.144, 0.013, 5.12)
    for (let k = 0; k < 9; k++) b.cube(0xa79468, x + 1.77 + 0.49 * k, 9.011, 95.51, 0.175, 0.014, 4.4, 0.54)
  }
  for (let i = 0; i < 4; i++) {
    const x = -39 + i * 27
    for (const z of [95, 124]) {
      b.cube(0xe0dabb, x, 9.024, z, 3.64, 0.017, 0.291)
      for (const s of side) b.cube(0xe0dabb, x - 1.12, 9.024, z + s * 0.479, 1.69, 0.017, 0.236, s * 0.594)
    }
  }
  for (let j = 0; j < 8; j++) {
    b.cube(0xd9d5c4, -118 + j * 1.186, 9.013, 101, 0.524, 0.019, 3.516)
    b.cube(0xd9d5c4, -78 + j * 1.186, 9.013, 101, 0.524, 0.019, 3.516)
    for (let k = 0; k < 5; k++) b.cube(0xc1b088, -123 + k * 0.621, 9.014, 91 + j * 1.27, 0.552, 0.014, 0.32)
  }
  const arrow = canvas(
    512,
    128,
    (c) => {
      c.fillStyle = '#edeee0'
      c.font = 'italic 900 89px Arial'
      c.textAlign = 'center'
      c.fillText('CARLAB', 256, 98)
    },
    false,
  )
  const logo = ink(0xffffff, 0.99, 0, { map: arrow, alphaTest: 0.5 })
  for (let j = 0; j < 3; j++) {
    const o = mesh(scene, new T.PlaneGeometry(14, 3.5), logo, 49 - 44 * j, 9.029, 150, false)
    o.rotation.x = -PI / 2
  }
  for (const [s, name] of [
    [88, '02   云杉校道'],
    [349, '03   施工区'],
    [443, '04   P  观江台'],
    [528, '05   赤梁桥'],
    [766, '06   制动区'],
  ] as const) {
    const { p, yaw } = at(s, 6.26, 2.31)
    label(scene, name, p.x, p.y, p.z, 3.31, 0.91, -yaw, '#174340', '#f9fff3')
    const t = at(s + 0.08, 6.26, 2.31).p
    poles.cube(iron, t.x, t.y - 1.37, t.z, 0.11, 3.75, 0.11, -yaw)
  }
  for (const [x, z, txt] of [
    [-119, 82, '02  巡检  ↑'],
    [57, 91, '06　制动直道'],
    [-24, 156, '07　操控训练'],
    [46, 156, '08　飞跃台'],
  ] as const) {
    const y = z > 100 ? PI : 0
    label(scene, txt, x, 10.761, z, 6.31, 1.357, y)
    for (const k of side) poles.cube(iron, x + k * 2.67, 9.523, z, 0.13, 1.31, 0.129)
  }
  b.flush(false)
  poles.flush()
}
