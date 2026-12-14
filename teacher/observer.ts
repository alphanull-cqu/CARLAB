import { createView, cameras, type Pose } from '../src/view'
import { angle, clamp } from '../src/track'
import { barriers, pose } from '../src/circuit'
import { stamp } from '../src/race'
type Racer = {
  number: number
  name: string
  lap: number
  rank: number
  pose: Pose
  lead: Pose | null
  steps: number
  pit: number
  status: string
  sectors: number[]
  laps: number[]
  events: string[]
}
const el = (id: string) => document.getElementById(id)!
const canvas = el('scene') as HTMLCanvasElement,
  who = el('who') as HTMLSelectElement
const view = createView(canvas)
const watch = new WebSocket('ws://' + location.host + '/watch')
let current: Racer | undefined, previous: Racer | undefined
let received = 0,
  lastTime = 0,
  lap = 0,
  chosen = Number(location.hash.slice(1)) || 0,
  roster = '',
  room = ''
const change = (i: number) => {
  view.setCamera(i)
  el('mode').textContent = '视角　' + cameras[i]
}
change(0)
el('mode').onclick = () => change((view.mode + 1) % cameras.length)
el('full').onclick = () =>
  document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
who.onchange = () => {
  chosen = +who.value
}
canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId)
canvas.onpointermove = (e) => {
  if (e.buttons === 1) {
    view.rotate(e.movementX, e.movementY)
    el('mode').textContent = '视角　环视'
  }
}
canvas.onwheel = (e) => {
  view.zoom(e.deltaY)
  el('mode').textContent = '视角　环视'
}
watch.onclose = () => {
  el('state').textContent = '连接中断 · 刷新重连'
}
watch.onmessage = (e) => {
  const d = JSON.parse(e.data)
  if (d.kind !== 'board') return
  if (room && room !== d.room) {
    chosen = 0
    current = undefined
    roster = ''
  }
  room = d.room
  const list: Racer[] = d.list
  const ids = [...list].sort((a, b) => a.number - b.number)
  const members = ids.map((r) => r.number).join('/')
  if (members !== roster) {
    roster = members
    who.replaceChildren(
      new Option('自动跟随领先车', '0'),
      ...ids.map((r) => new Option('#' + r.number + '　' + r.name, String(r.number))),
    )
    if (!list.some((r) => r.number === chosen)) chosen = 0
    who.value = String(chosen)
  }
  previous = current
  current = list.find((r) => r.number === chosen) || list[0]
  received = performance.now()
  const r = current
  el('state').textContent =
    d.start && d.now < d.start
      ? '发车倒计时　' + Math.ceil((d.start - d.now) / 1000)
      : r?.status || '等待选手入场'
  el('info').hidden = !r
  el('speed').textContent = String(r ? Math.round(r.pose.speed * 3.6) : 0)
  el('event').textContent = r?.events.at(-1) || ''
  if (!r) return
  if (previous?.number !== r.number) {
    previous = r
    change(view.mode)
  }
  el('name').textContent = 'P' + r.rank + '　#' + r.number + ' ' + r.name
  el('chrono').textContent = stamp(r.steps)
  el('pit').textContent = 'L' + r.lap + ' / 3　' + ['待进站', '进站中', '已停稳', '已出站'][r.pit]
  const laps = r.laps.map((t, i) => 'L' + (i + 1) + '   ' + stamp(t - (r.laps[i - 1] || 0)))
  const sectors = r.sectors.map((t, i) => 'S' + ((i % 4) + 1) + '   ' + stamp(t - (r.sectors[i - 1] || 0)))
  el('timings').textContent = [...laps, ...sectors.slice((r.lap - 1) * 4)].join('\n')
}
function blend(a: Pose | undefined | null, b: Pose, f: number) {
  if (!a) return b
  const p = { ...b }
  for (const key of ['x', 'y', 'z', 'pitch', 'speed', 'distance', 'steer', 'lat', 'acc'] as const)
    p[key] = a[key] + f * (b[key] - a[key])
  p.yaw = a.yaw + f * angle(b.yaw - a.yaw)
  return p
}
const grid = pose(0)
function frame(t: number) {
  const f = clamp((t - received) / 100, 0, 1)
  const car = current ? blend(previous?.pose, current.pose, f) : grid
  const lead = current?.lead ? blend(previous?.lead, current.lead, f) : null
  if (lap !== (current?.lap || 1)) {
    lap = current?.lap || 1
    view.layout(barriers(lap))
  }
  view.model(0, car, lead, clamp((t - lastTime) * 0.001, 0, 0.1), false, (current?.steps || 0) / 120)
  lastTime = t
  view.shoot(car)
  requestAnimationFrame(frame)
}
view.usePort(true).then(() => requestAnimationFrame(frame))
