import * as T from 'three'
import { vec, clamp, mix } from './track'
import { ink, box, mesh, rod, group, line, bake, light, shadow, grid, grain, PI, TAU, label } from './art'

const sides = [-1, 1]
const dark = ink(0x161a22, 0.32, 0.32),
  black = ink(0x07090e, 0.57, 0.16),
  alu = ink(0xaab3b8, 0.27, 0.76)
const windowMat = ink(0x101e2e, 0.112, 0.46, { envMapIntensity: 1.49, side: T.DoubleSide })
const orange = ink(0xff6605, 0.29, 0.28),
  white = light(0xdfffff),
  ruby = ink(0x530712, 0.16, 0.32)
const lens = ink(0x063f81, 0.1, 0.43, { emissive: 0x06192d }),
  rim = ink(0x383b41, 0.29, 0.72)
const matte = ink(0xbfc5c7, 0.36, 0.28)
let rubber: T.Material
function panel(g: T.Group, m: T.Material, points: number[][], z: number, depth = 0.025) {
  const shape = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)))
  const geo = new T.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.009,
    bevelThickness: 0.008,
  })
  return mesh(g, geo, m, 0, 0, z)
}
const ring = (
  g: T.Group,
  m: T.Material,
  x: number,
  y: number,
  z: number,
  r: number,
  t: number,
  axis = 0,
) => {
  const o = mesh(g, new T.TorusGeometry(r, t, 7, 44), m, x, y, z)
  o.rotation.y = axis
  return o
}
function tyre(r: number, wide: number, id: number) {
  const g = new T.Group(),
    outer = wide * 0.5
  if (!rubber) {
    const tex = grain('rubber')
    rubber = ink(0xb7b5b4, 0.84, 0.02, { map: tex, bumpMap: tex, bumpScale: 0.002 })
  }
  const p = [
    [0.65, -0.87],
    [0.77, -1],
    [0.91, -0.99],
    [0.985, -0.86],
    [1, -0.71],
    [1, 0.72],
    [0.98, 0.9],
    [0.92, 0.99],
    [0.78, 1],
    [0.68, 0.95],
    [0.64, 0.84],
  ]
  const skin = new T.LatheGeometry(
    p.map(([a, b]) => new T.Vector2(r * a, b * outer)),
    48,
  )
  mesh(g, skin, rubber).rotation.z = -PI / 2
  for (const u of [-0.46, 0, 0.46]) ring(g, black, outer * u, 0, 0, r * 0.986, 0.009, PI / 2)
  for (const a of [0.73, 0.89]) ring(g, black, outer + 0.001, 0, 0, r * a, 0.006, PI / 2)
  for (let i = 0; i < (id === 1 ? 32 : 44); i++) {
    const a = (TAU * i) / (id === 1 ? 32 : 44),
      h = id === 1 ? 0.035 : 0.009
    for (const s of sides) {
      const o = box(
        g,
        id === 1 ? rubber : black,
        s * outer * 0.61,
        Math.cos(a) * (r - 0.008),
        Math.sin(a) * (r - 0.008),
        wide * 0.39,
        h,
        id === 1 ? 0.06 : 0.011,
      )
      o.rotation.set(a, s * 0.3, 0)
    }
  }
  const shaft = (m: T.Material, a: number, b: number, d: number) => rod(g, m, vec(a), vec(b), d, 36)
  shaft(dark, -outer * 0.94, outer * 0.45, r * 0.69)
  shaft(alu, outer * 0.5, outer * 0.57, r * 0.55)
  shaft(black, outer * 0.58, outer * 0.6, r * 0.32)
  box(g, orange, outer * 0.66, 0, -0.188, 0.04, r * 0.55, 0.088, 0.014)
  ring(g, alu, outer * 0.96, 0, 0, r * 0.66, 0.018, PI / 2)
  ring(g, rim, outer * 0.9, 0, 0, r * 0.62, 0.023, PI / 2)
  for (let i = 0; i < 10; i++) {
    const a = (i * TAU) / 10
    const arm = box(
      g,
      rim,
      outer * 0.86,
      r * 0.394 * Math.cos(a),
      r * 0.394 * Math.sin(a),
      0.046,
      r * 0.52,
      id === 2 ? 0.074 : 0.046,
    )
    arm.rotation.set(a + (i % 2 ? -0.14 : 0.13), 0, -0.12)
    if (i % 2 === 0)
      rod(
        g,
        alu,
        vec(outer * 0.97, 0.067 * Math.cos(a), 0.067 * Math.sin(a)),
        vec(outer * 1.13, 0.067 * Math.cos(a), 0.067 * Math.sin(a)),
        0.012,
        6,
      )
  }
  shaft(dark, 0.058, outer * 1.02, 0.098)
  shaft(orange, outer * 1.02, outer * 1.04, 0.059)
  shaft(black, outer * 1.04, outer * 1.14, 0.038)
  ring(g, orange, outer * 0.99, 0, 0, 0.102, 0.012, PI / 2)
  bake(g)
  return g
}
function buildCar(id: number, simple: boolean) {
  const root = new T.Group(),
    body = group(root),
    chassis = group(body),
    cabin = group(body)
  const rally = id === 1,
    fast = id === 2,
    R = rally ? 0.504 : fast ? 0.43 : 0.462
  const paint = simple
    ? matte
    : ink([0xf5f5ed, 0xffad08, 0x1047b9][id], 0.235, 0.34, { envMapIntensity: 1.13 })
  const trim = simple ? dark : fast ? alu : orange
  const lamps = light(0xff341c),
    hot = fast ? 0.91 : rally ? 1.08 : 1
  const H = (h: number) => h * hot
  // 用纵向连续截面构成前舱、肩线及两侧翼子板
  const width = (z: number) => 1.03 - 0.11 * Math.pow(z / 2.14, 6) - 0.08 * Math.pow(z / 2.14, 22)
  const crown = (z: number) =>
    H(1.13 + 0.024 * z - 0.17 * Math.pow(Math.max(0, -z / 2.14), 3) - 0.055 * (z / 2.14) ** 8)
  const deck = (x: number, z: number) =>
    crown(z) - 0.047 * x * x + 0.056 * Math.exp(-((Math.abs(z) - 1.32) ** 2) / 0.24) * Math.pow(x, 4)
  const arch = (z: number) => Math.abs(Math.abs(z) - 1.32)
  const well = (z: number) =>
    arch(z) < R + 0.09 ? R + Math.sqrt(Math.max(0, (R + 0.09) ** 2 - arch(z) ** 2)) : H(0.29)
  const wid = (z: number, t: number) => width(z) + 0.015 * Math.sin(t * PI) - 0.056 * t ** 4
  const cross = (u: number, z: number, h = 0) => vec(u * width(z), deck(u, z) + h, z)
  const surface = (
    a: T.Group,
    m: T.Material,
    u: number,
    v: number,
    f: (i: number, j: number) => T.Vector3,
    rev = false,
  ) => mesh(a, grid(u, v, f, 1, 1, rev), m)
  surface(chassis, paint, 24, 80, (i, j) => cross(i / 12 - 1, (4.28 * j) / 80 - 2.14), true)
  if (!fast && !rally && !simple)
    surface(chassis, orange, 4, 50, (i, j) => cross((i - 2) * 0.086, (4.28 * j) / 50 - 2.14, 0.004), true)
  for (const s of sides) {
    surface(
      chassis,
      paint,
      14,
      180,
      (i, j) => {
        const z = (4.28 * j) / 180 - 2.14,
          t = i / 14
        return vec(s * wid(z, t), mix(deck(1, z), well(z), t), z)
      },
      s === 1,
    )
    for (const k of sides) {
      const fender = (i: number, j: number) => {
        const a = mix(-0.31, PI + 0.31, j / 48),
          r = R + 0.064 + i * 0.017
        return vec(
          s * (1.076 + 0.018 * Math.sin((i * PI) / 4)),
          R + Math.sin(a) * r,
          k * 1.32 + Math.cos(a) * r,
        )
      }
      const f = fast ? alu : rally ? dark : paint
      surface(chassis, f, 4, 48, fender, s > 0)
      for (const i of [0, 4])
        surface(
          chassis,
          i ? f : black,
          1,
          48,
          (u, j) => {
            const p = fender(i, j)
            if (u) p.x = s * (i ? 0.907 : 0.715)
            return p
          },
          (i === 4) === (s === 1),
        )
      if (!simple)
        for (let n = 2; n <= 46; n += 6) {
          const p = fender(2, n)
          rod(chassis, dark, p, p.clone().add(vec(0.013 * s)), 0.015, 7)
        }
      line(
        chassis,
        dark,
        Array.from({ length: 25 }, (_, n) => fender(0, n * 2)),
        0.013,
      )
    }
    const sill = box(chassis, dark, s * 1.006, H(0.366), 0, 0.135, 0.257, 1.43, 0.046)
    sill.rotation.z = -s * 0.12
    box(chassis, trim, s * 1.041, H(0.249), 0, 0.107, 0.073, 1.51, 0.022)
    if (!simple) {
      label(
        chassis,
        '0' + (id + 1),
        s * 1.056,
        H(0.759),
        0.1,
        0.85,
        H(0.61),
        (s * PI) / 2,
        'transparent',
        fast ? '#eff7ff' : '#10141b',
      )
      line(
        chassis,
        dark,
        [vec(1.015 * s, H(0.42), -0.718), vec(1.052 * s, H(0.871), -0.72), vec(1.03 * s, H(1.07), -0.79)],
        0.007,
      )
      line(
        chassis,
        dark,
        Array.from({ length: 15 }, (_, i) => cross(s * (0.66 + i * 0.004), -2.117 + i * 0.074, 0.006)),
        0.007,
      )
      box(chassis, dark, s * 1.044, H(0.96), 0.557, 0.025, 0.05, 0.21, 0.01)
    }
  }
  box(chassis, black, 0, H(0.45), 0, 1.56, 0.56, 3.99, 0.12)
  // 悬浮式深色风挡，车顶向后收窄
  const start = fast ? -0.99 : -1.21,
    end = fast ? 1.51 : 1.79
  function canopy(a: number, t: number) {
    const z = mix(start, end, t),
      shape = Math.max(0, Math.sin(PI * t)) ** 0.78
    const sideslope = Math.pow(Math.abs(a), 5)
    const ht = (rally ? 0.61 : fast ? 0.435 : 0.591) * shape
    return vec(
      a * (0.932 - 0.121 * shape + 0.041 * sideslope),
      deck(a, z) + 0.008 + ht * (1 - 0.975 * sideslope),
      z,
    )
  }
  surface(cabin, windowMat, 48, 54, (i, j) => canopy(i / 24 - 1, j / 54), true)
  for (const s of sides) {
    const edge = Array.from({ length: 41 }, (_, j) => canopy(s, j / 40))
    line(cabin, dark, edge, 0.026)
    line(
      cabin,
      dark,
      Array.from({ length: 25 }, (_, j) => canopy(0.785 * s, j / 24)),
      0.019,
    )
    surface(
      cabin,
      fast ? alu : trim,
      12,
      10,
      (i, j) => {
        const a = (0.61 + (0.39 * i) / 12) * s,
          p = canopy(a, (fast ? 0.72 : 0.654) + (j * 0.156) / 10 + (i * 0.06) / 12)
        return p.add(vec(s * 0.024, 0.019))
      },
      s > 0,
    )
    if (!simple) {
      line(
        cabin,
        dark,
        Array.from({ length: 8 }, (_, j) =>
          canopy(s * (0.695 + (0.303 * j) / 7), 0.487 + j * 0.004).add(vec(0.007 * s, 0.007)),
        ),
        0.014,
      )
      box(chassis, dark, s, 0.99 * hot, -0.61, 0.15, 0.087, 0.16, 0.04)
    }
  }
  if (rally)
    for (const s of sides)
      line(
        cabin,
        dark,
        [
          vec(0.6 * s, 1.69, -0.3),
          vec(0.6 * s, 1.87, 0.21),
          vec(0.6 * s, 1.84, 0.99),
          vec(0.6 * s, 1.65, 1.32),
        ],
        0.033,
      )
  for (const k of sides) {
    const face = group(body, 0, 0, 2.127 * k, k === 1 ? 0 : PI)
    face.scale.y = hot
    const front = k < 0
    box(face, paint, 0, 0.64, -0.113, 1.75, front ? 0.6 : 0.759, 0.227, 0.083)
    box(face, paint, 0, front ? 0.864 : 0.924, -0.135, 1.696, front ? 0.104 : 0.207, 0.246, 0.051)
    box(face, black, 0, 0.389, 0.005, 1.885, 0.384, 0.24, 0.077)
    if (!front)
      panel(
        face,
        rim,
        [
          [-0.92, 0.29],
          [-0.763, 0.602],
          [0.763, 0.602],
          [0.92, 0.29],
          [0.752, 0.224],
          [0.546, 0.36],
          [-0.546, 0.36],
          [-0.752, 0.224],
        ],
        0.121,
        0.014,
      )
    box(face, dark, 0, 0.198, 0.044, 1.77, 0.13, 0.195, 0.034)
    box(face, trim, 0, 0.164, 0.076, 1.83, 0.053, 0.19, 0.012)
    if (front) {
      if (!fast && !rally && !simple) box(face, orange, 0, 0.938, 0.009, 0.306, 0.038, 0.018)
      panel(
        face,
        dark,
        [
          [-0.95, 0.208],
          [-0.74, 0.595],
          [-0.43, 0.662],
          [0.43, 0.662],
          [0.74, 0.595],
          [0.95, 0.208],
        ],
        0.103,
      )
      panel(
        face,
        black,
        [
          [-0.84, 0.253],
          [-0.69, 0.564],
          [0.69, 0.564],
          [0.84, 0.253],
        ],
        0.14,
      )
      for (let i = 0; i < 5; i++)
        box(face, rim, 0, 0.279 + i * 0.059, 0.176, 1.49 - i * 0.057, 0.015, 0.023)
      for (let i = -9; i <= 9; i++) box(face, rim, i * 0.072, 0.411, 0.175, 0.01, 0.29, 0.019)
      box(face, dark, 0, 0.404, 0.199, 0.59, 0.233, 0.072, 0.028)
      panel(
        face,
        dark,
        [
          [-0.336, 0.793],
          [-0.218, 0.98],
          [0.218, 0.98],
          [0.336, 0.793],
          [0.21, 0.624],
          [-0.21, 0.624],
        ],
        0.062,
      )
      for (const s of sides) {
        const outline = [
          [0.24, 0.883],
          [0.925, 0.998],
          [0.848, 0.741],
          [0.67, 0.656],
          [0.29, 0.698],
        ]
        panel(
          face,
          dark,
          outline.map(([x, y]) => [s * x, y]),
          0.026,
        )
        panel(
          face,
          black,
          outline.map(([x, y]) => [s * (x * 0.93 + 0.04), y * 0.8 + 0.166]),
          0.055,
        )
        panel(
          face,
          white,
          [
            [0.346, 0.803],
            [0.848, 0.89],
            [0.777, 0.807],
            [0.442, 0.755],
          ].map(([x, y]) => [s * x, y]),
          0.085,
          0.011,
        )
        line(face, white, [vec(s * 0.39, 0.805, 0.105), vec(s * 0.79, 0.867, 0.105)], 0.009)
      }
    } else {
      panel(
        face,
        dark,
        [
          [-0.94, 0.908],
          [-0.795, 1.042],
          [0.795, 1.042],
          [0.94, 0.908],
          [0.796, 0.69],
          [0.593, 0.667],
          [-0.593, 0.667],
          [-0.796, 0.69],
        ],
        0.039,
      )
      for (const s of sides) {
        const verts = [
          [0.106, 0.844],
          [0.655, 0.96],
          [0.779, 0.931],
          [0.852, 0.879],
          [0.755, 0.797],
          [0.485, 0.798],
          [0.106, 0.844],
        ]
        panel(
          face,
          ruby,
          verts.map(([x, y]) => [s * x, y]),
          0.073,
          0.021,
        )
        line(
          face,
          lamps,
          verts.map(([x, y]) => vec(s * x, y, 0.104)),
          0.013,
        )
        line(
          face,
          lamps,
          [vec(s * 0.22, 0.853, 0.104), vec(s * 0.695, 0.877, 0.104), vec(s * 0.782, 0.87, 0.104)],
          0.01,
        )
        box(face, lamps, s * 0.71, 0.263, 0.137, 0.148, 0.026, 0.019)
        ring(face, alu, s * 0.579, 0.46, 0.152, 0.054, 0.008)
        rod(face, black, vec(s * 0.579, 0.46, 0.121), vec(s * 0.579, 0.46, 0.158), 0.044)
      }
      for (let i = -3; i <= 3; i++)
        box(face, dark, i * 0.138, 0.228, 0.168, 0.029, 0.177, 0.16, 0.01).rotation.x = -0.33
      ring(face, orange, 0, 0.147, 0.255, 0.057, 0.013)
      if (fast) {
        for (const s of sides)
          box(face, black, s * 0.647, 1.17, -0.152, 0.04, 0.24, 0.129).rotation.x = 0.22
        box(face, dark, 0, 1.294, -0.117, 2.05, 0.056, 0.28, 0.017).rotation.x = -0.12
      }
    }
    for (const [i, m] of [dark, rim, black, lens].entries())
      rod(
        face,
        m,
        vec(0, 0.84, 0.093 + i * 0.02),
        vec(0, 0.84, 0.128 + i * 0.02),
        [0.153, 0.123, 0.107, 0.065][i],
        30,
      )
    rod(face, white, vec(0.018, 0.872, 0.19), vec(0.018, 0.872, 0.193), 0.01)
    bake(face)
  }
  bake(chassis)
  bake(cabin)
  const wheel = simple ? null : tyre(R, rally ? 0.43 : 0.361, id)
  for (const s of sides)
    for (const k of sides) {
      const turn = group(root, s * 0.911, R, k * 1.32),
        spin = group(turn)
      if (wheel) {
        const w = wheel.clone()
        w.rotation.y = s < 0 ? PI : 0
        spin.add(w)
      } else {
        rod(spin, dark, vec(-0.188), vec(0.188), R, 20)
        rod(spin, rim, vec(s * 0.186), vec(s * 0.199), R * 0.66, 16)
      }
    }
  shadow(root, 0, 0.031, 0, 3.13, 5.99)
  return { root, lamps, radius: R }
}

// Wheels, body roll and brake lights are per car. The traffic, parked and ghost
// cars can safely share all vertex buffers and non-animated materials.
let traffic: ReturnType<typeof buildCar> | undefined
export function carModel(id: number, simple = false) {
  const shared = simple && id === 0
  const source = shared ? (traffic ??= buildCar(id, true)) : buildCar(id, simple)
  const root = shared ? source.root.clone() : source.root
  const lamps = shared ? source.lamps.clone() : source.lamps
  if (shared)
    root.traverse((o) => {
      if (o instanceof T.Mesh && o.material === source.lamps) o.material = lamps
    })
  const body = root.children[0],
    contact = root.children.at(-1)!
  const wheels: { turn: T.Group; spin: T.Group; k: number; s: number }[] = []
  for (const turn of root.children.slice(1, -1) as T.Group[])
    wheels.push({
      turn,
      spin: turn.children[0] as T.Group,
      k: Math.sign(turn.position.z),
      s: Math.sign(turn.position.x),
    })
  return {
    root,
    body,
    update: (steer: number, dist: number, stop: boolean, acc: number, lat: number, air: number) => {
      for (const { turn, spin, k, s } of wheels) {
        turn.rotation.y =
          k < 0 ? -Math.atan(Math.tan(steer) / (1 - ((s * 0.91) / 2.64) * Math.tan(steer))) : 0
        spin.rotation.x = -dist / source.radius
      }
      lamps.color.set(stop ? 0xff7255 : 0xff2c18)
      body.rotation.x = clamp(acc * 0.0018, -0.034, 0.024)
      body.rotation.z = clamp(lat * 0.004, -0.047, 0.047)
      contact.visible = air < 0.05
    },
  }
}
