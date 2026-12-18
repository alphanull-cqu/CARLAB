import { inner, fork, join, speedLine, releaseLine, driftStart, driftEnd, divider } from './challenge'
import { names, area, route, starts, Point, Layout, zoneRects, cones } from './track'
import { Simulation, Command, spawn } from './sim'
import { PortSim, route as dockRoute, gates, spot } from './circuit'
export const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  (document.getElementById(id) ?? document.querySelector('#bench [data-act="' + id + '"]')) as T
export const show = (id: string, visible: boolean) => ($(id).hidden = !visible)
export const str = (s: unknown) =>
  String(s).replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!,
  )
export const num = (i: number) => String(i + 1).padStart(2, '0')
export const button = (id: string, title: string, c = '') =>
  '<button class="' + c + '" data-act="' + id + '">' + title + '</button>'
export const code = (name: string) => '<kbd data-key="' + name.toLowerCase() + '">' + name + '</kbd>'
const ico = (d: string) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  d +
  '"/></svg>'
const tools = [
  ['map', '园区', 'M', 'M2 5l6-3 8 3 6-3v17l-6 3-8-3-6 3zM8 2v17M16 5v17'],
  ['code', '工作台', 'P', 'M8 6L2 12l6 6m8-12 6 6-6 6M14 3l-4 18'],
  ['camera', '视角', 'C', 'M3 6h5l2-3h4l2 3h5v14H3z M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0'],
  ['records', '报告', '', 'M5 2h10l5 5v15H5z M9 11h7M9 15h7M9 7h2'],
  ['help', '手册', '', 'M3 4q4-2 9 1 5-3 9-1v16q-4-2-9 1-5-3-9-1zM12 5v16'],
  [
    'settings',
    '设置',
    '',
    'M3 7h5m4 0h9M3 17h9m4 0h5 M12 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M16 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  ],
]
export function initHud() {
  $('ui').innerHTML = `<div id="hud">
 <div id="brand"><b class="logo"><i class="bars"></i>CARLAB</b><span>山地试验园</span></div>
 <nav class="glass" id="tools">${tools.map(([id, txt, key, path]) => button(id, ico(path) + '<span class="caption">' + txt + '</span>' + (key ? code(key) : ''))).join('')}<button data-act="jlStart" class="jlStart">挑战老师</button><button data-act="board:-1" class="medal">计时榜</button><button id="classBtn" data-act="campus">班级</button><button id="accountBtn" data-act="account">档案</button></nav>
 <div class="glass" id="order"></div>
 <div id="mini"><canvas class="interactive" id="radar" data-act="map" width="340" height="340"></canvas><span id="place"></span></div>
 <div id="dial"><canvas id="speed" width="420" height="380"></canvas><span id="carTag"></span></div>
 <div id="keys" class="glass"><span>${['W', 'A', 'S', 'D'].map(code).join('')}驾驶</span><span>${code('Space')}制动</span><span>${code('R')}复位</span><span>拖动环视 · 滚轮缩放</span></div>
 <div id="notice" hidden></div>
 <div id="sensorHud" class="glass" hidden><div class="row spread"><b id="sensorTitle">前视相机</b><small id="channel">CAM　01</small></div><canvas id="cam" width="224" height="126"></canvas><div class="row spread" id="reading"></div></div>
</div>
 <div id="lounge" hidden></div><aside id="bench" hidden></aside><div id="overlay" class="interactive" hidden></div>`
}
let timer = 0
export function note(text: string, ms = 2600) {
  clearTimeout(timer)
  $('notice').textContent = text
  show('notice', true)
  timer = window.setTimeout(() => show('notice', false), ms)
}
export function modal(title: string, body: string, narrow = false) {
  $('overlay').innerHTML =
    '<div class="sheet ' +
    (narrow ? 'narrow' : '') +
    '"><header class="row spread"><h2><b class="orange">///</b>' +
    title +
    '</h2>' +
    button('close', '✕') +
    '</header><section>' +
    body +
    '</section></div>'
  show('overlay', true)
}
export const ctx = (id: string) => $<HTMLCanvasElement>(id).getContext('2d')!
export function gauge(sim: Simulation, cmd: Command, cam: string) {
  const c = ctx('speed'),
    v = Math.abs(sim.p.speed) * 3.6
  c.clearRect(0, 0, 420, 380)
  c.save()
  c.translate(210, 211)
  const ring = (a: number, b: number, r: number, width: number, color: string) => {
    c.beginPath()
    c.strokeStyle = color
    c.lineWidth = width
    c.arc(0, 0, r, a, b)
    c.stroke()
  }
  const start = 2.54,
    end = 6.89
  const grad = c.createRadialGradient(0, -15, 3, 0, 0, 185)
  grad.addColorStop(0, '#091422ee')
  grad.addColorStop(0.71, '#0a1725ed')
  grad.addColorStop(1, '#06121ac7')
  c.beginPath()
  c.arc(0, 0, 190, start, end)
  c.lineTo(0, 151)
  c.fillStyle = grad
  c.fill()
  ring(start, end, 194, 9, '#d5e6f252')
  for (let i = 0; i <= 50; i++) {
    const a = start + ((end - start) * i) / 50
    ring(
      a,
      a + 0.009,
      i % 5 ? 167 : 161,
      i % 5 ? 10 : 25,
      i > 42 ? '#ff8147' : i % 5 ? '#bdd4df88' : '#eefaff',
    )
  }
  ring(start, start + Math.max(0.015, v / 100) * (end - start), 194, 9, cmd.brake ? '#ff662e' : '#56f1d4')
  c.textAlign = 'center'
  c.fillStyle = 'white'
  c.font = 'italic 1000 120px Arial'
  c.fillText(String(Math.round(v)), 0, 17)
  c.font = 'italic bold 28px Arial'
  c.fillText('km/h', 0, 68)
  c.fillStyle = cmd.brake ? '#ff7342' : '#5cecd2'
  c.beginPath()
  c.roundRect(-31, 94, 62, 48, 6)
  c.fill()
  c.fillStyle = '#0c1d2c'
  c.font = '900 37px Arial'
  c.fillText(cmd.brake ? 'B' : v < 0.4 ? 'N' : sim.p.speed < 0 ? 'R' : 'D', 0, 132)
  c.restore()
  $('place').textContent =
    sim instanceof PortSim ? '嘉陵智港' : sim.p.z > 119 && sim.p.x > -68 ? '操控场' : area(sim.s)
  $('carTag').textContent = names[sim.id] + '　/　' + cam
}
// Reuse world-space strokes. The canvas transform (including zoom and yaw) remains per view.
const strokes = new WeakMap<Point[], Path2D>()
function fixedPath(points: Point[]) {
  let path = strokes.get(points)
  if (!path) {
    path = new Path2D()
    for (const p of points) path.lineTo(p.x, p.z)
    strokes.set(points, path)
  }
  return path
}
const outer = dockRoute.slice(fork, join + 1)
const speedZone = dockRoute.slice(speedLine, releaseLine + 1)
const driftZone = dockRoute.slice(driftStart, driftEnd + 1)
const barriers = dockRoute.slice(divider - 24, divider + 1)
const bridge = route.slice(612, 735)
const targets = starts.map((s) => route.slice(s, s + 72))
const taskSpawns = Array.from({ length: 8 }, (_, i) => spawn(i))
const gatePositions = gates.map((g) => spot(g).p)

export function drawRoute(
  c: CanvasRenderingContext2D,
  p: Point,
  yaw: number,
  full = false,
  trail: Point[] = [],
  target = -1,
  dock = false,
  duel = false,
  trailLength = trail.length,
) {
  const w = c.canvas.width,
    h = c.canvas.height,
    scale = full ? w / (dock ? 410 : 370) : 2.46
  c.clearRect(0, 0, w, h)
  c.save()
  c.translate(w / 2, h / 2)
  if (!full) {
    c.beginPath()
    c.arc(0, 0, w / 2, 0, Math.PI * 2)
    c.clip()
  }
  c.fillStyle = '#071927e0'
  c.fillRect(-w, -h, 2 * w, 2 * h)
  c.scale(scale, scale)
  if (!full) {
    c.rotate(-yaw)
    c.translate(-p.x, -p.z)
  } else if (!dock) c.translate(13, -7)
  c.lineWidth = 0.45
  c.strokeStyle = '#284250'
  for (let x = -200; x <= 200; x += 20) {
    c.beginPath()
    c.moveTo(x, -200)
    c.lineTo(x, 200)
    c.moveTo(-200, x)
    c.lineTo(200, x)
    c.stroke()
  }
  if (!dock) {
    c.fillStyle = '#24607799'
    c.beginPath()
    c.moveTo(195, -73)
    c.lineTo(-25, -48)
    c.lineTo(-45, -14)
    c.lineTo(-32, 31)
    c.lineTo(20, 62)
    c.lineTo(195, 54)
    c.fill()
    c.fillStyle = '#486171'
    for (const [x, X, z, Z] of zoneRects) c.fillRect(x, z, X - x, Z - z)
  }
  function path(a: Point[], color: string, line: number) {
    c.strokeStyle = color
    c.lineWidth = line
    c.stroke(fixedPath(a))
  }
  function trace() {
    if (!trailLength) return
    c.beginPath()
    for (let i = 0; i < trailLength; i++) c.lineTo(trail[i].x, trail[i].z)
    c.strokeStyle = '#ffcc65'
    c.lineWidth = 2
    c.stroke()
  }
  if (dock) {
    path(dockRoute, '#69909c', 11)
    path(dockRoute, '#bfd9df', 1)
    trace()
    c.fillStyle = '#3ad9c3'
    if (duel) {
      path(outer, '#35d9bd', 10)
      path(inner, '#ff9539', 7)
      path(speedZone, '#ffce59', 9)
      path(driftZone, '#c9a0ff', 10)
      path(barriers, '#55baff', 9)
      if (full && w > 350) {
        c.font = 'bold 11px Consolas'
        c.fillText('A', 173, -54)
        c.fillStyle = '#ff9e42'
        c.fillText('B', 109, -54)
      }
    } else c.fillRect(-78, 117, 176, 11)
    for (const [i, v] of gatePositions.entries()) {
      c.fillStyle = i === 3 ? '#ff7621' : '#dcefed'
      c.beginPath()
      c.arc(v.x, v.z, 5.5, 0, Math.PI * 2)
      c.fill()
      if (full && w > 350) {
        c.font = 'bold 9px Microsoft YaHei'
        c.fillText(i === 3 ? '起点 / 终点' : 'S' + (i + 1), v.x - 12, v.z - 11)
      }
    }
    if (full && w > 350) {
      c.fillStyle = '#96b7c9'
      c.font = 'bold 9px Microsoft YaHei'
      for (const [x, z, t] of [
        [-24, 146, duel ? '测速区  /  38 m' : 'PIT  /  进站区'],
        [-10, -121, '高台施工区'],
        [-149, 0, duel ? '滨江弯' : '制动直道'],
        [97, 12, '高架'],
        [-99, -54, '峡湾弯道'],
        [-37, 16, '嘉　陵　智　港'],
      ] as const)
        c.fillText(t, x, z)
    }
  } else {
    path(route, '#688091', 11)
    path(route, '#91b1bd', 1)
    path(bridge, '#f46836', 3)
    if (target >= 0) path(targets[target] ?? [], '#4bf4d7', 2.4)
    trace()
    for (let i = 0; i < 8; i++) {
      const q = taskSpawns[i]
      c.beginPath()
      c.fillStyle = i === target ? '#f87a2e' : '#dce8ed'
      c.arc(q.x, q.z, full ? 6 : 2.9, 0, Math.PI * 2)
      c.fill()
      if (full) {
        c.fillStyle = '#05161f'
        c.font = 'bold 6px Arial'
        c.textAlign = 'center'
        c.fillText(num(i), q.x, q.z + 2.1)
      }
    }
    if (full) {
      c.fillStyle = '#aac5d8'
      c.font = 'bold 7px Microsoft YaHei'
      for (const [label, x, z] of [
        ['云杉校道', -154, -20],
        ['赤梁桥', 132, 7],
        ['嘉　陵　江', 32, 8],
        ['施工路', -56, -155],
        ['观江台', 26, -155],
        ['操控场', 0, 148],
        ['橙门车库', -99, 161],
      ] as const)
        c.fillText(label, x, z)
    }
  }
  c.translate(p.x, p.z)
  if (duel && w <= 350) c.scale(1.95, 1.95)
  c.rotate(yaw)
  c.shadowColor = '#39ffd8'
  c.shadowBlur = 16
  c.beginPath()
  c.moveTo(0, -8)
  c.lineTo(5.5, 6)
  c.lineTo(0, 3.5)
  c.lineTo(-5.5, 6)
  c.closePath()
  c.fillStyle = '#f3ffff'
  c.fill()
  c.strokeStyle = '#031724'
  c.lineWidth = 1.1
  c.stroke()
  c.restore()
}
export function drawLayout(c: CanvasRenderingContext2D, a: Layout) {
  c.fillStyle = '#0b1c2a'
  c.fillRect(0, 0, 860, 396)
  c.save()
  c.scale(6, 6)
  c.translate(68, -91)
  c.fillStyle = '#243a49'
  c.fillRect(0, 45, 0, 100)
  c.strokeStyle = '#49616f'
  c.lineWidth = 0.16
  for (let x = -65; x < 78; x += 5) {
    c.beginPath()
    c.moveTo(x, 91)
    c.lineTo(x, 157)
    c.stroke()
  }
  for (let z = 95; z <= 156; z += 5) {
    c.beginPath()
    c.moveTo(-68, z)
    c.lineTo(76, z)
    c.stroke()
  }
  c.fillStyle = '#c29036'
  c.fillRect(12, 136.35, 11, 7.3)
  c.fillStyle = '#25695c'
  c.fillRect(-17, 135.5, 17, 9)
  c.beginPath()
  for (const p of a.points) c.lineTo(p.x, p.z)
  c.strokeStyle = '#7bdcd2'
  c.lineWidth = 0.34
  c.setLineDash([1, 1])
  c.stroke()
  for (const b of [...cones, ...a.items]) {
    c.save()
    c.translate(b.x, b.z)
    c.rotate(b.yaw)
    c.fillStyle = '#ff702b'
    c.fillRect(-b.w / 2, -b.l / 2, b.w, b.l)
    c.restore()
  }
  a.points.forEach((p, i) => {
    c.beginPath()
    c.arc(p.x, p.z, 2.5, 0, Math.PI * 2)
    c.fillStyle = i === 0 ? '#fdc24b' : '#58e9d4'
    c.fill()
    c.fillStyle = '#071c2b'
    c.font = 'bold 2.7px Arial'
    c.textAlign = 'center'
    c.fillText(i === 0 ? 'S' : i === a.points.length - 1 ? 'F' : String(i), p.x, p.z + 1)
  })
  c.restore()
}
