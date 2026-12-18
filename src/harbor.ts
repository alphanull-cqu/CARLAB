import { playfield } from './playfield'
import * as T from 'three'
import { Batch, mesh, group, label, grain, ink, grid, canvas, box, light, PI } from './art'
import { random, vec, angle } from './track'
import { spot, lapLength as length, gates } from './circuit'

const dark = 0x203442,
  amber = 0xff951e,
  ivory = 0xece8d8,
  steel = 0x87969e,
  teal = 0x078985
function layer(scene: T.Object3D) {
  const port = group(scene),
    build = new Batch(port),
    paint = new Batch(port)
  return {
    port,
    build,
    paint,
    finish() {
      build.flush()
      paint.flush(false)
    },
  }
}
function trees(port: T.Group, rand: ReturnType<typeof random>) {
  const green = new Batch(port, 145)
  const leaf = new T.IcosahedronGeometry(1, 1),
    clump = new T.IcosahedronGeometry(1, 0)
  const tree = (x: number, h: number, z: number, k: number) => {
    green.cube(0x514839, x, h + k * 0.34, z, k * 0.09, k * 0.73, k * 0.09)
    const tint = [0x31563b, 0x476939, 0x627d36, 0x397152, 0x68834a][Math.floor(rand(0, 5))]
    green.add(leaf, tint, vec(x, h + k * 0.82, z), vec(k * 0.39, k * 0.55, k * 0.38), rand(0, PI))
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4,
        r = 0.25 * k
      green.add(
        clump,
        tint,
        vec(x + Math.sin(a) * r, h + rand(0.66, 1.17) * k, z + Math.cos(a) * r),
        vec(0.23 * k, rand(0.19, 0.36) * k, 0.24 * k),
        rand(0, PI),
      )
    }
  }
  return { tree, green }
}

// The quay, stacks, control tower, hills and boats exist only once. Keep the
// random stream at the split so that both layouts match their original scenery.
export function harbor(scene: T.Scene) {
  const { port, build, paint, finish } = layer(scene)
  const rand = random(4183)
  const roadMap = grain('road'),
    concrete = grain('concrete')
  const asphalt = ink(0xe7e8ec, 0.86, 0.03, {
    map: roadMap,
    bumpMap: roadMap,
    bumpScale: 0.012,
    side: T.DoubleSide,
  })
  const stone = ink(0xc3c9c4, 0.91, 0, { map: concrete, side: T.DoubleSide })
  // Quay platforms with a central basin and exposed viaducts.
  for (const [x, z, w, h] of [
    [0, 92, 384, 82],
    [0, -101, 399, 80],
    [-170, 5, 63, 219],
    [169, 7, 36, 210],
    [-62, 3, 158, 101],
  ]) {
    build.cube(0x747d7a, x, 2.9, z, w, 5.68, h)
    mesh(
      port,
      grid(1, 1, (i, j) => vec(x + (i - 0.5) * w, 5.76, z + (0.5 - j) * h), w / 12, h / 12),
      stone,
    )
  }
  build.cube(0x626a70, 0, 5.85, 109, 364, 1.95, 47)
  mesh(
    port,
    grid(1, 1, (i, j) => vec(i ? 182 : -182, 6.84, j ? 85.6 : 132.6), 32, 4),
    stone,
  )
  build.cube(0x828483, -164, 5.81, 12, 31, 1.86, 149)
  for (let x = -188; x < 192; x += 6) {
    build.cube(dark, x, 3.53, 133.35, 1.1, 5.12, 0.82)
    for (let j = 0; j < 4; j++) paint.cube(j % 2 ? dark : amber, x + j * 1.5, 5.51, 133.12, 1.5, 0.51, 0.39)
  }
  const palette = [0xbe4935, 0x0f7981, 0x267392, 0xe4b53b, 0xf3f0e1, 0x365772, 0xc56b40]
  function stacks(x: number, z: number, n: number, rows: number) {
    for (let i = 0; i < n; i++)
      for (let j = 0; j < rows; j++) {
        const count = Math.floor(rand(1, 5))
        for (let level = 0; level < count; level++) {
          const u = x + i * 13,
            v = z + j * 3.45,
            y = 7.08 + 2.73 * level,
            c = palette[Math.floor(rand(0, palette.length))]
          build.cube(c, u, y, v, 12.3, 2.64, 2.74)
          for (const sign of [-1, 1]) {
            for (const a of [-1, 1]) build.cube(dark, u + sign * 6.16, y, v + a * 1.35, 0.1, 2.7, 0.1)
            build.cube(dark, u, y + 1.29, v + sign * 1.375, 12.3, 0.09, 0.09)
            if (j === 0 || j === rows - 1)
              for (let b = -5.9; b < 6; b += 0.51)
                build.cube(c, u + b, y, v + sign * 1.385, 0.085, 2.44, 0.09)
          }
        }
      }
  }
  stacks(-115, 59, 6, 7)
  stacks(58, 59, 6, 7)
  stacks(-116, -121, 18, 5)
  stacks(-106, -32, 9, 3)
  for (const [x, z] of [
    [-20, 71],
    [-34, -8],
    [-85, 6],
  ]) {
    build.cube(0xe4e5df, x, 12, z, 51, 12.6, 21)
    build.cube(teal, x, 18.4, z, 52, 0.62, 22)
    for (let i = -5; i <= 5; i++) {
      build.cube(dark, x + i * 4.5, 14.71, z + 10.56, 4.15, 2.39, 0.29)
      build.cube(0x698e9d, x + i * 4.5, 14.89, z + 10.75, 3.89, 1.8, 0.18)
      build.cube(steel, x + i * 4.5, 9.23, z + 10.57, 4.03, 5.74, 0.31)
      build.cube(amber, x + i * 4.5, 12.08, z + 10.81, 4.24, 0.36, 0.14)
    }
    label(port, 'JIALING   /   智能汽车联合试验中心', x, 17.14, z + 10.89, 32, 1.82, 0, '#083947')
  }
  // Control tower and observation deck
  const tower = group(port, 21, 5.88, 69)
  box(tower, stone, 0, 11, 0, 9, 22, 8)
  for (const side of [-1, 1]) box(tower, ink(teal), side * 4.62, 10, 1, 1.3, 21, 6)
  box(tower, ink(ivory), 0, 22, 0, 19, 0.8, 14)
  box(tower, ink(0x194353, 0.21, 0.42), 0, 25, 0, 17, 5.44, 12)
  box(tower, ink(dark), 0, 28, 0, 20, 0.8, 14)
  for (let i = -4; i <= 4; i++) box(tower, ink(steel), i * 1.91, 25, 6, 0.16, 5.5, 0.19)
  label(tower, '///  RACE CONTROL', 0, 21, 7.14, 18, 1.62)
  build.cube(steel, 23, 39, 69, 0.19, 14, 0.19)
  const windows = canvas(256, 512, (c) => {
    c.fillStyle = '#b2b7b9'
    c.fillRect(0, 0, 256, 512)
    for (let y = 6; y < 512; y += 16)
      for (let x = 2; x < 256; x += 16) {
        c.fillStyle = rand() < 0.73 ? '#547383' : '#8299a3'
        c.fillRect(x, y, 13, 11)
      }
  })
  const facade = ink(0xffffff, 0.6, 0.12, { map: windows })
  // Screen the towers with a continuous terraced bank. The moving water stops at its foot.
  const bank = (a: number) => 268 + 21 * Math.sin(4 * a) + 12 * Math.sin(9 * a)
  mesh(
    port,
    grid(
      220,
      28,
      (i, j) => {
        const a = (i * 2 * PI) / 220,
          r = bank(a) + j * 9
        const y =
          Math.min(5, j * 2.3 - 2) +
          Math.min(1, j / 7) * (4 + Math.sin(8 * a) * 2) +
          Math.max(0, j - 12) * (2.4 + 1.16 * Math.sin(6 * a))
        return vec(Math.sin(a) * r, y, Math.cos(a) * r)
      },
      90,
      15,
    ),
    ink(0x92a77b, 0.97, 0, { map: grain('moss'), side: T.DoubleSide }),
    0,
    0,
    0,
    false,
  )
  const { green, tree } = trees(port, rand)
  for (let j = 0; j < 560; j++) {
    const a = ((j + rand(0, 1)) * PI * 2) / 560,
      r = bank(a) + rand(20, 47)
    tree(r * Math.sin(a), 5, r * Math.cos(a), rand(6, 16))
  }
  for (let j = 0; j < 128; j++) {
    const a = (j * PI * 2) / 128,
      next = ((j + 1) * PI * 2) / 128,
      f = (t: number, y: number) => vec(Math.sin(t) * (bank(t) + 12), y, Math.cos(t) * (bank(t) + 12))
    build.beam(0x6a7370, f(a, 1.35), f(next, 1.35), 6.3, 6.6)
    build.beam(0xb8b6a7, f(a, 4.67), f(next, 4.67), 6.5, 0.45)
  }
  green.flush()
  const seed = rand.snapshot()
  for (const z of [41, -60, -139])
    for (let x = -121; x < 140; x += 8) {
      if (z === 41 && x > 14) break
      paint.cube(0xf4c66e, x, 5.81, z, 5.17, 0.025, 0.18)
    }
  for (let i = 0; i < 19; i++) {
    const x = -126 + i * 14
    build.cube(0x38565b, x, 7.3, 132.4, 13.9, 1.25, 0.18)
    paint.cube(i % 3 === 0 ? amber : ivory, x, 8, 132.4, 13.9, 0.14, 0.21)
    if (i % 2 === 0)
      label(
        port,
        i % 4 === 0 ? '///   CARLAB' : 'JIALING   /   嘉陵杯',
        x,
        7.41,
        132.23,
        7.8,
        0.93,
        PI,
        '#153944',
      )
  }
  mesh(
    port,
    grid(
      240,
      16,
      (i, j) => {
        const a = (i / 240) * 2 * PI,
          r = 458 + j * 15
        return vec(
          Math.sin(a) * r,
          (j / 16) *
            (168 + 49 * Math.sin(a * 7) + 32 * Math.cos(15 * a) + 14 * Math.sin(a * 29 + j * 0.23)) -
            5,
          Math.cos(a) * r,
        )
      },
      25,
      5,
    ),
    ink(0x688170, 0.92, 0, { side: T.DoubleSide, map: grain('moss') }),
    0,
    0,
    0,
    false,
  )
  for (const [x, z] of [
    [-91, 206],
    [130, 222],
    [64, -214],
  ]) {
    // A flared bow and two-tone hull keep the boats legible from the pit lane.
    const hull = (i: number, h: number, beam: number) => {
      const u = (2 * i * PI) / 64,
        l = Math.cos(u),
        bow = Math.max(0, l)
      return vec(
        x + 46 * Math.sign(l) * Math.abs(l) ** 0.48,
        h,
        z + beam * (1 - 0.19 * bow) * Math.sign(Math.sin(u)) * Math.abs(Math.sin(u)) ** 0.5,
      )
    }
    for (const [y0, y1, w0, w1, color] of [
      [-2, 1.2, 6.9, 8.05, 0x9b3727],
      [1.2, 4.9, 8.05, 8.32, dark],
      [4.9, 5.12, 8.32, 8.35, ivory],
      [5.12, 5.14, 8.35, 0, steel],
    ]) {
      mesh(
        port,
        grid(64, 1, (i, j) => (j ? hull(i, y1, w1) : hull(i, y0, w0))),
        ink(color, 0.72, 0.15, { side: T.DoubleSide }),
      )
    }
    build.cube(ivory, x - 31, 9.25, z, 11, 8.4, 12.5)
    build.cube(dark, x - 31, 12.65, z, 11.4, 1.8, 13.1)
    build.cube(ivory, x - 31, 13.71, z, 12.4, 0.47, 14)
    for (const side of [-1, 1]) {
      for (let k = -4; k <= 4; k++) {
        build.cube(ivory, x - 31 + 1.25 * k, 12.65, z + side * 6.59, 0.16, 1.8, 0.13)
        if (k % 2 === 0) build.cube(teal, x - 31 + 1.1 * k, 9.6, z + side * 6.29, 0.69, 0.81, 0.16)
      }
      for (let k = -26; k < 36; k += 4) build.cube(ivory, x + k, 5.67, z + side * 7, 0.065, 1.03, 0.065)
      build.cube(ivory, x + 4, 6.22, z + side * 7, 60, 0.064, 0.073)
      build.cube(amber, x + 1, 3.58, z + 8.36 * side, 46, 0.18, 0.1)
    }
    build.cube(dark, x - 32, 17.4, z, 0.35, 7.38, 0.35)
    for (let j = 0; j < 3; j++) build.cube(ivory, x - 32, 16 + 1.7 * j, z, 4.5 - j, 0.17, 0.15)
    build.cube(amber, x - 39, 9.2, z, 3.7, 8.24, 4.79)
    build.cube(steel, x - 39, 13.35, z, 3.72, 1.2, 4.81)
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 3; j++) {
        const h = 1 + ((i + j) % 2)
        for (let k = 0; k < h; k++) {
          const tint = palette[(i + j * 3 + k * 2) % 7]
          build.cube(tint, x - 18 + i * 12, 6.66 + k * 3.1, z + j * 3.9 - 3.9, 11.45, 2.98, 3.73)
          if (j !== 1)
            for (let u = -5; u < 6; u++)
              build.cube(tint, x - 18 + i * 12 + u, 6.66 + k * 3.1, z + (j - 1) * 5.8, 0.12, 2.8, 0.08)
        }
      }
  }
  // Public access viaduct behind the west quay and signal buoys on the shipping channel.
  for (let i = 0; i < 8; i++) {
    const x = -195 - i * 14
    build.cube(0x969895, x, 5.1, 21, 14, 1.4, 10)
    build.cube(steel, x, 5.84, 21, 14, 0.15, 9)
    build.cube(steel, x, 1.5, 21, 2, 6.6, 5)
    paint.cube(ivory, x, 5.94, 21, 7, 0.04, 0.14)
    for (const sign of [-1, 1]) build.cube(steel, x, 6.28, 21 + sign * 4.81, 14, 0.97, 0.19)
  }
  for (let j = 0; j < 11; j++) {
    const x = -173 + j * 34
    build.cube(0xd35126, x, 0.4, 165, 1.7, 0.83, 1.7)
    build.beam(amber, vec(x, 0.4, 165), vec(x, 3, 165), 0.24)
    build.cube(ivory, x, 2.81, 165, 0.56, 0.58, 0.56)
  }
  finish()

  const courses = new Map<boolean, T.Group>()
  return (visible: boolean, duel: boolean) => {
    port.visible = visible
    if (!visible) return
    if (!courses.has(duel)) courses.set(duel, course(port, duel, seed, facade, asphalt, stone))
    for (const [key, obj] of courses) obj.visible = key === duel
  }
}

function course(
  parent: T.Group,
  duel: boolean,
  seed: number,
  facade: T.Material,
  asphalt: T.Material,
  stone: T.Material,
) {
  const { port, build, paint, finish } = layer(parent)
  const rand = random(seed)
  const lime = ink(0xf9f9f0, 0.8, 0, { emissive: 0x3f413d, side: T.DoubleSide })
  const blue = ink(0x197f85, 0.75, 0, { side: T.DoubleSide })
  const deck = (a: number, b: number, h: number, m: T.Material, start = 0, end = length) => {
    const n = Math.ceil(end - start)
    mesh(
      port,
      grid(1, n, (x, z) => spot(start + z, x ? b : a, h).p, (b - a) / 10, n / 10),
      m,
      0,
      0,
      0,
      false,
    )
  }
  deck(-5.75, 5.75, 0, asphalt)
  for (const side of [-1, 1]) {
    const near = side * 5.65
    const pieces = duel
      ? side > 0
        ? [[0, length]]
        : [
            [0, 366],
            [392, 501],
            [531, length],
          ]
      : side > 0
        ? [
            [0, 26],
            [205, length],
          ]
        : [[0, length]]
    if (!duel) deck(side * 5.05, side * 5.28, 0.019, lime)
    for (const [from, to] of pieces) {
      if (duel) deck(side * 5.05, side * 5.28, 0.019, lime, from, to)
      deck(near, near + side * 1.05, -0.024, stone, from, to)
      deck(near, near + side * 0.87, 0.013, blue, from, to)
      mesh(
        port,
        grid(1, to - from, (i, j) => spot(j + from, side * 6.7, -i * 1.7).p, 1, (to - from) / 8),
        stone,
      )
      for (let s = from; s < to; s += 3) {
        const pt = (d: number, z: number, h: number) => spot(Math.min(s + z, to), d * side, h).p
        const p = pt(5.81, 0, 0.6)
        build.cube(steel, p.x, p.y, p.z, 0.145, 1.22, 0.16, -spot(s).yaw)
        for (const h of [0.41, 0.79, 1.12])
          build.beam(h > 0.9 ? dark : steel, pt(5.81, 0, h), pt(5.81, 3, h), 0.12, 0.105)
        if (s % 2 === 0) paint.beam(ivory, pt(5.67, 0, 0.02), pt(5.67, 1.5, 0.02), 0.63, 0.028)
        if ((s - from) % 9 === 0) {
          const u = pt(5.77, 0, 1.21)
          paint.cube(amber, u.x, u.y, u.z, 0.16, 0.16, 0.26, -spot(s).yaw)
        }
        if ((s - from) % 21 === 0) {
          const turn = angle(spot(s + 12).yaw - spot(s - 3).yaw)
          if (turn * side < -0.31 && !(duel && s >= 385 && s < 399)) {
            const m = pt(6.03, 0, 1.87)
            label(
              port,
              side > 0 ? '❮❮❮' : '❯❯❯',
              m.x,
              m.y,
              m.z,
              2.42,
              0.9,
              -spot(s).yaw - side * 0.26,
              '#0d2834',
              '#fdba32',
            )
          }
        }
      }
    }
  }
  for (let s = 0; s < length; s += 6) {
    paint.beam(0xe1e1da, spot(s, 0, 0.03).p, spot(s + 2.35, 0, 0.03).p, 0.115, 0.115)
    const { p, yaw } = spot(s)
    if (s % 18 === 0 && p.y > 7.2) {
      build.cube(0x73808b, p.x, p.y * 0.5 - 0.9, p.z, 3.6, p.y - 1.65, 2.5, -yaw)
      build.cube(0xbec5c3, p.x, p.y - 1.89, p.z, 11, 0.87, 2.9, -yaw)
      for (const q of [-1, 1]) build.beam(0xbbc0b8, spot(s, 0, -6.4).p, spot(s, q * 4.8, -2).p, 0.86, 1.89)
    }
    if (s % 30 === 0) {
      const side = s % 60 === 0 || s < 220 ? -1 : 1
      if ((duel && s >= 360 && s <= 540 && side < 0) || (s > 507 && s < 550) || (s > 696 && s < 780))
        continue
      const a = spot(s, 6.14 * side).p,
        t = spot(s, 6.14 * side, 8.4).p,
        e = spot(s, 3.47 * side, 9.2).p
      build.beam(dark, a, t, 0.091)
      build.beam(dark, t, e, 0.08)
      build.cube(ivory, e.x, e.y, e.z, 1.7, 0.11, 0.42, -yaw)
    }
  }
  if (duel) playfield(port, asphalt, stone, build, paint)
  else {
    // Pit entry and return lane share the same footprint as the collision surface.
    mesh(
      port,
      grid(1, 1, (i, j) => vec(i ? 100 : -79, 6.982, j ? 109 : 131), 18, 2.2),
      asphalt,
    )
    for (const z of [122.4, 127.6]) paint.cube(0x0af8c1, 16, 7.024, z, 12, 0.03, 0.21)
    for (const x of [10, 22]) paint.cube(0x0af8c1, x, 7.024, 125, 0.21, 0.03, 5.2)
    for (let x = -76; x <= 98; x += 4) {
      paint.cube(ivory, x, 7, 129.7, 3.4, 0.032, 0.15)
      if (x < -25 || x > 49) paint.cube(0xffb42c, x, 7, 124.8, 1.85, 0.026, 0.18)
    }
    for (const [x, title] of [
      [-41, 'PIT IN　↗'],
      [16, 'P 01　 /　2 s'],
      [64, '↖　OUT'],
    ] as const) {
      label(port, title, x, 9.72, 130.52, 6.1, 1.29, PI, '#063c45', '#64ffe4')
      build.cube(dark, x, 8.55, 130.75, 0.16, 3.13, 0.22)
    }
  }
  for (let i = 0; i < 16; i++)
    for (let j = 0; j < 2; j++)
      paint.cube((i + j) % 2 ? ivory : dark, -105 + j * 0.63, 7.024, 107.25 + i * 0.63, 0.63, 0.028, 0.63)
  for (const [n, s] of [0, ...gates.slice(0, 3)].entries()) {
    const head = spot(s, 0, 6.17)
    for (const side of [-1, 1]) {
      build.beam(dark, spot(s, 5.55 * side).p, spot(s, 5.55 * side, 6.95).p, 0.44, 0.52)
      build.beam(amber, spot(s, 5.55 * side, 2.65).p, spot(s, 5.55 * side, 4.76).p, 0.455, 0.54)
    }
    const h = head.p
    build.cube(dark, h.x, h.y, h.z, 11.79, 1.66, 0.86, -head.yaw)
    const u = spot(s - 0.444, 0, 6.17).p
    label(
      port,
      [
        '///　嘉陵智港　 JIALING CUP',
        'S1　 /　 江岸高架',
        'S2　 /　 峡湾弯道',
        duel ? 'S3　 /　 滨江折返' : 'S3　 /　 制动测试区',
      ][n],
      u.x,
      u.y,
      u.z,
      10.55,
      1.16,
      -head.yaw,
      '#062030',
      '#e7fbff',
    )
    const g = spot(s - 0.49, 0, 5.49).p
    box(port, light(n ? 0x2bf8d0 : 0xff8a33), g.x, g.y, g.z, 11, 0.073, 0.05).rotation.y = -head.yaw
  }
  // Bent legs, portal truss, rails, trolley and suspended spreader.
  function crane(x: number, z: number, scale: number) {
    const p = (u: number, h: number, v: number) => vec(x + u * scale, 5.8 + h * scale, z + v * scale)
    const rust = 0xd65325,
      red = 0xff6b29
    const hook = duel && z < 0 ? 6.5 : 17.5
    for (const side of [-1, 1]) {
      for (const v of [-10, 10]) {
        build.beam(dark, p(side * 8, 0.65, v - 5), p(side * 8, 0.65, v + 5), 1.3, 1.33)
        build.beam(rust, p(side * 8, 1, v), p(side * 4.8, 26, 1), 1.59, 1.45)
        build.beam(red, p(side * 7, 9, v * 0.69), p(side * 5.2, 19, -v * 0.28), 0.34, 0.46)
      }
      build.beam(red, p(side * 4.8, 24, -18), p(side * 4.8, 24, 48), 1.7, 1.81)
      build.beam(red, p(side * 4.8, 26, -5), p(side * 4.8, 43, 3), 0.87, 0.94)
      build.beam(rust, p(side * 4.8, 26, 11), p(side * 4.8, 43, 3), 0.83, 0.96)
      for (const v of [-17, 24, 46]) build.beam(dark, p(side * 4.8, 43, 3), p(side * 4.8, 25, v), 0.09)
      for (let t = -16; t < 47; t += 3)
        build.beam(ivory, p(side * 4.8, 25.19, t), p(side * 4.8, 25.19, t + 3), 0.12, 0.13)
      for (const k of [hook - 1.5, hook + 1.5])
        build.beam(steel, p(side * 2.75, 24, k), p(side * 2.75, 16, k), 0.052)
    }
    for (let j = -17; j < 48; j += 5) build.beam(red, p(-4.8, 24, j), p(4.8, 24, j), 0.56, 0.52)
    build.beam(red, p(-4.8, 42.6, 3), p(4.8, 42.6, 3), 1.2, 1.2)
    build.beam(amber, p(-3.4, 16, hook), p(3.4, 16, hook), 1.08, 3.76)
    build.beam(ivory, p(-5, 21.38, -12), p(5, 21.38, -12), 4.2, 7.6)
    const top = p(0, 21.62, -8)
    label(port, 'ALPHANULL', top.x, top.y, top.z, 8 * scale, 1.91 * scale, 0, '#f0e8d8', '#142638')
  }
  crane(-71, 68, 0.98)
  crane(88, 67, 1.11)
  crane(-88, -130, 1.2)
  crane(102, -130, 1.18)
  const { green, tree } = trees(port, rand)
  for (let i = 0; i < 51; i++) {
    const x = i * 6 - 150
    // The raised planters must end before the two bends, including the canopy clearance.
    if (duel && (x < -126 || x > 132)) continue
    tree(x, 5.65, rand(87, 90), rand(3.4, 6.45))
    if (i % 3 === 0) {
      build.cube(ivory, x, 7, 98, 16, 0.54, 2.4)
      build.cube(0x435b38, x, 7.54, 98, 15.82, 0.91, 2.15)
      tree(x + 2, 7.25, 98, rand(4.2, 6.9))
    }
  }
  for (const x of [-178, -149]) {
    for (let z = -71; z < 62; z += 6) if (x < -169 || z > -50) tree(x, 5.65, z, rand(4.9, 9))
  }
  for (let i = 0; i < 40; i++) tree(rand(-135, 10), 5.65, rand(27, 49), rand(3.2, 7.4))
  green.flush()
  for (let i = 0; i < 76; i++) {
    const t = (i * PI * 2) / 76,
      r = rand(335, 461),
      h = rand(29, 129),
      x = r * Math.sin(t),
      z = r * Math.cos(t)
    const w = rand(15, 32),
      d = rand(14, 30)
    build.cube(0x59717a, x, 6.45, z, w + 3.4, 16, d + 3.4)
    build.cube(i % 4 === 0 ? 0x8fb4bb : 0xd5dad7, x, h * 0.5, z, w, h, d, 0, facade)
    for (let k = 16; k < h; k += 24) build.cube(0x708287, x, k, z, w + 0.46, 1.08, d + 0.46)
    build.cube(0x768587, x, h + 0.2, z, w + 0.2, 1, d + 0.28)
    build.cube(steel, x, h, z, 11, 4, 10)
    if (i % 4 === 1)
      for (const side of [-1, 1])
        build.cube(ivory, x + w * side * 0.43, h * 0.5, z, w * 0.09, h + 6, d + 1.55)
    if (i % 6 === 2) {
      build.cube(teal, x, h - 3, z, w + 0.77, 2.17, d + 0.77)
      build.cube(steel, x, h + 9, z, 0.78, 18, 0.78)
    }
  }
  finish()
  return port
}
