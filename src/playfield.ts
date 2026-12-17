import * as T from 'three'
import { Batch, mesh, group, grid, label, box, canvas, ink } from './art'
import { spot } from './circuit'
import {
  inside,
  innerLength,
  halfB,
  driftStart,
  driftEnd,
  speedLine,
  releaseLine,
  signAt,
  type Faces,
} from './challenge'

const mint = 0x27efd0,
  orange = 0xff913a,
  violet = 0xbf99ff,
  dark = 0x12283b,
  gold = 0xffcb45
export function playfield(port: T.Group, asphalt: T.Material, stone: T.Material) {
  const b = new Batch(port),
    paint = new Batch(port)
  const ribbon = (
    a: number,
    end: number,
    left: number,
    right: number,
    h: number,
    material: T.Material,
    point = inside,
  ) => {
    const n = Math.ceil(end - a)
    mesh(
      port,
      grid(
        1,
        n,
        (i, j) => point(a + ((end - a) * j) / n, i ? right : left, h).p,
        (right - left) / 10,
        n / 10,
      ),
      material,
      0,
      0,
      0,
      false,
    )
  }
  ribbon(0, innerLength, -halfB, halfB, 0.008, asphalt)
  for (let i = 30; i < 106; i += 18) {
    const { p, yaw } = inside(i)
    b.cube(0x98a4aa, p.x, p.y / 2 - 1, p.z, 2.6, p.y - 1.7, 2.7, -yaw)
    b.cube(0xc4c7bc, p.x, p.y - 1.43, p.z, 7.72, 0.7, 2.66, -yaw)
  }
  for (const side of [-1, 1]) {
    const a = side < 0 ? 8 : 24,
      end = side < 0 ? 116 : 101,
      d = side * halfB
    ribbon(a, end, d, d + side * 0.48, 0, stone)
    mesh(
      port,
      grid(1, end - a, (i, j) => inside(j + a, d + side * 0.48, -1.5 * i).p, 1, (end - a) / 8),
      stone,
    )
    for (let m = a; m < end; m += 3) {
      const pt = (s: number, h: number) => inside(Math.min(s, end), d + 0.17 * side, h).p
      b.beam(dark, pt(m, -0.2), pt(m, 1.18), 0.16)
      for (const h of [0.43, 0.76, 1.08])
        b.beam(h === 1.08 ? orange : 0xaab5b6, pt(m, h), pt(m + 3, h), 0.135)
      if (!(m % 2)) b.beam(0xffffff, pt(m, 1.14), pt(m + 0.65, 1.14), 0.149)
    }
    const trace = (start: number, end: number, d: number, color: number, point = spot) => {
      for (let i = start; i < end; i += 2)
        paint.beam(color, point(i, d, 0.041).p, point(Math.min(i + 2, end), d, 0.041).p, 0.27, 0.035)
    }
    trace(side < 0 ? 392 : 372, side < 0 ? 501 : 527, side * 4.62, mint)
    trace(a, end, side * 3.34, orange, inside)
    trace(speedLine, releaseLine, side * 4.61, gold)
    trace(driftStart, driftEnd, side * 4.64, violet)
    for (let i = driftStart; i < driftEnd; i += 4) {
      b.beam(
        i % 8 === 1 ? violet : 0xf8f5ed,
        spot(i, side * 5.77, 1.16).p,
        spot(i + 2, side * 5.77, 1.16).p,
        0.15,
      )
    }
  }
  for (let i = 4; i < innerLength - 5; i += 5)
    paint.beam(0xfdf6da, inside(i, 0, 0.049).p, inside(i + 2, 0, 0.049).p, 0.135, 0.035)
  function arch(m: number, text: string, color: number, point = spot, width = 5.68) {
    const head = point(m, 0, 5.61)
    for (const side of [-1, 1]) {
      const post = (h: number) => point(m, side * width, h).p
      b.beam(dark, post(0), post(6.32), 0.24)
      b.beam(color, post(1.4), post(4.74), 0.255)
    }
    b.cube(dark, head.p.x, head.p.y, head.p.z, width * 2 + 0.38, 1.31, 0.34, -head.yaw)
    const p = point(m - 0.21, 0, 5.62).p
    label(port, text, p.x, p.y, p.z, 2 * width - 0.12, 1.13, -head.yaw, '#0b1f32', '#' + color.toString(16))
    paint.beam(color, point(m, -width, 0.041).p, point(m, width, 0.041).p, 0.25, 0.041)
  }
  arch(speedLine, '▸　测速开始　 /　 LIMIT', gold)
  arch(releaseLine, '✓　解除限速　 /　 END', mint)
  arch(364, '↖　B  捷径　   /  　A  外环　↗', 0xf5fbff)
  arch(450, 'A　 /　 外环高架', mint)
  arch(innerLength * 0.5, 'B　 /　 捷径', orange, inside, halfB + 0.08)
  paint.beam(mint, spot(530, -5.6, 0.06).p, spot(530, 5.6, 0.06).p, 0.34, 0.042)
  arch(driftStart, '滨江　 /　 DRIFT　↰', violet)
  for (const m of [939, 948, 957, 966, 975, 984, 993, 1002, 1011]) {
    const p = spot(m, 5.9, 1.9)
    label(port, '❮❮', p.p.x, p.p.y, p.p.z, 1.93, 0.89, -p.yaw - 0.38, '#522491', '#ffffff')
  }
  b.flush()
  paint.flush(false)
}

export const kinds = ['30', '50', 'left', 'right'] as const
export function buildSigns(scene: T.Scene) {
  const root = group(scene)
  root.visible = false
  const maps = kinds.map((name, i) =>
    canvas(
      512,
      512,
      (c) => {
        c.translate(256, 256)
        function disc(r: number, col: string) {
          c.fillStyle = col
          c.beginPath()
          c.arc(0, 0, r, 0, Math.PI * 2)
          c.fill()
        }
        disc(255, '#ffffff')
        if (i < 2) {
          disc(249, '#ed0c1c')
          disc(207, '#ffffff')
          c.fillStyle = '#050505'
          c.textAlign = 'center'
          c.font = '900 296px Arial'
          c.fillText(name, 0, 103, 381)
        } else {
          disc(239, '#055adb')
          if (i === 2) c.scale(-1, 1)
          c.fillStyle = '#ffffff'
          c.beginPath()
          c.moveTo(-178, -46)
          for (const [x, y] of [
            [20, -46],
            [20, -138],
            [179, 0],
            [20, 138],
            [20, 46],
            [-178, 46],
          ])
            c.lineTo(x, y)
          c.closePath()
          c.fill()
        }
      },
      false,
    ),
  )
  const steel = ink(0x344d5b),
    radius = 2
  const signs = [false, true].map((dir) => {
    const frame = group(root)
    for (const side of [-1, 1]) box(frame, steel, 5.8 * side, 3.4, 0, 0.21, 6.8, 0.21)
    box(frame, steel, 0, 5.1, -0.22, 11.7, 0.34, 0.29)
    box(frame, steel, 0, 6.62, -0.22, 11.7, 0.16, 0.22)
    const plate = mesh(
      frame,
      new T.CircleGeometry(radius, 64),
      new T.MeshBasicMaterial({ map: maps[dir ? 2 : 0], toneMapped: false }),
      0,
      4.68,
      0,
      false,
      false,
    )
    mesh(
      frame,
      new T.CircleGeometry(radius + 0.045, 64),
      new T.MeshBasicMaterial({ color: dark, side: T.DoubleSide }),
      0,
      4.68,
      -0.067,
      false,
    )
    return { frame, plate, dir }
  })
  return {
    set(f?: Faces, blank = false) {
      root.visible = !!f
      if (f)
        for (const { frame, plate, dir } of signs) {
          const q = spot(signAt(dir, f))
          frame.position.copy(q.p)
          frame.rotation.y = -q.yaw
          frame.visible = !blank
          ;(plate.material as T.MeshBasicMaterial).map =
            maps[dir ? (f.side === 1 ? 3 : 2) : f.speed === 30 ? 0 : 1]
        }
    },
    box(dir: boolean, camera: T.PerspectiveCamera) {
      const { plate } = signs[+dir]
      const pts = plate.geometry.attributes.position
      const xx: number[] = [],
        yy: number[] = []
      for (let i = 0; i < pts.count; i++) {
        const p = new T.Vector3().fromBufferAttribute(pts, i).applyMatrix4(plate.matrixWorld).project(camera)
        if (p.z > 1 || p.z < -1) continue
        xx.push((p.x + 1) * 112)
        yy.push((1 - p.y) * 63)
      }
      const x = Math.max(0, Math.floor(Math.min(...xx))),
        y = Math.max(0, Math.floor(Math.min(...yy)))
      const w = Math.min(224, Math.ceil(Math.max(...xx))) - x,
        h = Math.min(126, Math.ceil(Math.max(...yy))) - y
      return w > 0 && h > 0 ? [x, y, w, h] : null
    },
  }
}
