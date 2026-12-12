import * as T from 'three'
import { clamp, random, smooth, vec, roadInfo } from './track'
import type { createView, Pose } from './view'

// Each cloud is a view-facing particle. Several frequencies of noise soften the outline.
function plumeTexture(seed: number, glow = false) {
  const n = 128,
    rand = random(seed),
    data = new Uint8Array(n * n * 4)
  const grid = Float32Array.from({ length: 128 * 128 }, () => rand())
  const get = (x: number, y: number) => grid[(x & 127) + 128 * (y & 127)]
  function noise(x: number, y: number) {
    const u = Math.floor(x),
      v = Math.floor(y)
    const i = smooth(x - u, 0, 1),
      j = smooth(y - v, 0, 1)
    return (
      (get(u, v) * (1 - i) + get(u + 1, v) * i) * (1 - j) +
      (get(u, v + 1) * (1 - i) + get(u + 1, v + 1) * i) * j
    )
  }
  for (let y = 0, k = 0; y < n; y++)
    for (let x = 0; x < n; x++, k += 4) {
      const d = Math.hypot(x - 63.5, y - 63.5) / 64
      const f = glow
        ? 0.5
        : noise(x / 22, y / 22) * 0.48 +
          noise(x / 11, y / 11) * 0.29 +
          noise(x / 5, y / 5) * 0.15 +
          noise(x / 2, y / 2) * 0.08
      const value = glow ? 255 : clamp(255 * (0.3 + 1.05 * f + 0.22 * (1 - d)), 0, 255)
      data[k] = data[k + 1] = data[k + 2] = value
      data[k + 3] =
        255 *
        (glow
          ? Math.pow(Math.max(0, 1 - d), 3)
          : smooth(1 - d + (f - 0.5) * 0.92, 0.07, 0.5) * smooth(1 - d, 0, 0.18))
    }
  const tex = new T.DataTexture(data, n, n)
  tex.colorSpace = T.SRGBColorSpace
  tex.magFilter = tex.minFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}

export function explosion(view: ReturnType<typeof createView>, p: Pose, ignite: () => void) {
  const root = new T.Group(),
    rand = random(61017)
  root.name = 'KeyboardTimeout'
  root.position.set(p.x, p.y, p.z)
  view.scene.add(root)
  const clouds = [plumeTexture(23), plumeTexture(3109), plumeTexture(131)],
    glow = plumeTexture(5, true)
  const mats: T.Material[] = [],
    shapes: T.BufferGeometry[] = []
  const addSprite = (tex: T.Texture, order: number, light = false) => {
    const mat = new T.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: light ? T.AdditiveBlending : T.NormalBlending,
      fog: false,
    })
    mats.push(mat)
    const s = new T.Sprite(mat)
    s.renderOrder = order
    root.add(s)
    return s
  }
  const flash = addSprite(glow, 9, true)
  flash.position.y = 1.15
  flash.material.color.setHex(0xffdeb2)
  const flecks = Array.from({ length: 68 }, (_, i) => {
    const smoke = i < 25,
      loop = i % 2 === 0
    const sprite = addSprite(clouds[i % 3], smoke ? 1 : 3)
    return {
      sprite,
      smoke,
      loop,
      dir: rand(0, 6.28),
      spin: rand(-1, 1),
      t0: rand(0, smoke ? 0.52 : 0.31),
      life: smoke ? rand(1.8, 3.6) : rand(0.52, 1.19),
      rise: rand(0.6, 1.28),
      radius: rand(0.25, 1.18),
    }
  })
  const plane = new T.PlaneGeometry(1, 1),
    ring = new T.RingGeometry(0.948, 1, 80)
  const scorchMat = new T.MeshBasicMaterial({
    map: glow,
    transparent: true,
    opacity: 1,
    color: 0x130f0c,
    depthWrite: false,
  })
  const waveMat = new T.MeshBasicMaterial({
    transparent: true,
    color: 0xffc48c,
    depthWrite: false,
    toneMapped: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
  })
  const scorch = new T.Mesh(plane, scorchMat),
    wave = new T.Mesh(ring, waveMat)
  for (const obj of [wave, scorch]) {
    obj.rotation.x = -Math.PI / 2
    obj.position.y = 0.06
    root.add(obj)
  }
  const sparks = new T.BufferGeometry(),
    positions = new Float32Array(6 * 155)
  sparks.setAttribute('position', new T.BufferAttribute(positions, 3))
  const paint = new T.LineBasicMaterial({
    color: 0xffdb81,
    toneMapped: false,
    transparent: true,
    depthWrite: false,
  })
  const streaks = new T.LineSegments(sparks, paint)
  streaks.frustumCulled = false
  streaks.renderOrder = 6
  root.add(streaks)
  const trails = Array.from({ length: 155 }, () => {
    const a = rand(0, 6.28),
      v = rand(3, 17)
    return {
      vx: v * Math.sin(a),
      vz: v * Math.cos(a),
      vy: rand(-1.8, 13),
      birth: rand(0, 0.24),
      life: rand(0.35, 1.26),
    }
  })
  const block = new T.BoxGeometry(1, 1, 1),
    tire = new T.TorusGeometry(0.28, 0.113, 8, 24)
  const dark = new T.MeshStandardMaterial({ color: 0x27211d, roughness: 0.94 }),
    metal = new T.MeshStandardMaterial({ color: 0x625650, metalness: 0.4, roughness: 0.56 })
  shapes.push(plane, ring, sparks, block, tire)
  mats.push(scorchMat, waveMat, paint, dark, metal)
  const heat = new T.MeshBasicMaterial({
    transparent: true,
    map: glow,
    opacity: 0.5,
    blending: T.AdditiveBlending,
    depthWrite: false,
    color: 0xff6814,
    toneMapped: false,
  })
  mats.push(heat)
  const reflection = new T.Mesh(plane, heat)
  reflection.position.y = 0.07
  reflection.rotation.x = -Math.PI / 2
  reflection.scale.setScalar(8)
  reflection.renderOrder = 1
  root.add(reflection)
  const pieces = Array.from({ length: 29 }, (_, i) => {
    const wheel = i < 3
    const obj = new T.Mesh(wheel ? tire : block, wheel || i % 3 ? dark : metal)
    if (!wheel) obj.scale.set(rand(0.08, 0.65), rand(0.02, 0.08), rand(0.08, 0.41))
    obj.rotation.order = 'YXZ'
    obj.castShadow = true
    root.add(obj)
    const a = rand(0, Math.PI * 2),
      v = rand(1.3, 5.6)
    return {
      obj,
      spin: rand(4, 13),
      vx: v * Math.cos(a),
      vz: v * Math.sin(a),
      vy: rand(2, 8),
      landing: wheel ? 0.117 : obj.scale.y * 0.5 + 0.006,
    }
  })
  const orange = new T.Color(0xff6607),
    red = new T.Color(0xa3290e),
    yellow = new T.Color(0xfff5a0)
  const smokeA = new T.Color(0x221f22),
    smokeB = new T.Color(0x706960)
  const { cam, renderer, scene } = view
  let fired = false,
    age = 0
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  // Select the side once so the pull-back never cuts through the garage wall.
  const reverseShot =
    p.z + Math.max(Math.cos(p.yaw - 0.63), Math.cos(p.yaw - 0.51)) * 12.1 > 144.5 && p.x < -69
  function frame(delta: number) {
    age += delta
    const t = age - 0.31
    if (t >= 0 && !fired) {
      fired = true
      ignite()
    }
    root.visible = t >= 0
    view.setCarVisible(t < 0.08)
    if (t >= 0) {
      flash.scale.setScalar(8 + 8 * smooth(t, 0, 0.2))
      flash.material.opacity = (reduced ? 0.27 : 1.0) * (1 - smooth(t, 0.09, 0.67))
      wave.scale.setScalar(0.45 + 7.8 * (1 - Math.exp(-6 * t)))
      waveMat.opacity = 0.7 * (1 - smooth(t, 0.04, 0.49))
      scorch.scale.setScalar(11 * smooth(t, 0, 0.42))
      heat.opacity = 0.52 + 0.08 * Math.sin(t * 11) + 0.06 * Math.sin(t * 24) + 0.35 * (1 - smooth(t, 0, 0.8))
      for (const q of flecks) {
        const { sprite: s, smoke, life } = q
        const a = t - q.t0
        s.visible = a >= 0 && (a < life || q.loop)
        if (!s.visible) continue
        const burst = a < life,
          u = (a % life) / life
        const distance = q.radius * (burst ? (smoke ? 2.5 : 2.35) : 1.38) * Math.sqrt(u)
        const h = (smoke ? 7.2 : burst ? 3.65 : 1.9) * u * q.rise
        s.position.set(
          distance * Math.cos(q.dir) + h * 0.17,
          (burst ? 0.66 : 0.19) + h,
          distance * Math.sin(q.dir),
        )
        s.material.rotation = q.dir + u * q.spin * 1.5
        const size =
          (burst ? 1 : smoke ? 0.63 : 0.44) *
          (smoke ? 2.6 + u * 4.7 : 1.4 + 1.8 * Math.sin(u * Math.PI)) *
          q.rise
        s.scale.set(size, size * (smoke ? 1.09 : burst ? 1.24 : 1.55), 1)
        s.material.opacity =
          (burst ? 1 : smooth(u, 0, 0.17)) * (1 - smooth(u, 0.52, 1)) * (smoke ? 0.74 : 0.97)
        if (smoke) s.material.color.copy(smokeA).lerp(smokeB, u)
        else
          s.material.color
            .copy(yellow)
            .lerp(orange, smooth(u, 0.06, 0.5))
            .lerp(red, smooth(u, 0.42, 0.91))
      }
      streaks.visible = t < 1.55
      if (streaks.visible) {
        trails.forEach((s, i) => {
          const u = t - s.birth
          for (let b = 0; b < 2; b++) {
            const k = 6 * i + 3 * b,
              f = clamp(u - b * 0.033, 0, s.life)
            positions[k] = s.vx * f
            positions[k + 1] = 0.9 + s.vy * f - 6 * f * f
            positions[k + 2] = s.vz * f
          }
        })
        sparks.attributes.position.needsUpdate = true
      }
      for (const q of pieces) {
        const end = (q.vy + Math.sqrt(q.vy * q.vy + 19.62 * (0.91 - q.landing))) / 9.81
        const u = Math.min(t, end),
          bounce = Math.max(0, t - end)
        const f = u + 0.22 * (1 - Math.exp(-3 * bounce))
        q.obj.position.set(
          q.vx * f,
          0.91 + q.vy * u - 4.905 * u * u + 0.19 * Math.abs(Math.sin(12 * bounce)) * Math.exp(-5 * bounce),
          q.vz * f,
        )
        q.obj.rotation.set(
          q.obj.geometry === tire ? Math.PI / 2 + (u - end) * q.spin : (u - end) * q.spin,
          f * q.spin,
          (u - end) * q.spin * 0.4,
        )
      }
    }
    const shake = reduced ? 0 : t > 0 ? 0.19 * Math.exp(-5 * t) : 0
    const distance = 9.3 + (reduced ? 0 : 2.8 * smooth(t, 0, 1.4))
    const heading = p.yaw - 0.63 + (reduced ? 0 : 0.12 * smooth(age, 0, 4))
    let x = p.x - Math.sin(heading) * distance,
      z = p.z + Math.cos(heading) * distance
    if (reverseShot) {
      x = 2 * p.x - x
      z = 2 * p.z - z
    }
    const y = Math.max(p.y + 3.2, roadInfo(x, z).y + 1.4)
    cam.up.set(0, 1, 0)
    cam.position.set(x + shake * Math.sin(t * 65), y + shake * Math.sin(t * 104), z)
    cam.fov = 42
    cam.updateProjectionMatrix()
    cam.lookAt(vec(p.x, p.y + 0.37, p.z))
    renderer.render(scene, cam)
  }
  function close() {
    scene.remove(root)
    view.setCarVisible(true)
    for (const resource of [...clouds, glow, ...shapes, ...mats]) resource.dispose()
  }
  return { frame, close }
}
