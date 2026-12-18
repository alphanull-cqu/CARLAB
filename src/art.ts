import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { vec, random } from './track'
export const PI = Math.PI,
  TAU = PI * 2
export const rng = random(9173)
export const ink = (
  color: T.ColorRepresentation,
  roughness = 0.78,
  metalness = 0,
  props: T.MeshStandardMaterialParameters = {},
) => new T.MeshStandardMaterial({ color, roughness, metalness, ...props })
export const light = (color: T.ColorRepresentation) =>
  new T.MeshBasicMaterial({ color, toneMapped: false, side: T.DoubleSide })
export function group(parent: T.Object3D, x = 0, y = 0, z = 0, ry = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  g.rotation.y = ry
  parent.add(g)
  return g
}
export function mesh(
  g: T.Object3D,
  geo: T.BufferGeometry,
  m: T.Material,
  x = 0,
  y = 0,
  z = 0,
  cast = true,
  receive = true,
) {
  const o = new T.Mesh(geo, m)
  o.position.set(x, y, z)
  o.castShadow = cast
  o.receiveShadow = receive
  g.add(o)
  return o
}
export const box = (
  g: T.Object3D,
  m: T.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  l: number,
  r = 0,
) => mesh(g, r ? new RoundedBoxGeometry(w, h, l, 2, r) : new T.BoxGeometry(w, h, l), m, x, y, z)
export function rod(g: T.Object3D, m: T.Material, a: T.Vector3, b: T.Vector3, r: number, n = 12, top = r) {
  const mid = a.clone().lerp(b, 0.5)
  const o = mesh(g, new T.CylinderGeometry(top, r, a.distanceTo(b), n), m, mid.x, mid.y, mid.z)
  o.quaternion.setFromUnitVectors(vec(0, 1, 0), b.clone().sub(a).normalize())
  return o
}
export function line(g: T.Object3D, m: T.Material, pts: T.Vector3[], r = 0.012, n = 6) {
  return mesh(g, new T.TubeGeometry(new T.CatmullRomCurve3(pts), Math.max(pts.length * 2, 12), r, n), m)
}
export function grid(
  u: number,
  v: number,
  f: (i: number, j: number) => T.Vector3,
  repeatU = 1,
  repeatV = 1,
  rev = false,
) {
  // Fill GPU-ready arrays directly. Keep the winding and normal accumulation order.
  const width = Math.floor(u) + 1,
    height = Math.floor(v) + 1,
    count = width * height
  const p = new Float32Array(count * 3),
    t = new Float32Array(count * 2)
  const Index = count > 65535 ? Uint32Array : Uint16Array
  const idx = new Index((width - 1) * (height - 1) * 6)
  let k = 0
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const a = j * width + i
      f(i, j).toArray(p, a * 3)
      t[a * 2] = (i / u) * repeatU
      t[a * 2 + 1] = (j / v) * repeatV
      if (!i || !j) continue
      const b = a - 1,
        c = a - width,
        d = c - 1
      idx[k++] = a
      idx[k++] = rev ? c : b
      idx[k++] = rev ? b : c
      idx[k++] = b
      idx[k++] = rev ? c : d
      idx[k++] = rev ? d : c
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(p, 3))
  geo.setAttribute('uv', new T.BufferAttribute(t, 2))
  geo.setIndex(new T.BufferAttribute(idx, 1))
  geo.computeVertexNormals()
  return geo
}
export function canvas(
  w: number,
  h: number,
  draw: (c: CanvasRenderingContext2D, w: number, h: number) => void,
  repeat = true,
) {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  draw(el.getContext('2d')!, w, h)
  const map = new T.CanvasTexture(el)
  map.anisotropy = 4
  if (repeat) map.wrapS = map.wrapT = T.RepeatWrapping
  map.colorSpace = T.SRGBColorSpace
  return map
}
type Surface = 'road' | 'concrete' | 'moss' | 'steel' | 'rubber'
const surfaces = new Map<Surface, T.CanvasTexture>()
export function grain(kind: Surface) {
  const cached = surfaces.get(kind)
  if (cached) return cached
  const size = kind === 'road' ? 1024 : 512
  const texture = canvas(size, size, (c, w, h) => {
    const img = c.createImageData(w, h),
      a = img.data
    const base = {
      road: [78, 79, 83],
      concrete: [173, 169, 158],
      moss: [89, 105, 54],
      steel: [199, 189, 176],
      rubber: [42, 42, 44],
    }[kind]
    const rand = random(193),
      mult = kind === 'moss' ? 2.2 : kind === 'steel' ? 0.58 : kind === 'road' ? 0.71 : 1
    const noise = new Float32Array(w * h)
    for (let n = 4; n <= w; n *= 2) {
      const g = new Float32Array(n * n),
        k = n / w
      for (let i = 0; i < g.length; i++) g[i] = rand(-1, 1)
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = (x * k) | 0,
            j = (y * k) | 0,
            ix = (i + 1) % n,
            jy = (j + 1) % n,
            tx = x * k - i,
            ty = y * k - j
          noise[x + w * y] +=
            ((g[i + n * j] * (1 - tx) + g[ix + n * j] * tx) * (1 - ty) +
              (g[i + n * jy] * (1 - tx) + g[ix + n * jy] * tx) * ty) *
            (n <= 32 ? 6 : 11)
        }
    }
    for (let i = 0; i < w * h; i++) {
      const b = (noise[i] + rand(-20, 20) + (rand() < 0.05 ? rand(-44, 49) : 0)) * mult
      for (let j = 0; j < 3; j++) a[i * 4 + j] = base[j] + b
      a[i * 4 + 3] = 255
    }
    c.putImageData(img, 0, 0)
    if (kind === 'road') {
      for (let i = 0; i < 1100; i++) {
        c.fillStyle = 'rgba(12,13,17,.06)'
        c.fillRect(rand(0, w), rand(0, h), rand(0.3, 2.1), rand(7, 170))
      }
      for (let i = 0; i < 22; i++) {
        c.strokeStyle = 'rgba(12,12,13,.32)'
        c.lineWidth = rand(0.5, 2)
        let x = rand(0, w),
          y = rand(0, h)
        c.beginPath()
        c.moveTo(x, y)
        for (let j = 0; j < 13; j++) c.lineTo((x += rand(-10, 10)), (y += rand(0, 10)))
        c.stroke()
      }
    }
    if (kind === 'concrete') {
      for (let y = 0; y < h; y += 64)
        for (let x = -((y / 64) % 2) * 64; x < w; x += 128) {
          c.fillStyle = '#383b3688'
          c.fillRect(x, y, 128, 2)
          c.fillRect(x, y, 2, 64)
          c.fillStyle = '#ffffff47'
          c.fillRect(x + 2, y + 2, 126, 2)
          c.fillStyle = 'rgba(41,33,29,' + rand(0.01, 0.25) + ')'
          c.fillRect(x + 2, y + 4, 126, 60)
        }
    }
  })
  surfaces.set(kind, texture)
  return texture
}
const signs = new Map<string, T.Material>()
export function label(
  g: T.Object3D,
  txt: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  ry = 0,
  bg = '#151f29',
  fg = '#fff9e7',
) {
  const key = txt + bg + fg
  if (!signs.has(key)) {
    const map = canvas(
      Math.min(1536, Math.ceil((180 * w) / h)),
      180,
      (c, a, b) => {
        c.fillStyle = bg
        c.fillRect(0, 0, a, b)
        c.fillStyle = fg
        c.textAlign = 'center'
        c.textBaseline = 'middle'
        c.font = 'italic 1000 130px "Arial Black", "Microsoft YaHei",sans-serif'
        c.fillText(txt, a / 2, 96, a * 0.92)
      },
      false,
    )
    signs.set(
      key,
      ink(0xffffff, 0.52, 0.06, {
        map,
        transparent: bg === 'transparent',
        alphaTest: 0.35,
        emissiveMap: map,
        emissive: 0x474747,
      }),
    )
  }
  const o = mesh(g, new T.PlaneGeometry(w, h), signs.get(key)!, x, y, z, false)
  o.rotation.y = ry
  return o
}
const unit = new T.BoxGeometry(1, 1, 1),
  pole = new T.CylinderGeometry(1, 1, 1, 8)
const instanceMaterial = ink(0xffffff, 0.74, 0.09)
const up = vec(0, 1, 0)
export class Batch {
  sets = new Map<string, { geo: T.BufferGeometry; mat: T.Material; ms: T.Matrix4[]; tints: T.Color[] }>()
  constructor(
    public parent: T.Object3D,
    public cell = 120,
  ) {}
  add(
    geo: T.BufferGeometry,
    color: T.ColorRepresentation,
    p: T.Vector3,
    scale: T.Vector3,
    rot: number | T.Quaternion = 0,
    mat: T.Material = instanceMaterial,
  ) {
    const k = [Math.round(p.x / this.cell), Math.round(p.z / this.cell), geo.uuid, mat.uuid].join(':')
    if (!this.sets.has(k)) this.sets.set(k, { geo, mat, ms: [], tints: [] })
    const set = this.sets.get(k)!
    set.ms.push(
      new T.Matrix4().compose(
        p,
        typeof rot === 'number' ? new T.Quaternion().setFromAxisAngle(up, rot) : rot,
        scale,
      ),
    )
    set.tints.push(new T.Color(color))
  }
  cube(
    c: T.ColorRepresentation,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
    r = 0,
    m?: T.Material,
  ) {
    this.add(unit, c, vec(x, y, z), vec(w, h, l), r, m)
  }
  beam(c: T.ColorRepresentation, a: T.Vector3, b: T.Vector3, w: number, d = 0, m?: T.Material) {
    const dir = b.clone().sub(a)
    this.add(
      d ? unit : pole,
      c,
      a.clone().lerp(b, 0.5),
      vec(w, dir.length(), d || w),
      new T.Quaternion().setFromUnitVectors(up, dir.normalize()),
      m,
    )
  }
  flush(shadow = true, receive = true) {
    for (const { geo, mat, ms, tints } of this.sets.values()) {
      const o = new T.InstancedMesh(geo, mat, ms.length)
      ms.forEach((m, i) => {
        o.setMatrixAt(i, m)
        o.setColorAt(i, tints[i])
      })
      o.castShadow = shadow
      o.receiveShadow = receive
      this.parent.add(o)
    }
    this.sets.clear()
  }
}
// 将同一刚体内的网格按表面合并，保留悬挂、转向和旋转结点
export function bake(g: T.Object3D) {
  const groups = new Map<T.Material, T.BufferGeometry[]>()
  for (const o of [...g.children]) {
    if (!(o instanceof T.Mesh) || o instanceof T.InstancedMesh || Array.isArray(o.material)) continue
    o.updateMatrix()
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
    geo.applyMatrix4(o.matrix)
    if (!groups.has(o.material)) groups.set(o.material, [])
    groups.get(o.material)!.push(geo)
    g.remove(o)
  }
  for (const [m, geos] of groups) mesh(g, mergeGeometries(geos), m, 0, 0, 0, !m.transparent)
}
const shadowMat = new T.MeshBasicMaterial({
  transparent: true,
  depthWrite: false,
  opacity: 0.86,
  color: 0x100e18,
})
export function shadow(g: T.Object3D, x: number, y: number, z: number, w: number, l: number) {
  if (!shadowMat.map)
    shadowMat.map = canvas(
      128,
      128,
      (c, w, h) => {
        c.fillStyle = 'white'
        c.filter = 'blur(8px)'
        c.fillRect(18, 16, w - 36, h - 32)
      },
      false,
    )
  const o = mesh(g, new T.PlaneGeometry(w, l), shadowMat, x, y, z, false, false)
  o.rotation.x = -PI / 2
  return o
}
