import * as T from 'three'
import { vec, project, roadInfo, clamp, smooth, mix, random } from './track'
import { Batch, canvas, ink, grid, mesh, grain, PI, TAU, rng } from './art'
const plots = [
  [-98, 156, 35, 19, 9],
  [-168, 26, 19, 24, 16],
  [-76, -32, 18, 25, 20],
  [-93, -96, 26, 15, 22],
  [42, 175, 36, 18, 9],
  [38, -167, 31, 12, 23],
]
function earth(x: number, z: number) {
  const q = roadInfo(x, z)
  const h =
    14 -
    6 * Math.tanh(z / 76) +
    6 * Math.sin(x * 0.056) * Math.cos(z * 0.052) +
    2 * Math.cos(x * 0.16 + z * 0.076) +
    0.6 * Math.cos(x * 0.35 - z * 0.28)
  const ridges =
    29 + 12 * Math.sin(z * 0.04 + x * 0.018) + 6 * Math.cos(x * 0.065) + 5 * Math.cos(z * 0.103 + x * 0.082)
  const edge = smooth(Math.max(Math.abs(x), Math.abs(z)), 152, 249)
  let y = mix(q.y - 0.51, h + edge * ridges, smooth(-q.gap, 3, 19))
  for (const [u, v, w, l, a] of plots)
    y = mix(y, a - 0.32, smooth(Math.max(Math.abs(u - x) - w, Math.abs(v - z) - l), 9, 0))
  if (q.gap > -2.6) y = Math.min(y, q.y - 0.52)
  const cove = 58 * Math.exp(-((x - 26) ** 2) / 2310) * smooth(-z, 0, 40)
  const shoreline = Math.abs(z - 4) - 53 - 5 * Math.sin(x * 0.036) - 3 * Math.cos(x * 0.081) - cove
  const inlet = smooth(shoreline, 14, -6) * smooth(x, -58, -16)
  const sea = smooth(x, 135 + Math.cos(z * 0.043) * 12, 178)
  return mix(y, -8, Math.max(inlet, sea, smooth(z, 192, 228)))
}
// 树冠纹理由有层次的分枝和叶簇组成，交错切片提供近景的纵深和有边缘的树影
function crown(seed: number) {
  return canvas(
    512,
    512,
    (c, w, h) => {
      const rand = random(seed)
      for (let i = 0; i < 158; i++) {
        const r = Math.sqrt(rand()),
          a = rand(0, TAU),
          x = w * (0.5 + 0.394 * r * Math.sin(a)),
          y = h * (0.51 + 0.375 * r * Math.cos(a))
        const size = rand(22, 55) * (1 - 0.21 * r)
        const shade = (1 - y / h) * 0.74 + rand(-0.28, 0.28)
        for (let k = 0; k < 230; k++) {
          const b = rand(0, TAU),
            f = Math.sqrt(rand()),
            dx = Math.cos(b) * f,
            dy = Math.sin(b) * f
          const l = clamp(18 + shade * 35 - 19 * dy + rand(-11, 12), 7, 79)
          c.fillStyle = 'hsl(' + rand(65, 108) + ', ' + rand(36, 64) + '%, ' + l + '%)'
          c.beginPath()
          c.ellipse(x + size * dx, y + size * dy, rand(2, 6), rand(2, 11), b + 0.4, 0, TAU)
          c.fill()
        }
      }
    },
    false,
  )
}
function trees(g: T.Scene, occlusion: CanvasRenderingContext2D) {
  const shade = canvas(
    64,
    64,
    (c) => {
      const gradient = c.createRadialGradient(32, 32, 0, 32, 32, 32)
      gradient.addColorStop(0, '#091109aa')
      gradient.addColorStop(0.52, '#07120966')
      gradient.addColorStop(1, '#07130900')
      c.fillStyle = gradient
      c.fillRect(0, 0, 64, 64)
    },
    false,
  )
  const forest = new Batch(g, 104),
    trunks = new Batch(g, 104)
  const card = new T.PlaneGeometry(1, 1, 3, 3),
    pos = card.attributes.position
  for (let i = 0; i < pos.count; i++) pos.setZ(i, 0.22 - 0.68 * (pos.getX(i) ** 2 + pos.getY(i) ** 2))
  card.computeVertexNormals()
  const mats = [1981, 9128].map(
    (n) =>
      new T.MeshLambertMaterial({
        map: crown(n),
        side: T.DoubleSide,
        alphaTest: 0.43,
        shadowSide: T.DoubleSide,
        emissive: 0x091304,
      }),
  )
  const rand = random(194)
  for (let i = 0; i < 11400; i++) {
    const x = rand(-256, 182),
      z = rand(-235, 204)
    if (plots.some(([a, b, w, h]) => Math.abs(a - x) < w && Math.abs(b - z) < h)) continue
    const { gap } = roadInfo(x, z)
    if (gap > -1.05 || Math.abs(z + 191) < 6 || Math.abs(x + 195) < 6) continue
    const y = earth(x, z)
    if (y < 0.5) continue
    const bush = gap > -2.64 || rand() < 0.27,
      near = gap > -28
    const h = (bush ? rand(0.65, 2.45) : rand(5.2, 12.8)) * (near ? 0.91 : 1.23)
    const w = h * (bush ? 1.58 : rand(0.63, 1.03)),
      mid = y + h * (bush ? 0.34 : 0.665)
    const diameter = (bush ? 1.48 : 1.04) * w
    occlusion.drawImage(shade.image, x + 275 - diameter / 2, 245 + z - diameter / 2, diameter, diameter)
    const tint = new T.Color().setHSL(rand(0.14, 0.265), rand(0.19, 0.48), rand(0.4, 0.73))
    if (near)
      forest.add(
        card,
        tint,
        vec(x, mid + h * 0.11, z),
        vec(w, w * 0.91, w),
        new T.Quaternion().setFromEuler(new T.Euler(-1.32, x, 0.14, 'YXZ')),
        mats[i % 2],
      )
    for (let k = 0; k < (near ? 3 : 2); k++) {
      const yaw = rand(-0.14, 0.14) + k * (near ? PI / 3 : PI / 2) + x
      forest.add(
        card,
        tint,
        vec(x, mid + rand(-0.08, 0.1) * h, z),
        vec(w, h * (bush ? 1.1 : 0.82), w),
        new T.Quaternion().setFromEuler(new T.Euler(0.09 * k, yaw, rand(-0.29, 0.29), 'YXZ')),
        mats[i % 2],
      )
    }
    if (!bush) {
      if (near)
        for (let layer = 0; layer < 2; layer++) {
          const offset = layer ? -0.24 : 0.27
          const pos = vec(x + w * offset, mid - h * (layer ? 0.16 : 0.08), z + w * 0.12)
          forest.add(
            card,
            tint,
            pos,
            vec(w * 0.74, h * 0.53, w * 0.74),
            new T.Quaternion().setFromEuler(new T.Euler(-0.56, x + layer * 1.45, 0.2, 'YXZ')),
            mats[(i + 1) % 2],
          )
        }
      const fork = vec(x + 0.1, y + h * 0.51, z)
      trunks.beam(0x4e3b27, vec(x, y - 2, z), fork, h * 0.025)
      if (near)
        for (const d of [-1, 1])
          trunks.beam(
            0x50402b,
            vec(x, y + h * 0.236, z),
            vec(x + d * h * 0.18, y + h * 0.546, z + 0.44),
            h * 0.015,
          )
    }
  }
  forest.flush()
  trunks.flush()
}
function city(g: T.Scene) {
  const facade = canvas(256, 512, (c, w, h) => {
    c.fillStyle = '#cec7bc'
    c.fillRect(0, 0, w, h)
    for (let i = 0; i < 10; i++)
      for (let j = 0; j < 22; j++) {
        const x = i * 25 + 5,
          y = j * 23 + 5
        c.fillStyle = ['#435364', '#718493', '#384655', '#8e9fa7', '#c3ad88'][Math.floor(rng(0, 5))]
        c.fillRect(x, y, 15, 14)
        c.fillStyle = '#c8bca8'
        c.fillRect(x + 7, y, 1, 14)
        c.fillStyle = '#575249'
        c.fillRect(x - 1, y, 17, 2)
        if (i % 4 === 1) {
          c.fillStyle = '#a69989'
          c.fillRect(x + 17, y - 5, 6, 23)
        }
      }
  })
  const blocks = new Batch(g, 250),
    mat = ink(0xffffff, 0.8, 0.1, { map: facade })
  for (let i = 0; i < 34; i++) {
    const a = (TAU * i) / 34,
      cx = Math.cos(a) * rng(285, 394),
      cz = Math.sin(a) * rng(280, 395)
    if (Math.abs(cz) < 60 && cx > 0) continue
    const level = rng(3, 16),
      tower = cx > 0 && cz < 0,
      scale = tower ? 1.16 : 0.92
    for (let k = 0; k < 9; k++) {
      const x = cx + rng(-51, 51),
        z = cz + rng(-46, 46),
        h = rng(38, 86) * scale,
        w = rng(13, 26),
        b = level + Math.sin(x * 0.064) * 4
      const c = new T.Color().setHSL(rng(0.06, 0.12), 0.18, rng(0.66, 0.97))
      blocks.cube(0x566657, x, (b - 13) / 2, z, w + 3, b + 13, w + 4)
      blocks.cube(0x9c9888, x, b + 0.2, z, w + 3, 0.61, w + 4)
      blocks.cube(c, x, b + h / 2, z, w, h, w * 0.87, 0.1, mat)
      blocks.cube(0xded4bf, x, b + h, z, w * 1.04, 1.1, w * 0.91, 0.1)
      blocks.cube(0xbfb9a9, x, b + h + 2, z, w * 0.52, 4, w * 0.53, 0.1)
      if (tower) blocks.cube(0xa1adad, x, b + h + 7, z, 0.48, 15, 0.48)
    }
  }
  blocks.flush(false, false)
}
export function valley(scene: T.Scene) {
  const moss = grain('moss')
  const land = mesh(
    scene,
    grid(
      315,
      296,
      (i, j) => {
        const x = i * 1.6 - 275,
          z = j * 1.6 - 245
        return vec(x, earth(x, z), z)
      },
      59,
      56,
      true,
    ),
    ink(0xdbd9bc, 0.95, 0, { map: moss, side: T.DoubleSide }),
    0,
    0,
    0,
    false,
  )
  const ao = canvas(
    1024,
    1024,
    (c) => {
      c.fillStyle = 'white'
      c.fillRect(0, 0, 1024, 1024)
      c.scale(1024 / 504, 1024 / 473.6)
      trees(scene, c)
    },
    false,
  )
  ao.channel = 1
  ao.flipY = false
  ao.colorSpace = T.NoColorSpace
  const uv = land.geometry.attributes.uv.clone()
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 59, uv.getY(i) / 56)
  land.geometry.setAttribute('uv1', uv)
  ;(land.material as T.MeshStandardMaterial).aoMap = ao
  const pos = land.geometry.attributes.position
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) < 3) pos.setY(i, pos.getY(i) - rng(0, 1.5))
  for (let k = 0; k < 3; k++) {
    const peaks = grid(
      360,
      13,
      (i, j) => {
        const a = (TAU * i) / 360,
          b = 254 + k * 123 + 13 * j + Math.cos(7 * a) * 20
        const top =
          91 +
          k * 32 +
          Math.sin(7 * a + k * 9) * 44 +
          Math.cos(13 * a - k) * 22 +
          Math.cos(29 * a + 6 * k) * 18
        return vec(b * Math.sin(a), -17 + (top * j) / 13 + rng(-6, 6), b * Math.cos(a))
      },
      85,
      18,
      true,
    )
    mesh(
      scene,
      peaks,
      ink([0x526a63, 0x586e77, 0x607589][k], 1, 0, { side: T.DoubleSide, map: moss, emissive: 0x223030 }),
      0,
      0,
      0,
      false,
      false,
    )
  }
  // 高层住宅沿远岸错落排布，由连续的河岸基底承托。
  const far = grid(
    320,
    30,
    (i, j) => {
      const a = (TAU * i) / 320,
        r = 216 + Math.sin(a * 11) * 6 + Math.sin(a * 23) * 3.7 + j * 7.5
      const coast = 13 + 4 * Math.sin(6 * a) + 3 * Math.cos(a * 23) + Math.sin(51 * a)
      return vec(
        r * Math.cos(a),
        mix(-13, coast, smooth(j, 0, 6)) + Math.sin(i * j * 3.52) * 1.63,
        r * Math.sin(a),
      )
    },
    175,
    20,
    true,
  )
  mesh(scene, far, ink(0xadb3a2, 0.97, 0, { map: moss, side: T.DoubleSide }), 0, 0, 0, false, false)
  city(scene)
  // Terrain generation visits the whole valley. Retain only tiles later visited by cars.
  project.clearCache()
}
export function atmosphere(scene: T.Scene) {
  const sun = new T.DirectionalLight(0xffe1af, 3.04),
    hemi = new T.HemisphereLight(0xcbe1ff, 0xdacca9, 1.69)
  const dir = vec(0.63, 0.83, 0.42).normalize(),
    time = { value: 0 },
    evening = { value: 0 }
  const sky = new T.ShaderMaterial({
    depthWrite: false,
    side: T.BackSide,
    uniforms: { sun: { value: dir }, evening },
    vertexShader:
      'varying vec3 ray;void main(){ray=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 ray;uniform vec3 sun;uniform float evening;
  float hash(vec2 v){return fract(51.43*fract(dot(v,vec2(.06711056,.00583715))));}
  float noise(vec2 p){
   vec2 c=floor(p),u=smoothstep(0.,1.,fract(p));
   return mix(mix(hash(c),hash(c+vec2(1.,0.)),u.x),mix(hash(c+vec2(0.,1.)),hash(c+1.),u.x),u.y);
  }
  void main(){
   vec3 d=normalize(ray);float v=max(0.,d.y),a=max(0.,dot(d,sun));
   vec3 horizon=mix(vec3(.84,.88,.91),vec3(1.,.68,.46),evening);
   vec3 blue=mix(horizon,vec3(.13,.41,.69)-evening*.1,sqrt(v));
   vec2 q=d.xz*2.65/(.032+v);float c=0.,amp=.52;
   for(int i=0;i<6;i++){c+=amp*noise(q);q=mat2(1.6,-1.35,1.35,1.6)*q+1.8;amp*=.49;}
   vec3 cloud=mix(vec3(1.,.99,.94),vec3(.67,.74,.84),smoothstep(.58,.91,c));
   vec3 col=mix(blue,cloud,smoothstep(.43,.72,c)*smoothstep(.015,.14,v));
   col+=vec3(.32,.22,.103)*pow(a,6.)+vec3(1.,.89,.68)*pow(a,230.);
   gl_FragColor=vec4(col,1.);
  }`,
  })
  const dome = mesh(scene, new T.SphereGeometry(1240, 32, 18), sky, 0, 0, 0, false, false)
  dome.renderOrder = 3
  const water = mesh(
    scene,
    new T.PlaneGeometry(1550, 1550),
    new T.ShaderMaterial({
      uniforms: { time, sun: { value: dir } },
      vertexShader:
        'varying vec3 world;void main(){world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}',
      fragmentShader: `varying vec3 world;uniform float time;uniform vec3 sun;
   void main(){
    vec3 v=normalize(cameraPosition-world);vec2 uv=world.xz;
    float t=time*.67,k=sin(uv.x*.59+t)+.57*sin(uv.x*3.7+uv.y*1.83+t*.89);
    float ripple=.135*sin(uv.y*3.4+k*2.1+t)+.057*sin(uv.y*8.+k+uv.x-t)+.1*sin(uv.y*1.2+k);
    vec3 n=normalize(vec3(k*.041,1.,ripple*.62));
    vec3 water=mix(vec3(.106,.31,.304),vec3(.68,.79,.84),pow(1.-clamp(dot(v,n),0.,1.),3.));
    water=mix(water,vec3(.24,.235,.19),.6*(1.-smoothstep(5.,12.,abs(uv.x-108.+ripple*5.))));
    water+=.17*ripple+.88*pow(max(0.,dot(sun,reflect(-v,n))),164.);
    gl_FragColor=vec4(mix(water,vec3(.78,.835,.88),smoothstep(196.,670.,distance(cameraPosition,world))),1.);
   }`,
    }),
    0,
    0,
    0,
    false,
    false,
  )
  water.rotation.x = -PI / 2
  scene.fog = new T.FogExp2(0xc2d1dc, 0.00285)
  scene.background = new T.Color(0xc2d1dc)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -41, right: 41, bottom: -41, top: 41, near: 5, far: 185 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -0.00019
  sun.shadow.normalBias = 0.025
  scene.add(sun, sun.target, hemi)
  function update(p: T.Vector3, t: number, dusk: boolean) {
    time.value = t
    evening.value = dusk ? 1 : 0
    sun.position.copy(p).addScaledVector(dir, 91)
    sun.target.position.copy(p)
    sun.color.set(dusk ? 0xffb072 : 0xffe1af)
    hemi.intensity = dusk ? 1.04 : 1.64
  }
  return { update, sun, hemi }
}
