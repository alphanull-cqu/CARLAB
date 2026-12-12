import * as T from 'three'
import { vec, clamp, angle, Block, roadInfo, Point } from './track'
import { valley, atmosphere } from './valley'
import { park, blockMesh } from './park'
import { group, mesh, light, PI } from './art'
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
  valley(scene)
  const train = park(scene)
  weather.update(vec(-98, 9, 134), 0, false)
  const target = new T.WebGLCubeRenderTarget(256, {
    type: T.HalfFloatType,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  })
  const probe = new T.CubeCamera(0.3, 1580, target)
  probe.position.set(-98, 11, 127)
  probe.update(renderer, scene)
  scene.environment = target.texture
  scene.environmentIntensity = 0.79
  const cars = [0, 1, 2].map((i) => carModel(i))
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
  function model(id: number, p: Pose, rival: Pose | null = null, dt = 0, dusk = false) {
    if (index !== id) {
      scene.remove(actor.root)
      actor = cars[(index = id)]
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
    train(t)
    weather.update(center, t, dusk)
    if (!moved || Math.abs(angle(p.yaw - focusYaw)) > 1.39) focusYaw = p.yaw
    else focusYaw += angle(p.yaw - focusYaw) * (1 - Math.exp(-dt * 9))
    moved = true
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
      pos = vec(189, 173, 214)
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
      if (pos.z > 144.8 && pos.x < -70 && pos.x > -126 && pos.y < 19 && center.z < 144.8)
        pos.lerp(center, (pos.z - 144.8) / (pos.z - center.z))
      pos.y = Math.max(pos.y, roadInfo(pos.x, pos.z).y + 0.43)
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
    for (let i = 0; i < H; i++) result.set(pixels.subarray((H - 1 - i) * W * 4, (H - i) * W * 4), i * W * 4)
    return result
  }
  const pinMat = light(0x48fbd6),
    markGeo = new T.TorusGeometry(2.38, 0.079, 8, 52)
  function layout(obstacles: Block[], points: Point[] = []) {
    objects.traverse((o) => {
      if (o instanceof T.Mesh) o.geometry.dispose()
    })
    objects.clear()
    pins.clear()
    for (const b of obstacles) {
      const o = blockMesh(objects, b)
      o.position.y = roadInfo(b.x, b.z).y
    }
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
