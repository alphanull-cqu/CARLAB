import { buildSigns } from './playfield'
import { challengeRoad } from './challenge'
import * as T from 'three'
import { portRoad } from './circuit'
import { vec, clamp, angle, Block, roadInfo, Point, tasks } from './track'
import { valley, atmosphere } from './valley'
import { park, blockMesh } from './park'
import { group, mesh, light, PI } from './art'
import type { Tick } from './report'
import { carModel } from './vehicle'
export type Pose = {
  x: number
  y: number
  z: number
  yaw: number
  pitch: number
  speed: number
  steer: number
  distance: number
  acc: number
  lat: number
  air: number
}
export const cameras = ['追尾', '车载', '俯瞰', '环视', '全景', '迎面']
export const W = 224,
  H = 126
export function createView(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.015
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(48, 16 / 9, 0.085, 1650)
  let quality = 1
  const resize = () => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    cam.aspect = w / h
    cam.updateProjectionMatrix()
    renderer.setSize(Math.round(w * quality), Math.round(h * quality), false)
  }
  resize()
  window.addEventListener('resize', resize)
  const weather = atmosphere(scene)
  const first = scene.children.length
  valley(scene)
  const train = park(scene)
  const hill = scene.children.slice(first)
  let setHarbor: ReturnType<typeof import('./harbor').harbor> | undefined
  let duelActive = false,
    transition = 0
  const signs = buildSigns(scene)
  const surface = () => (duelActive ? challengeRoad : portRoad)
  let inPort = false
  weather.update(vec(-98, 9, 134), 0, false)
  const target = new T.WebGLCubeRenderTarget(256, {
    type: T.HalfFloatType,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  })
  const probe = new T.CubeCamera(0.3, 1580, target)
  probe.position.set(-98, 11, 127)
  // Six reflection faces see the same stationary sun and casters at startup.
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  probe.update(renderer, scene)
  renderer.shadowMap.autoUpdate = true
  scene.environment = target.texture
  scene.environmentIntensity = 0.79
  const cars = [carModel(0)]
  const lead = carModel(0, true)
  scene.add(lead.root)
  lead.root.visible = false
  let actor = cars[0],
    index = -1
  const objects = group(scene),
    pins = group(scene)
  const eye = new T.PerspectiveCamera(58, 16 / 9, 0.15, 480)
  const buffer = new T.WebGLRenderTarget(W, H, { colorSpace: T.SRGBColorSpace, depthBuffer: true })
  const pixels = new Uint8Array(W * H * 4)
  const pixelRows = Array.from({ length: H }, (_, i) =>
    pixels.subarray((H - 1 - i) * W * 4, (H - i) * W * 4),
  )
  const forward = vec(),
    side = vec(),
    center = vec(),
    up = vec(0, 1, 0)
  let t = 0,
    azimuth = -2.54,
    elev = 0.277,
    radius = 6.94,
    mode = 3,
    focusYaw = 0,
    moved = false
  function model(id: number, p: Pose, rival: Pose | null = null, dt = 0, dusk = false, simTime?: number) {
    if (index !== id) {
      scene.remove(actor.root)
      index = id
      actor = cars[id] ??= carModel(id)
      scene.add(actor.root)
    }
    t += dt
    function place(car: typeof actor, v: Pose) {
      car.root.position.set(v.x, v.y + 0.011, v.z)
      car.root.rotation.set(v.pitch, -v.yaw, 0, 'YXZ')
      car.update(v.steer, v.distance, v.acc < -0.9, v.acc, v.lat, v.air)
    }
    place(actor, p)
    lead.root.visible = !!rival
    if (rival) place(lead, rival)
    center.copy(actor.root.position)
    forward.set(0, 0, -1).applyQuaternion(actor.root.quaternion)
    side.set(Math.cos(p.yaw), 0, Math.sin(p.yaw))
    if (!inPort) train(simTime ?? t)
    weather.update(center, simTime ?? t, dusk)
    if (!moved || Math.abs(angle(p.yaw - focusYaw)) > 1.39) focusYaw = p.yaw
    else focusYaw += angle(p.yaw - focusYaw) * (1 - Math.exp(-dt * 9))
    moved = true
  }
  // Layer 1 belongs only to the driver's display. Sensor and shadow cameras stay on layer 0.
  cam.layers.enable(1)
  const ghost = carModel(0, true)
  const glass = new T.MeshBasicMaterial({
    color: 0x51f7dc,
    transparent: true,
    opacity: 0.21,
    depthWrite: false,
  })
  const shell = new T.MeshBasicMaterial({
    color: 0x69fff0,
    transparent: true,
    opacity: 0.14,
    wireframe: true,
    depthWrite: false,
  })
  ghost.root.traverse((o) => {
    o.layers.set(1)
    if (o instanceof T.Mesh) {
      o.castShadow = false
      o.receiveShadow = false
      o.material = o.geometry.type === 'CylinderGeometry' ? shell : glass
    }
  })
  ghost.root.visible = false
  scene.add(ghost.root)
  function shadowCar(ticks: Tick[] | undefined, time: number) {
    ghost.root.visible = !!ticks?.length && time > 0 && time <= ticks[ticks.length - 1].t
    if (!ghost.root.visible || !ticks) return
    const i = clamp(Math.floor(time * 20) - 1, 0, ticks.length - 1),
      a = ticks[i],
      b = ticks[i + 1] ?? a
    const f = clamp((time - a.t) / (b.t - a.t || 1), 0, 1),
      p = a.vehicle,
      q = b.vehicle
    ghost.root.position.set(p.x + (q.x - p.x) * f, p.y + (q.y - p.y) * f + 0.023, p.z + (q.z - p.z) * f)
    ghost.root.visible = ghost.root.position.distanceTo(center) > 0.5
    ghost.root.rotation.set(
      p.pitch + angle(q.pitch - p.pitch) * f,
      -p.yaw - angle(q.yaw - p.yaw) * f,
      0,
      'YXZ',
    )
    ghost.update(q.steer, q.distance, false, q.acc, q.lat, q.air)
  }
  const scorePlates: T.Mesh[] = []
  const boards = Array.from({ length: 6 }, (_, i) => {
    const sheet = document.createElement('canvas')
    sheet.width = 640
    sheet.height = 80
    const texture = new T.CanvasTexture(sheet)
    texture.colorSpace = T.SRGBColorSpace
    const plate = new T.Mesh(new T.PlaneGeometry(7.25, 0.9), new T.MeshBasicMaterial({ map: texture }))
    plate.position.set(-98 - (i - 2.5) * 8.82, 14.92, 145.55)
    plate.rotation.y = Math.PI
    plate.layers.set(1)
    scene.add(plate)
    scorePlates.push(plate)
    return { sheet, texture }
  })
  function trophies(texts: string[]) {
    boards.forEach(({ sheet, texture }, i) => {
      const c = sheet.getContext('2d')!
      c.fillStyle = '#081824'
      c.fillRect(0, 0, 640, 80)
      c.fillStyle = texts[i] ? '#4affdc' : '#fa8145'
      c.fillRect(5, 8, 10, 64)
      c.font = 'bold 43px Microsoft YaHei'
      c.fillText(tasks[i], 40, 56)
      c.font = 'bold 46px Consolas'
      c.fillText(texts[i] || '—  —  —', 330, 55)
      texture.needsUpdate = true
    })
  }
  function showcase(t: number, id: number, garage: boolean) {
    const phase = matchMedia('(prefers-reduced-motion: reduce)').matches ? 8 : t
    const theta = -2.43 + 0.18 * Math.sin(phase * 0.15) - 0.25 * Math.exp(-phase * 0.66)
    const radius = 8.8 + Math.max(0, 1.55 - cam.aspect) * 4 - 1.45 * Math.exp(-phase * 0.68)
    const point = vec(-98, 9.01, 134)
    const p: Pose = {
      ...{ x: point.x, y: point.y, z: point.z },
      yaw: 0,
      pitch: 0,
      acc: 0,
      lat: 0,
      air: 0,
      distance: 0,
      steer: garage ? -0.16 : 0,
      speed: 0,
    }
    model(id, p, null, 0, false)
    train(phase)
    weather.update(point, phase, false)
    cam.up.set(0, 1, 0)
    cam.position.set(
      -98 + radius * Math.sin(theta),
      10.91 + 0.38 * Math.sin(phase * 0.23) - 0.54 * Math.exp(-phase * 0.45),
      134 + radius * Math.cos(theta),
    )
    cam.fov = 32
    cam.setViewOffset(
      canvas.width,
      canvas.height,
      -Math.round(canvas.width * 0.18),
      0,
      canvas.width,
      canvas.height,
    )
    cam.lookAt(-98, 9.92, 134)
    renderer.render(scene, cam)
    cam.clearViewOffset()
    moved = false
  }
  const destination = (d: number, h: number, s = 0) =>
    center.clone().addScaledVector(forward, d).addScaledVector(side, s).addScaledVector(up, h)
  function shoot(p: Pose) {
    const rear = vec(-Math.sin(focusYaw), 0, Math.cos(focusYaw))
    let fov = 45,
      target = destination(2.61, 0.91),
      pos = center
        .clone()
        .addScaledVector(rear, 7.93 + Math.abs(p.speed) * 0.042)
        .addScaledVector(up, 3.89 - 7 * p.pitch)
    cam.up.copy(up)
    if (mode === 1) {
      pos = destination(0.67, 1.95)
      target = destination(11, 1.16)
      fov = 67
    }
    if (mode === 2) {
      pos = destination(-1.5, 26)
      target = destination(1, 0)
      cam.up.set(forward.x, 0, forward.z)
    }
    if (mode === 3) {
      pos = center
        .clone()
        .addScaledVector(rear, Math.cos(azimuth) * radius * Math.cos(elev))
        .addScaledVector(side, Math.sin(azimuth) * radius * Math.cos(elev))
      pos.y += 0.82 + Math.sin(elev) * radius
      target = destination(0, 0.873)
      fov = 39
    }
    if (mode === 4) {
      pos = inPort ? vec(175, 294, 272) : vec(189, 173, 214)
      target = vec(-15, 13, -3)
      fov = 52
    }
    if (mode === 5) {
      pos = destination(7.2, 2.33, 1.5)
      target = destination(-0.86, 1)
      fov = 43
    }
    if (mode !== 4) {
      // 橙门车库为封闭建筑，沿视线把跟车相机收回外墙前方
      if (!inPort && pos.z > 144.8 && pos.x < -70 && pos.x > -126 && pos.y < 19 && center.z < 144.8)
        pos.lerp(center, (pos.z - 144.8) / (pos.z - center.z))
      pos.y = Math.max(
        pos.y,
        (inPort ? Math.min(p.y + 1.4, surface()(pos.x, pos.z).y) : roadInfo(pos.x, pos.z).y) + 0.43,
      )
    }
    cam.position.copy(pos)
    cam.fov = fov
    cam.updateProjectionMatrix()
    cam.lookAt(target)
    ;(scene.fog as T.FogExp2).density = mode === 4 ? 0.00142 : 0.00327
    renderer.render(scene, cam)
  }
  function photograph(rear = false) {
    const sign = rear ? -1 : 1
    eye.position.copy(destination(sign * 1.5, 1.72))
    eye.lookAt(destination(sign * 10, 0))
    const far = scene.fog as T.FogExp2,
      old = far.density
    far.density = 0.005
    renderer.shadowMap.autoUpdate = false
    renderer.setRenderTarget(buffer)
    renderer.render(scene, eye)
    renderer.readRenderTargetPixels(buffer, 0, 0, W, H, pixels)
    renderer.setRenderTarget(null)
    renderer.shadowMap.autoUpdate = true
    far.density = old
    const result = new Uint8Array(pixels.length)
    for (let i = 0; i < H; i++) result.set(pixelRows[i], i * W * 4)
    return result
  }
  const pinMat = light(0x48fbd6),
    markGeo = new T.TorusGeometry(2.38, 0.079, 8, 52)
  function release(item: T.Object3D) {
    item.removeFromParent()
    item.traverse((o) => {
      if (o instanceof T.Mesh && item.userData.shape?.startsWith('car:') !== true) o.geometry.dispose()
    })
  }
  function layout(obstacles: Block[], points: Point[] = []) {
    // Keep unchanged models across resets and laps. Repositioning does not
    // require rebuilding rounded boxes, merging geometry or uploading buffers.
    const old = objects.children.slice()
    objects.clear()
    pins.clear()
    obstacles.forEach((b, i) => {
      const key = b.kind + ':' + b.w
      let o = old[i]
      if (!o || o.userData.shape !== key) {
        if (o) release(o)
        o = blockMesh(objects, b)
        o.userData.shape = key
      } else objects.add(o)
      o.position.set(b.x, (inPort ? surface() : roadInfo)(b.x, b.z).y, b.z)
      o.rotation.y = -b.yaw
    })
    for (let i = obstacles.length; i < old.length; i++) release(old[i])
    for (const p of points)
      mesh(pins, markGeo, pinMat, p.x, roadInfo(p.x, p.z).y + 0.09, p.z, false).rotation.x = -PI / 2
  }
  function setCamera(i: number) {
    mode = i
    moved = false
    if (i === 3) {
      azimuth = -2.53
      elev = 0.131
      radius = 6.29
    }
  }
  return {
    model,
    shoot,
    photograph,
    shadowCar,
    trophies,
    showcase,
    signs: signs.set,
    signBox: (dir: boolean) => signs.box(dir, eye),
    async usePort(on: boolean, duel = false) {
      const request = ++transition
      if (on && !setHarbor) {
        const { harbor } = await import('./harbor')
        if (request !== transition) return
        setHarbor = harbor(scene)
      }
      setHarbor?.(on, duel)
      duelActive = on && duel
      signs.set()
      inPort = on
      for (const o of hill) o.visible = !on
      for (const o of scorePlates) o.visible = !on
    },
    setCarVisible(visible: boolean) {
      actor.root.visible = visible
    },
    layout,
    setCamera,
    renderer,
    scene,
    cam,
    get mode() {
      return mode
    },
    bindOrbit(changed: () => void, focus?: () => void) {
      canvas.onpointerdown = (e) => {
        canvas.setPointerCapture(e.pointerId)
        focus?.()
      }
      canvas.onpointermove = (e) => {
        if (e.buttons !== 1) return
        this.rotate(e.movementX, e.movementY)
        changed()
      }
      canvas.onwheel = (e) => {
        e.preventDefault()
        this.zoom(e.deltaY)
        changed()
      }
    },
    rotate: (x: number, y: number) => {
      if (mode !== 3) {
        setCamera(3)
        azimuth = 0
        radius = 8
      }
      azimuth -= x * 0.008
      elev = clamp(elev + y * 0.006, -0.074, 1.52)
    },
    zoom: (n: number) => {
      if (mode !== 3) {
        setCamera(3)
        azimuth = 0
      }
      radius = clamp(radius * Math.exp(n * 0.001), 3.55, 100)
    },
    resolution: (s: number) => {
      quality = s
      resize()
    },
  }
}
