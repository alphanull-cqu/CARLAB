import { controlSteps } from './protocol'
import { ChallengeSim, challenge, season } from './challenge'
import { weights, practice, rotateFaces, lens } from './lens'
import { paddock, ranking, teacher, pb, enqueue, settlement } from './paddock'
import './style.css'
import * as studio from './studio'
import { pref, getText, setText, log, editor } from './studio'
import { devices, variants, instructions, skeleton } from './programs'
import { Python, Output, measure, action as commandFrom } from './python'
import { createView, cameras } from './view'
import { tasks, names, at, starts, Layout, sample, clamp, roadInfo } from './track'
import { Simulation, keyboard, idle, spawn, range, dt } from './sim'
import { $, str, show, code, button as btn, num, initHud, modal, note, ctx, drawRoute, gauge } from './hud'
import { Report, Tick, report, storeReport, save, read, download, fmt } from './report'
import { SchoolLink } from './school'
import { archiveAction, personalArchive, profile, room } from './archive'
import { editLayout, validLayout } from './layout'
import { AudioBus } from './sound'
import { explosion } from './gameover'
import * as vault from './vault'
import * as home from './lounge'
import { legs, results, stamp, difference, labels, observe, split, rules } from './race'
import './edition.css'
import { RaceConnection, lobby, address } from './cup'
import { PortSim, lapLength, portRoad } from './circuit'
import * as review from './review'

initHud()
const world = $<HTMLCanvasElement>('world')
const view = createView(world)
const sound = new AudioBus()
studio.mount()
const variantInput = studio.variant()
const mini = document.createElement('canvas')
mini.id = 'playMap'
mini.width = mini.height = 300
mini.hidden = true
$('bench').append(mini)
let feed = '',
  feedTime = 0
const signal = (s: string) => {
  feed = s
  feedTime = clock + 3
  log(s)
  sound.cue(s.includes('+5.000') ? 255 : 920)
}
const keys = new Set<string>()
const strip = document.createElement('div')
const live = document.createElement('div')
live.id = 'cupStatus'
live.hidden = true
$('bench').append(live)
let cup: RaceConnection | undefined
function leaveRace() {
  cup?.close()
  cup = undefined
  document.body.classList.remove('racing')
}
strip.id = 'raceStrip'
strip.hidden = true
$('bench').append(strip)
let best = results([]),
  previous: Report | undefined
let attempt = '',
  legOne: Report | undefined,
  splits: number[] = [],
  ranked = false,
  finishing = false
let seatBusy = false
let savedAt = 0,
  showSince = 0
let rosterLock: (() => void) | undefined
let autoClock = true,
  inPort = false,
  portLoading = false
let completed = read<number[]>('progress', []),
  car = read('model', 0)
let custom = read<Layout>('layout', structuredClone(sample))
let sim = new Simulation(-1, 0, car),
  command = idle(),
  stage = -1,
  trial = false
let state: 'free' | 'ready' | 'running' | 'starting' | 'stopped' | 'paused' | 'done' = 'free'
let parked: Simulation | null = null
let v = 0,
  folded = false,
  oldKeys = '',
  lastHint = -1
let lockedWeights = ''
const formal = () => stage === challenge && !trial
let program = '',
  py: Python | undefined,
  epoch = 0,
  busy = false,
  opened: string[] = [],
  remaining = 0,
  one = false
let pending: { c: studio.Capture; out: Output } | undefined
let batch = false,
  showCam = false,
  autoCamera = true,
  rear = false
const schoolLink = new SchoolLink(() => ({
  stage,
  mode:
    stage < 0
      ? 'free'
      : state === 'running'
        ? 'run'
        : state === 'paused'
          ? 'pause'
          : state === 'done'
            ? 'done'
            : 'editor',
}))
let previewAt = 0

let ticks: Tick[] = [],
  frames: Report['frames'] = [],
  lastReport: Report | undefined
let lastWall = performance.now(),
  accumulator = 0,
  clock = 0,
  refresh = 0,
  frameCount = 0,
  fps = 0,
  frameStart = 0,
  quality = read('quality', 1)
const keyLegend = $('keys').innerHTML
const unlocked = (i: number) => i === challenge || i < 8 || completed.length === 6
const canDrive = (id: number) =>
  id === 0 || (id === 1 && completed.includes(2)) || (id === 2 && completed.length === 6)
const next = () => [0, 1, 2, 3, 4, 5].find((i) => !completed.includes(i)) ?? 8
const isModal = () => !$('overlay').hidden
const dismiss = () => {
  show('overlay', false)
  $('overlay').innerHTML = ''
  world.focus()
  keys.clear()
  lastWall = performance.now()
}
const dispatch = (name: string) =>
  handle(name).catch((e) => {
    console.error(e)
    log(String(e), true)
    if (home.lounge) home.issue((e as Error).message)
    else note(String(e))
  })

function recordPosition() {
  if (!vault.active) return
  const current = stage < 0 ? sim : parked
  if (current && !current.p.air) {
    const { x, y, z, yaw, pitch } = current.p
    const place = current instanceof PortSim ? 'moored' : 'parked'
    const last = read<typeof current.p | null>(place, null)
    if (!last || last.x !== x || last.z !== z || last.yaw !== yaw) save(place, { x, y, z, yaw, pitch })
  }
}
function updateBoards() {
  view.trophies(best.map((b, i) => (b ? stamp(b.steps) : completed.includes(i) ? '已完成' : '')))
}
async function enter(p: vault.Player) {
  if (seatBusy || vault.active) return
  seatBusy = true
  try {
    if (navigator.locks) {
      await new Promise<void>((ok, no) => {
        void navigator.locks
          .request('carlab-player-' + p.id, { ifAvailable: true }, (lock) => {
            if (!lock) {
              no(Error('此档案已在另一个窗口运行，请先关闭该窗口'))
              return
            }
            return new Promise<void>((release) => {
              rosterLock = release
              ok()
            })
          })
          .catch(no)
      })
    }
    const current = (await vault.players()).find((a) => a.id === p.id)!
    await vault.select(current)
    const records = await vault.entries()
    schoolLink.init(records)
    best = results(records)
    completed = vault.progress([
      ...read<number[]>('progress', []),
      ...best.flatMap((r, i) => (r ? [i] : [])),
    ])
    save('progress', completed)
    car = read<number>('model', 0)
    if (!canDrive(car)) car = 0
    custom = read('layout', structuredClone(sample))
    sound.on = read('audio', true)
    quality = read('quality', 1)
    view.resolution(quality)
    showCam = read('hudcam', false)
    controlledReset()
    restorePosition(sim, false)
    home.closeMenu()
    $('accountBtn').textContent = current.name
    updateBoards()
    useSim(sim)
    changeCam(read<number>('camera', 3), false)
    order()
    world.focus()
    if (completed.length === 6 && read<string>('map', '') === 'port') await travelTo(true)
    sound.activate()
    sound.cue(990, 0.22)
    if (
      !(await vault.meta('legacy')) &&
      [...Object.keys(localStorage)].some((x) => x.startsWith('jialing.'))
    ) {
      note('发现本机旧存档，可从个人档案中认领。', 5800)
    }
  } finally {
    seatBusy = false
  }
}
function restorePosition(current: Simulation, port: boolean) {
  const location = read<typeof sim.p | null>(port ? 'moored' : 'parked', null)
  if (
    location &&
    [location.x, location.z, location.y, location.yaw, location.pitch].every(Number.isFinite)
  ) {
    const { x, y, z, yaw, pitch } = location,
      info = (port ? portRoad : roadInfo)(x, z)
    if (info.gap > 1.05 && Math.abs(info.y - y) < 0.2) {
      Object.assign(current.p, { x, y, z, yaw, pitch })
      current.s = info.s
    }
  }
}
function controlledReset() {
  resetControl()
  sim = new Simulation(-1, 0, car)
}
window.addEventListener('vault-error', () => note('存档写入失败，请检查可用空间并导出存档', 6500))
window.addEventListener('pagehide', recordPosition)
function warm() {
  if (py || !window.crossOriginIsolated) {
    if (!window.crossOriginIsolated) $('pyState').textContent = '请使用新版启动器'
    return
  }
  const worker = (py = new Python())
  $('pyState').textContent = '加载 Python…'
  worker.ready
    .then((data) => {
      if (worker !== py) return
      $('pyState').textContent = data.kind === 'ready' ? 'CPython 3.13' : '加载失败'
      if (data.text) log(data.text, true)
      if (data.kind !== 'ready') {
        worker.close()
        py = undefined
      }
    })
    .catch((e) => {
      if (worker === py) {
        worker.close()
        py = undefined
        $('pyState').textContent = '加载失败'
        log(e.message, true)
      }
    })
}
window.addEventListener('online', () => {
  if (stage >= 0 && !busy && !py) warm()
})
function resetControl() {
  ++epoch
  if (py && busy) {
    py.close()
    py = undefined
  }
  keys.clear()
  busy = false
  calculating = false
  one = false
  pending = undefined
  opened = []
  remaining = 0
  accumulator = 0
  command = idle()
  sim.revoke()
}
function bench(open: boolean) {
  studio.focusEditor(false)
  show('bench', open)
  document.body.classList.toggle('dock', open)
  document.body.classList.remove('wideview')
  $('hud').classList.remove('hidden')
  window.dispatchEvent(new Event('resize'))
  keys.clear()
  if (open) editor.requestMeasure()
  world.focus()
}

function changeCam(i: number, notify = true) {
  view.setCamera(i)
  if (stage < 0 && notify) save('camera', i)
  if (notify) note('视角　/　' + cameras[i], 1350)
}
function fit() {
  const c = stage === 3 ? 2 : stage === 0 ? 2 : 0
  changeCam(c, false)
}
function useSim(s: Simulation) {
  sim = s
  mini.hidden = !(sim instanceof ChallengeSim)
  view.signs(sim instanceof ChallengeSim ? sim.faces : undefined)
  view.layout(s.blocks, s.stage === 8 ? [custom.points[1]] : [])
  view.model(
    sim.id,
    sim.p,
    sim.lead,
    0,
    !!v && [0, 3, 6, 7, 8].includes(stage),
    stage < 0 ? undefined : sim.time,
  )
  fit()
  view.shoot(sim.p)
}

function status(s: typeof state) {
  state = s
  studio.controls(s)
}
const focused = () => document.activeElement === world && !isModal() && document.hasFocus()
function preview() {
  const d = devices[stage]
  const name = studio.previewName()
  const cams = d.includes(name) ? [name] : []
  studio.record({
    input: measure(sim, d, [...keys], focused(), 0, []),
    images: [],
    photos: cams.length ? { [name]: view.photograph(name === 'rear') } : {},
  })
}
// One deadline per keyboard challenge, independent of CPython restarts and simulation time.
const keyboardLimit = 20 * 60 * 1000
let deadline = 0,
  alarm = 0,
  displaySecond = -1
let ending: ReturnType<typeof explosion> | undefined
function cancelChallenge() {
  window.clearTimeout(alarm)
  deadline = 0
  displaySecond = -1
  show('challengeClock', false)
}
function beginChallenge() {
  if (stage !== 0 || deadline || !autoClock) return
  deadline = Date.now() + keyboardLimit
  show('challengeClock', true)
  updateCountdown()
  alarm = window.setTimeout(updateCountdown, keyboardLimit)
}
function updateCountdown() {
  if (!deadline || stage !== 0 || ending) return
  const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
  if (left === displaySecond) return
  displaySecond = left
  $('countdown').textContent =
    String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0')
  $('challengeClock').classList.toggle('urgent', left <= 60)
  if (!left && !sim.success) timeUp()
}
function timeUp() {
  cancelChallenge()
  sim.result(false, '键盘驾驶超时 · 20 分钟内未完成交接')
  resetControl()
  status('done')
  batch = false
  log('GAME OVER · ' + sim.status, true)
  // A draft without a completed control cycle has no trace to replay.
  if (ticks.length && lastReport?.ticks !== ticks) {
    const record = (lastReport = report(sim, program, !ranked, ticks, frames))
    storeReport(record).catch(() => note('未能保存本轮报告'))
  }
  dismiss()
  document.body.classList.add('timed-out')
  bench(false)
  show('handbook', false)
  ending = explosion(view, sim.p, () => sound.burst())
  $('overlay').innerHTML =
    '<div id="gameOver" tabindex="-1" role="alertdialog" aria-modal="true" aria-labelledby="overTitle"><div class="overTimer"><i></i>01　键盘驾驶　 /　 00:00<i></i></div>' +
    '<h1 id="overTitle">GAME OVER</h1><p>20 分钟内未完成交接　·　代码草稿已保留</p>' +
    '<div class="overActions">' +
    btn('newRound', '重新挑战', 'primary') +
    btn('exit', '返回园区') +
    '</div></div>'
  show('overlay', true)
  $('gameOver').focus({ preventScroll: true })
}
function closeEnding() {
  if (!ending) return
  ending.close()
  ending = undefined
  document.body.classList.remove('timed-out')
  dismiss()
}
function resetTask() {
  splits = []
  previous = undefined
  view.shadowCar(undefined, 0)
  strip.hidden = true
  beginChallenge()
  resetControl()
  feedTime = 0
  useSim(
    stage === challenge
      ? new ChallengeSim(trial ? { ...practice } : undefined)
      : stage === 9
        ? new PortSim(false, trial ? car : 0)
        : new Simulation(stage, v, trial ? car : 0, custom),
  )
  ticks = []
  frames = []
  studio.clearTrace(ticks)
  status('ready')
  preview()
  warm()
}
async function startDuel(rehearse = true, menu = false) {
  if (!vault.active || busy || portLoading || finishing) return
  if (stage !== challenge) {
    if (stage >= 0) quit()
    portLoading = true
    try {
      await view.usePort(true, true)
    } finally {
      portLoading = false
    }
  }
  openTask(challenge, rehearse, 0, true)
  if (menu && sim instanceof ChallengeSim) paddock(sim)
}
function openTask(i: number, practice = false, version = 0, prepared = false) {
  if (i === challenge && !prepared) {
    void startDuel(practice)
    return
  }
  if (stage === challenge && i !== challenge) quit()
  if (!Number.isInteger(i) || !tasks[i] || !Number.isInteger(version) || !variants[i][version]) return
  if (!vault.active || finishing || !unlocked(i) || portLoading || cup) return
  if (i !== challenge && inPort !== (i === 9)) {
    void travelTo(i === 9).then(() => openTask(i, practice, version))
    return
  }
  if (home.lounge && inPort && i !== challenge) void view.usePort(true)
  home.closeMenu()
  const classroomClock = i === 0 && (!practice || read('clock', false))
  if (i !== 0 || !classroomClock || autoClock !== classroomClock) cancelChallenge()
  autoClock = classroomClock
  if (stage < 0) {
    recordPosition()
    parked = sim
  }
  dismiss()
  resetControl()
  stage = i
  if (i !== challenge) save('recent', i)
  trial = practice || (i >= 6 && i < 9)
  v = trial ? version : (legs[i]?.[0] ?? 0)
  batch = false
  legOne = undefined
  ranked = false
  studio.setup(i, trial, v, read(pref(i), ''))
  bench(true)
  resetTask()
  if (stage === challenge) {
    log(trial ? '单圈练习 · 可在读牌实验室换牌' : '正式三圈 · 巡山 01 · 锁定程序与模型')
    if (!getText().trim()) setText(skeleton)
  } else if (stage === 9)
    log('嘉陵智港 · ' + lapLength + ' m × 3 圈。全程由 Python 驾驶，须读取相机及雷达。')
  else if (!trial)
    log(
      '正式计时 · 巡山 01 · ' +
        legs[i].map((x) => variants[i][x]).join(' ＋ ') +
        '。暂停、断点或单步后仅记练习。',
    )
}
function quit(goTo?: number) {
  cancelChallenge()
  if (stage === challenge) {
    document.body.classList.remove('jlmode', 'racing')
    void view.usePort(inPort)
  }
  view.shadowCar(undefined, 0)
  strip.hidden = true
  ranked = false
  if (home.lounge) home.closeMenu()
  dismiss()
  resetControl()
  batch = false

  let s = parked ?? new Simulation(-1, 0, car)
  if (inPort) {
    s = parked instanceof PortSim && goTo === undefined ? parked : new PortSim(true, car)
  } else if (goTo !== undefined) {
    s = new Simulation(-1, 0, car)
    s.p = spawn(goTo, 0, custom)
    s.s = starts[goTo]
    s.origin = { ...s.p }
  } else if (!trial && stage >= 0 && stage !== challenge && sim.success) {
    s = new Simulation(-1, 0, car)
    s.p = { ...sim.p, speed: 0, steer: 0, acc: 0 }
    s.s = sim.s
  }
  stage = -1
  state = 'free'
  trial = false
  parked = null
  v = 0
  folded = false
  s.id = car
  s.revoke()
  ticks = []
  frames = []
  studio.clearTrace(ticks)
  bench(false)
  useSim(s)
  order()
  if (goTo === undefined) {
    changeCam(3, false)
    autoCamera = true
  }
}
function stopTask(message = '已停止 · 指令撤销，车速归零', error = false) {
  if (busy && !sim.status) {
    if (ticks.length) {
      sim.result(false, message)
      const record = (lastReport = report(sim, program, true, ticks, frames))
      record.splits = splits.slice()
      if (sim instanceof PortSim)
        record.cup = { laps: sim.laps, sectors: sim.sectors, pit: sim.pit, events: sim.events }
      personalArchive()
      void storeReport(record).catch(() => note('保存中止记录失败'))
    } else if (error) review.retain(stage, program)
  }
  leaveRace()
  ranked = false
  strip.hidden = true
  resetControl()
  batch = false
  status('stopped')
  log(message, error)
  if (error) {
    const lines = [...message.matchAll(/File "main\.py", line (\d+)/g)]
    studio.mark(Number(lines.at(-1)?.[1] || 0), true)
  }
  if (document.body.classList.contains('wideview')) expand()
  warm()
}
function terminal(out: Output, frame = -1) {
  if (out.log.length) log((frame < 0 ? '[main.py] ' : '[#' + frame + '] ') + out.log.join('\n'))
  if (out.kind === 'wait') return false
  stopTask(out.text || '程序已执行完毕 · 指令撤销，车速归零', out.kind === 'error')
  return true
}
async function run(single = false, continuation = false, grid?: ReturnType<typeof address>) {
  if (stage < 0 || busy || finishing || cup || (formal() && single)) return
  const code = continuation ? program : getText()
  if (!code.trim()) {
    log('请先编写 main.py，或插入空循环骨架。')
    return
  }
  if (code.length > 100000) {
    log('main.py 过长，请限制在 10 万字符内。', true)
    return
  }
  if (!window.crossOriginIsolated) {
    log('请使用新版启动游戏.cmd，或开启 COOP / COEP 的本地服务器。', true)
    return
  }
  dismiss()
  studio.focusEditor(false)
  if (!$('handbook').hidden) show('handbook', false)
  if (!continuation) {
    attempt = crypto.randomUUID()
    legOne = undefined
    if (!trial) {
      v = legs[stage]?.[0] ?? 0
      variantInput.value = String(v)
    }
  }
  ranked = !trial && !single
  resetTask()
  const id = epoch
  busy = true
  one = single
  program = code
  lockedWeights = stage === challenge ? weights() : ''
  if (formal()) document.body.classList.add('racing')
  status('starting')
  if (grid) {
    cup = new RaceConnection(grid, (reason) => {
      if (busy) stopTask(reason, true)
      else leaveRace()
    })
    document.body.classList.add('racing')
  }
  $('console').textContent = ''
  log('▶ main.py  ·  ' + variants[stage][v] + '  /  20 Hz')
  world.focus()
  try {
    const previousId = best[stage]?.runs.find((r) => r.variant === v)?.uid
    if (previousId && sim.id === 0) previous = await vault.getReport(previousId)
    if (id !== epoch) return
    const out = await py!.start(
      program,
      devices[stage],
      !cup && !formal() && studio.tracing(),
      lockedWeights || undefined,
    )
    if (id !== epoch || terminal(out)) return
    opened = out.opened
    if (cup) {
      $('runStatus').textContent = '等候发车'
      await cup.waitForGrid(code)
      if (id !== epoch || !cup) return
      accumulator = 0
    }
    status('running')
    if (ranked) sound.cue(1150, 0.18)
    lastWall = performance.now()
    control()
  } catch (e) {
    if (id === epoch) stopTask((e as Error).message, true)
  }
}
function unrank() {
  if (!ranked) return
  ranked = false
  log('本次转为练习，轨迹和代码将保留。重新运行可再次正式计时。')
  note('本次转为练习 · 重跑恢复正式计时')
}
function togglePause() {
  if (cup || formal()) return
  if (state === 'paused') {
    keys.clear()
    one = false
    world.focus()
    accumulator = 0
    status('running')
  } else if (state === 'running') {
    unrank()
    keys.clear()
    one = true
    if (!remaining && !pending && !calculating) {
      status('paused')
      one = false
    }
  }
}
function expand() {
  document.body.classList.toggle('wideview')
  $('expand').textContent = document.body.classList.contains('wideview') ? '工作台' : '放大'
  window.dispatchEvent(new Event('resize'))
  world.focus()
}

function nearOrRecent() {
  if (inPort) return 9
  const near = atMission(),
    last = read('recent', -1)
  return near >= 0 ? near : tasks[last] && unlocked(last) ? last : next() < 8 ? next() : 0
}
function atMission() {
  if (inPort) return 9
  if (stage >= 0) return stage
  let i = -1,
    best = 16
  for (const k of [0, 1, 2, 3, 4, 5, 6, 7]) {
    if (!unlocked(k)) continue
    const d = range(sim.p, spawn(k))
    if (d < best) {
      best = d
      i = k
    }
  }
  return i
}
function order() {
  const near = atMission(),
    i = near >= 0 ? near : next()
  $('keys').innerHTML = keyLegend
  const el = $('order')
  el.className = 'glass' + (folded ? ' compact' : '')
  if (inPort) {
    el.innerHTML =
      '<div class="row spread"><h3>嘉陵杯</h3>' +
      btn('fold', folded ? '＋' : '−', 'flat fold') +
      '</div><small id="progress">嘉陵智港　 /　 3 × ' +
      lapLength +
      ' m</small>' +
      (folded
        ? ''
        : '<p>自选一圈进站，挑战高架弯道、交通跟车与应急制动。</p>' +
          btn('jlStart', '挑战老师') +
          btn('try:9', '编程试车') +
          btn('task:9', '三圈计时　E', 'primary') +
          btn('map', '赛道详情　M'))
    return
  }
  el.innerHTML =
    '<div class="row"><b class="num ' +
    'orange' +
    '">' +
    num(i) +
    '</b><div><h3>' +
    tasks[i] +
    '</h3><small id="progress"></small></div>' +
    btn('fold', folded ? '＋' : '−', 'flat fold') +
    '</div>' +
    (folded
      ? ''
      : near >= 0
        ? '<p>' +
          (near === 0 ? '用 Python 写下第一个键盘程序，完成前进、倒车与转向。' : instructions[near]) +
          '</p>' +
          (near < 6 ? btn('try:' + near, '自由练习') : '') +
          btn(
            'accept',
            code('E') +
              '　' +
              (near >= 6 ? '独立练习' : completed.includes(near) ? '再次挑战' : '正式挑战'),
            'primary',
          )
        : '<p>沿园区道路驶向下一个试验点，或展开地图选择起点。</p>' +
          btn('map', code('M') + '　查看园区地图', 'primary'))
  lastHint = near
  progress()
}
function progress() {
  if (inPort) return
  const near = atMission()
  if (lastHint !== near) {
    order()
    return
  }
  const i = near >= 0 ? near : next()
  $('progress').textContent =
    near >= 0
      ? (near >= 6 ? '操控练习' : '正式挑战') + '　/　' + (completed.includes(i) ? '已完成' : '可接取')
      : i === 8
        ? '开放探索'
        : '距起点 ' + Math.round(range(sim.p, spawn(i))) + ' m'
}
let calculating = false
function control() {
  if (finishing || sim.status || state !== 'running' || calculating || pending || remaining || isModal())
    return
  const id = epoch,
    dev = devices[stage]
  const cameras = opened.filter((n) => dev.includes(n) && (n === 'front' || n === 'rear'))
  const photos: Record<string, Uint8Array> = {}
  const input = measure(sim, dev, [...keys], focused(), ticks.length, cameras)
  view.model(
    sim.id,
    sim.p,
    sim.lead,
    0,
    !!v && [0, 3, 6, 7, 8].includes(stage),
    stage < 0 ? undefined : sim.time,
  )
  for (const name of cameras) photos[name] = view.photograph(name === 'rear')
  const now = performance.now()
  calculating = true
  py!
    .step(input, photos)
    .then((out) => {
      if (id !== epoch) return
      calculating = false
      if (terminal(out, input.frame)) return
      sim.latencies.push(performance.now() - now)
      const reads = out.reads
      opened = out.opened
      command = commandFrom(out)
      observe(sim, input, reads, command)
      pending = { c: { input, photos, images: out.images }, out }
      remaining = controlSteps
    })
    .catch((e) => {
      if (id === epoch) {
        calculating = false
        stopTask(e.message, true)
      }
    })
}
const thumb = document.createElement('canvas').getContext('2d')!
function captureFrame(c: studio.Capture) {
  if (c.input.frame % 20 !== 0 && !sim.status) return
  for (const [name, data] of Object.entries(c.photos)) {
    studio.paint(thumb, data)
    frames.push({ name, t: c.input.time, src: thumb.canvas.toDataURL('image/jpeg', 0.78) })
  }
  for (const item of c.images.slice(0, 2)) {
    studio.paint(thumb, item.data, item.w, item.h, false)
    frames.push({
      name: '输出 / ' + item.name,
      t: c.input.time,
      src: thumb.canvas.toDataURL('image/jpeg', 0.78),
    })
  }
}
function commit() {
  const { c, out } = pending!
  pending = undefined
  const t: Tick = {
    input: c.input,
    executed: out.executed,
    variables: out.variables,
    lines: out.drive?.[4] ?? [],
    sent: !!out.drive,
    cmd: { ...command },
    plots: out.plots,
    reads: out.reads,
    log: out.log,
    t: sim.time,
    vehicle: { ...sim.p },
    lead: sim.lead ? { ...sim.lead } : null,
    s: sim.s,
    d: sim.d,
    range: sim.gap,
  }
  ticks.push(t)
  if (cup && sim instanceof PortSim) cup.step(t, sim)
  c.tick = t
  studio.record(c)
  captureFrame(c)
  if (sim.status) {
    void finish().catch((e) => {
      finishing = false
      note(String(e))
      status('done')
    })
    return
  }
  const breakAt = studio.breakpoint()
  if (!cup && !formal() && breakAt && t.executed.includes(breakAt)) {
    one = true
    studio.jump(breakAt)
    log('断点 · 第 ' + breakAt + ' 行已执行，本周期 #' + t.input.frame + ' 结束')
  }
  if (one) {
    one = false
    unrank()
    status('paused')
    accumulator = 0
    return
  }
  control()
}
async function finish() {
  finishing = true
  if (stage === 0) cancelChallenge()
  personalArchive()
  const record = (lastReport = report(sim, program, !ranked, ticks, frames))
  if (sim instanceof ChallengeSim) {
    record.challenge = sim.score()
    if (lockedWeights) record.modelHash = await vault.digest(lockedWeights)
    if (getText() !== program || weights() !== lockedWeights) {
      ranked = false
      sim.success = record.success = false
      sim.status = record.message = '程序或模型已更换，本场无效'
    }
    record.trial = !ranked
  }
  record.splits = splits.slice()
  if (ranked) {
    record.rules = stage === challenge ? season : stage === 9 ? 'PORT-01.1' : rules
    record.attempt = attempt
  }
  if (sim instanceof PortSim)
    record.cup = { laps: sim.laps, sectors: sim.sectors, pit: sim.pit, events: sim.events }
  view.shadowCar(undefined, 0)
  const worker = py
  if (worker) {
    const runId = epoch + 1
    py = undefined
    worker
      .step(undefined)
      .then((out) => {
        if (runId === epoch && out.log?.length) log(out.log.join('\n'))
        if (runId === epoch && out.text) log(out.text, true)
      })
      .catch(() => {})
      .finally(() => worker.close())
  }
  resetControl()
  if (document.body.classList.contains('wideview')) expand()
  state = 'done'
  $('runStatus').textContent = '正在核验'
  const old = best[stage]
  const network = cup
  if (network) {
    for (let i = 0; i < 620 && cup && !network.receipt; i++)
      await new Promise((resolve) => setTimeout(resolve, 50))
    if (record.cup) record.cup.receipt = network.receipt
    leaveRace()
  }
  let stored = true
  try {
    await storeReport(record)
  } catch {
    stored = false
  }
  status('done')
  if (sim instanceof ChallengeSim) {
    document.body.classList.remove('racing')
    const valid = ranked && stored && sim.success
    if (valid) enqueue(record.uid!)
    sound.tone(sim.success)
    log(sim.status, !sim.success)
    settlement(sim, stored, await pb(), valid ? attempt : undefined)
    finishing = false
    warm()
    return
  }
  const confirmed = !network || (network.receipt?.ok && network.receipt.steps === sim.steps)
  log(sim.status, !sim.success)
  sound.tone(!!(sim.success && confirmed))
  if (stored && ranked && sim.success && legs[stage]?.length === 2 && !legOne) {
    legOne = record
    v = legs[stage][1]
    variantInput.value = String(v)
    finishing = false
    warm()
    void run(false, true)
    return
  }
  if (batch && stage === 1 && v === 1) {
    v = 2
    variantInput.value = '2'
    finishing = false
    warm()
    void run()
    return
  }
  batch = false
  const total = sim.steps + (legOne?.steps || 0)
  const valid = stored && ranked && sim.success && stage < 6
  const fresh = valid && (!old || total < old.steps)
  let reward = ''
  if (valid) {
    const list = await vault.entries()
    schoolLink.onPass(record.attempt!, list)
    best = results(list)
    if (!completed.includes(stage)) {
      completed.push(stage)
      save('progress', completed)
      reward = stage === 2 ? '勘路 02 已解锁' : ''
      if (completed.length === 6) reward += '　六项完成 · 凌峰 03、自定义场地与嘉陵智港参赛资格已解锁'
    }
    updateBoards()
  }
  const breakdown = splits
    .map((end, i) => {
      const before = previous?.splits?.[i]
      const time = end - (splits[i - 1] || 0)
      const delta =
        before !== undefined ? difference(time - (before - (previous?.splits?.[i - 1] || 0))) : '—'
      return (
        '<div class="resultLine"><span>' +
        labels[stage]?.[i] +
        '</span><b class="mono">' +
        stamp(time) +
        '</b><span class="mono">' +
        delta +
        '</span></div>'
      )
    })
    .join('')
  const delta = valid && old ? difference(total - old.steps) : ''
  modal(
    num(stage) + '　' + tasks[stage] + '　<small>' + (ranked ? '正式计时' : '自由练习') + '</small>',
    '<div class="stack"><div class="row spread"><b class="' +
      (sim.success ? 'cyan' : 'orange') +
      '">' +
      (fresh
        ? '个人新纪录'
        : sim.success
          ? confirmed
            ? '挑战通过'
            : '本地完赛 · 主机未确认'
          : '本次未通过') +
      '</b><small>' +
      (inPort ? '嘉陵智港' : '山地试验园') +
      '　 /　 ' +
      names[sim.id] +
      '</small></div>' +
      '<div class="row spread"><div class="resultClock">' +
      stamp(total) +
      '</div><b class="mono">' +
      delta +
      '</b></div>' +
      (old ? '<small>此前最佳　' + stamp(old.steps) + '</small>' : '') +
      (legOne
        ? '<div class="cyan">' +
          variants[stage][legOne.variant] +
          '　' +
          stamp(legOne.steps!) +
          '　＋　' +
          variants[stage][v] +
          '　' +
          stamp(sim.steps) +
          '</div>'
        : '') +
      (record.cup
        ? '<div class="mono">' +
          record.cup.laps
            .map((n, j) => 'L' + (j + 1) + ' ' + stamp(n - (record.cup!.laps[j - 1] || 0)))
            .join(' · ') +
          '<br>进站　' +
          ['尚未完成', '已驶入', '已停稳', '已出站'][record.cup.pit] +
          '</div>'
        : '') +
      '<p>' +
      str(sim.status) +
      '</p>' +
      (network
        ? '<b class="cyan">主机　/　' +
          str(network.receipt?.message || '未收到复核回执，需教师核对') +
          '</b>'
        : '') +
      (reward ? '<strong class="orange">' + reward + '</strong>' : '') +
      (!stored ? '<strong class="orange">本地写入失败，未计榜。请先导出报告。</strong>' : '') +
      (breakdown
        ? '<div><small>' + variants[stage][v] + '　/　分段耗时与此前最佳差值</small>' + breakdown + '</div>'
        : '') +
      (valid ? schoolLink.result(record.attempt!, stage) : '') +
      '<div class="row wrap">' +
      btn('retry', '再次挑战', 'primary') +
      btn('detail:' + record.uid, '复盘') +
      (stored && old?.runs.some((x) => x.variant === v)
        ? btn('compare:' + old.runs.find((x) => x.variant === v)?.uid + ',' + record.uid, '对比最佳')
        : '') +
      btn('versions', '版本') +
      (stage < 6 ? btn('board:' + stage, '本机榜') : btn('map', '地图')) +
      btn('exit', inPort ? '智港试驾' : '返回园区') +
      '</div></div>',
    true,
  )
  if (valid) schoolLink.paint()
  finishing = false
  warm()
}
async function travelTo(port: boolean) {
  if (portLoading || (port && completed.length !== 6)) return
  if (home.lounge) home.closeMenu()
  if (stage >= 0) quit()
  recordPosition()
  keys.clear()
  portLoading = true
  try {
    await view.usePort(port)
    inPort = port
    $('brand').querySelector('span')!.textContent = port ? '嘉陵智港' : '山地试验园'
    save('map', port ? 'port' : 'park')
    const current = port ? new PortSim(true, car) : new Simulation(-1, 0, car)
    restorePosition(current, port)
    dismiss()
    useSim(current)
    order()
    autoCamera = false
    changeCam(port ? 0 : 3, false)
    note(port ? '嘉陵智港　/　自由试驾' : '山地试验园　/　橙门车库')
  } finally {
    portLoading = false
  }
}
function portMap() {
  modal(
    '嘉陵智港　<small>JIALING CUP　 /　 ' + lapLength + ' m × 3</small>',
    '<div class="cols"><canvas class="maparea" id="portMap" width="750" height="750"></canvas><div class="stack">' +
      '<h3 class="cyan">嘉陵杯智能驾驶编程竞赛</h3><p>全程仅 Python 控制。按顺序通过三座分段门再越线，累计三圈。碰撞、越界或逆向穿门结束挑战。</p>' +
      '<div class="card"><strong>每场至少进站一次</strong><p>自选一圈进入起点后右侧 PIT 通道，在青色 P01 框内沿车道方向停稳 2 秒，从隔离带末端驶回主路。进站时间计入成绩。</p></div>' +
      '<p>首圈熟悉高架与施工路段。第二圈施工布局镜像，过 S2 后跟随交通车，5–27 米车距保持至少一半时间。末圈 S3 附近遇前车制动，主动刹停并保留 1–8 米余距，停稳后继续。</p>' +
      '<div class="row wrap">' +
      btn('jlStart', '挑战老师') +
      btn('task:9', '三圈计时', 'primary') +
      btn('try:9', '编程试车') +
      btn('travel:0', '回发车位') +
      '</div><div class="row wrap">' +
      btn('mountain', '山地试验园') +
      btn('records', '竞赛记录') +
      btn('cars', '车库') +
      '</div></div></div>',
  )
  drawRoute(
    ctx('portMap'),
    sim.p,
    sim.p.yaw,
    true,
    ticks.map((x) => x.vehicle),
    -1,
    true,
  )
}
function map() {
  if (inPort) {
    portMap()
    return
  }
  const rows = tasks
    .slice(0, 9)
    .map((t, i) => {
      const enabled = unlocked(i),
        practice = i >= 6
      return (
        '<div class="taskrow row ' +
        (i === next() ? 'current' : '') +
        '"><div class="grow"><b class="' +
        (completed.includes(i) ? 'cyan' : 'orange') +
        '">' +
        num(i) +
        '</b>' +
        t +
        '<small>' +
        (best[i]
          ? '最佳　' + stamp(best[i]!.steps)
          : completed.includes(i)
            ? '已完成'
            : !enabled
              ? '六项通关解锁'
              : practice
                ? '扩展'
                : i === 1 || i === 2
                  ? '双工况'
                  : '标准') +
        '</small></div>' +
        (i === 8
          ? enabled
            ? btn('builder', '编辑挑战')
            : ''
          : btn('travel:' + i, '前往', 'flat') + (practice ? '' : btn('try:' + i, '练习'))) +
        (enabled ? btn('task:' + i, practice ? '练习' : '计时', practice ? '' : 'primary') : '') +
        '</div>'
      )
    })
    .join('')
  modal(
    '山地试验园　<small>园区地图　/　挑战 ' + completed.length + ' · 6</small>',
    '<div class="cols"><div class="stack"><canvas class="maparea" id="fullmap" width="850" height="850"></canvas><div class="row spread"><small>点击编号可前往起点　·　橙色为下一项委托</small>' +
      btn('cars', '车库 · ' + names[car]) +
      btn('board:-1', '计时榜', 'live') +
      (completed.length === 6
        ? btn('port', '嘉陵智港', 'primary')
        : '<small>智港　' + completed.length + '/6</small>') +
      '</div></div><div class="stack"><div class="tasklist">' +
      rows +
      '</div><small>正式挑战统一驾驶巡山 01。练习保留草稿，成绩不计榜。</small><div class="row">' +
      btn('free', '自由驾驶', 'live') +
      btn('campus', '我的班级', 'live') +
      btn('classroom', '文件作业') +
      btn('records', '实训报告') +
      '</div></div></div>',
  )
  const c = ctx('fullmap')
  drawRoute(
    c,
    sim.p,
    sim.p.yaw,
    true,
    ticks.map((t) => t.vehicle),
    next(),
  )
  c.canvas.onclick = (e) => {
    const r = c.canvas.getBoundingClientRect(),
      pos = {
        x: ((e.clientX - r.left) / r.width) * 370 - 198,
        z: ((e.clientY - r.top) / r.height) * 370 - 178,
      }
    for (let i = 0; i < 8; i++)
      if (range(spawn(i), pos) < 8) {
        quit(i)
        return
      }
  }
}
function settings() {
  modal(
    '驾驶设置',
    '<div class="stack"><div class="row spread"><h3>渲染分辨率</h3>' +
      [0.65, 0.85, 1, 1.25]
        .map((n) => btn('quality:' + n, Math.round(n * 100) + '%', quality === n ? 'live' : ''))
        .join('') +
      '</div><div class="row spread"><label>合成电机与提示音</label>' +
      btn('sound', sound.on ? '开启' : '关闭') +
      '</div><div class="row spread"><label>常驻相机预览</label>' +
      btn('hudcam', showCam ? '开启' : '关闭') +
      '</div><div class="row spread"><label>个人最佳影子车</label>' +
      btn('ghost', read('ghost', true) ? '开启' : '关闭') +
      '</div><div class="row spread"><label>键盘自由练习也启用课堂限时</label>' +
      btn('clock', read('clock', false) ? '开启' : '关闭') +
      '</div><div class="row wrap">' +
      cameras.map((c, i) => btn('cam:' + i, c, i === view.mode ? 'live' : '')).join('') +
      '</div><div class="row">' +
      btn('cars', '试验车库') +
      btn('hide', '纯净画面 · H') +
      btn('fullscreen', '全屏') +
      '</div><small>' +
      world.width +
      ' × ' +
      world.height +
      '　·　' +
      fps +
      ' FPS　·　固定 120 Hz 物理步进</small></div>',
    true,
  )
}
function guide() {
  modal(
    '实训指南',
    '<div class="stack"><p>按 M 选择任务，按 P 进入编程工作台。六项基础挑战均可直接练习或计时。按 L 查看计时榜，按 G 进入车库。</p><p>在 main.py 编写完整程序。可插入空循环，查看接口手册或先观察静止采样。运行后点击场景采集按键。自由驾驶的快捷键在实训中全部断开。</p><p>暂停后可单步推进一个 50 ms 控制周期。拖动时间轴查看输入、指令和响应，停止后编辑重跑。</p><div class="row">' +
      btn('map', '选择任务') +
      btn('code', '进入工作台', 'primary') +
      '</div></div>',
    true,
  )
}
async function restoreCode(i: number, code: string, variant: number) {
  if (!unlocked(i)) {
    note('六项挑战通过后可继续')
    return
  }
  if (i === challenge) await startDuel(true)
  else if (inPort !== (i === 9)) await travelTo(i === 9)
  const prior = read(pref(i), '')
  if (prior !== code) review.retain(i, prior)
  if (i !== challenge) openTask(i, true, variant)
  setText(code)
  log('已从历史版本恢复。原草稿保存在「版本」中。')
}
async function handle(name: string) {
  const [action, key] = name.split(':'),
    i = Number(key)
  if (finishing) return
  if (portLoading) return
  if (
    (cup || (formal() && busy)) &&
    !['stop', 'camera', 'expand', 'tab', 'clear', 'freeze', 'snapshot'].includes(action)
  ) {
    note('比赛已锁定，停止将退出本场。')
    return
  }
  if (action.startsWith('jl')) {
    if (busy) {
      note('请先停止本次运行')
      return
    }
    if (action === 'jlResend') {
      const row = (await vault.entries()).find((r) => r.uid === key)
      if (!row?.challenge || row.rules !== season || !row.success || row.trial || !row.attempt)
        throw Error('仅可补交本档案已通过复核的完整正式记录')
      enqueue(key)
      ranking()
      return
    }
    if (action === 'jlStart') {
      if (!vault.active) await home.menuAction('continue', 0, validLayout, enter)
      await startDuel(true, true)
    } else if (action === 'jlPractice' || action === 'jlRace') await startDuel(action === 'jlPractice')
    else if (sim instanceof ChallengeSim) {
      if (action === 'jlLens') lens(view, sim, () => void startDuel(true))
      if (action === 'jlHome') paddock(sim)
      if (action === 'jlBoard') ranking()
      if (action === 'jlSwap' && trial) {
        rotateFaces()
        await startDuel(true)
        await run()
      }
    }
    return
  }
  if (action === 'cup' && stage === 9) {
    if (busy) {
      note('请先停止本地试车')
      return
    }
    if (!getText().trim()) {
      note('请先编写完整的嘉陵杯程序')
      return
    }
    lobby()
    return
  }
  if (action === 'join' && stage === 9 && !busy) {
    const info = address()
    if (trial) openTask(9, false)
    await run(false, false, info)
    return
  }
  if (home.lounge && inPort && ['map', 'travel', 'free'].includes(action)) {
    await view.usePort(true)
    home.closeMenu()
    useSim(sim)
  }
  if (action === 'port' || action === 'mountain') {
    await travelTo(action === 'port')
    return
  }
  if (action === 'ambient') {
    sound.on = !sound.on
    sound.activate()
    $('lounge').querySelector('button')!.textContent = sound.on ? '◖　环境音开启' : '×　已静音'
    return
  }
  if (
    [
      'pick',
      'restore',
      'create',
      'new',
      'list',
      'continue',
      'backup',
      'removeLocal',
      'removeNow',
      'rename',
      'migrate',
      'showcar',
    ].includes(action)
  ) {
    await home.menuAction(action, i, validLayout, enter)
    if (action === 'rename') schoolLink.init(await vault.entries())
    return
  }
  if (!vault.active) return
  if (action.startsWith('campus')) {
    if (state === 'running') togglePause()
    await schoolLink.handle(action, key)
    return
  }
  if (action === 'switch') {
    recordPosition()
    resetControl()
    cancelChallenge()
    py?.close()
    py = undefined
    room.close()
    await vault.entries()
    rosterLock?.()
    location.reload()
    return
  }
  if (action === 'backdrive') {
    if (inPort) await view.usePort(true)
    home.closeMenu()
    dismiss()
    useSim(sim)
    order()
    return
  }
  if (action === 'account' || action === 'cars') {
    if (stage >= 0) quit()
    recordPosition()
    keys.clear()
    dismiss()
    showSince = clock
    view.shadowCar(undefined, 0)
    view.layout([])
    if (inPort) await view.usePort(false)
    home.render(action === 'account' ? 'manage' : 'garage', car)
    return
  }
  if (action === 'board' || action === 'school') {
    if (action === 'school') profile()
    await home.leaderboard(i, action === 'school')
    return
  }
  if (action === 'ghost' || action === 'clock') {
    save(action, !read(action, action === 'ghost'))
    settings()
    return
  }

  if (ending) {
    if (action === 'newRound') {
      closeEnding()
      bench(true)
      resetTask()
      log('新一轮键盘驾驶 · 限时 20 分钟')
    } else if (action === 'exit') {
      closeEnding()
      quit()
    }
    return
  }
  if (action === 'close') {
    dismiss()
    return
  }
  if (stage >= 0) {
    if (['map', 'records', 'help', 'versions'].includes(action) && state === 'running') togglePause()
    studio.studioAction(action, i)
  }
  if (action === 'versions' || action === 'history') {
    personalArchive()
    await review.versions(action === 'versions' ? stage : i, restoreCode)
    return
  }
  if (action === 'compare') {
    const [a, b] = key.split(',')
    await review.compare(a, b)
    return
  }
  if (action === 'code') openTask(nearOrRecent(), true)
  if (action === 'expand') expand()
  if (action === 'starter') {
    if (!getText().trim()) setText(skeleton)
    else note('骨架仅插入空白文件，当前草稿已保留')
    editor.focus()
  }
  if (action === 'exportPy') download('CARLAB-' + num(stage) + '.py', getText(), true)
  if (action === 'importPy') {
    const file = document.createElement('input')
    file.type = 'file'
    file.accept = '.py,.txt'
    const job = stage
    file.onchange = async () => {
      const f = file.files?.[0]
      if (!f || job !== stage || busy) return
      if (f.size > 100000) return note('文件过大，请选择小于 100 KB 的源文件')
      const text = await f.text()
      if (!busy && job === stage) {
        setText(text)
        log('已打开 ' + f.name + '，可用 Ctrl + Z 撤销')
      }
    }
    file.click()
  }
  if (action === 'run' || action === 'retry') await run()
  if (action === 'pause') togglePause()
  if (action === 'step') {
    if (state === 'paused') {
      keys.clear()
      world.focus()
      one = true
      status('running')
      control()
    } else if (!busy) await run(true)
  }
  if (action === 'reset' || action === 'change') {
    dismiss()
    batch = false
    if (action === 'change') {
      v = i
      variantInput.value = String(i)
    }
    resetTask()
    log('已复位 · ' + variants[stage][v])
  }
  if (action === 'stop') stopTask()
  if (action === 'batch') {
    if (inPort) await travelTo(false)
    openTask(1, true, 1)
    if (!getText().trim()) {
      log('先编写车道保持程序，再从报告页启动两次复测。')
      return
    }
    batch = true
    await run()
  }

  if (action === 'map') {
    if (sim instanceof ChallengeSim) paddock(sim)
    else map()
  }

  if (action === 'drive' && canDrive(i)) {
    if (inPort) await view.usePort(true)
    home.closeMenu()
    car = i
    save('model', car)
    quit()
    changeCam(3, false)
    autoCamera = true
  }
  if (action === 'settings') settings()
  if (action === 'help') guide()
  if (action === 'free' && stage < 0) {
    dismiss()
    return
  }
  if (action === 'free' || action === 'exit') quit()
  if (action === 'travel') {
    quit(i)
    if (inPort) changeCam(0, false)
  }
  if (action === 'task') openTask(i)
  if (action === 'try') openTask(i, true)
  if (action === 'accept') {
    const current = atMission()
    if (current >= 0) openTask(current)
    else map()
  }
  if (action === 'fold') {
    folded = !folded
    order()
  }
  if (action === 'camera') {
    changeCam((view.mode + 1) % cameras.length)
    autoCamera = false
  }
  if (action === 'cam') {
    dismiss()
    changeCam(i)
    autoCamera = false
  }
  if (action === 'quality') {
    quality = i
    save('quality', i)
    view.resolution(i)
    settings()
  }
  if (action === 'sound') {
    sound.on = !sound.on
    save('audio', sound.on)
    sound.activate()
    settings()
  }
  if (action === 'hudcam') {
    showCam = !showCam
    save('hudcam', showCam)
    settings()
  }
  if (action === 'fullscreen') {
    dismiss()
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }
  if (action === 'hide') {
    dismiss()
    $('hud').classList.toggle('hidden')
  }
  if (unlocked(8))
    editLayout(action, key, custom, (value, race) => {
      custom = value
      save('layout', custom)
      if (race) openTask(8, true)
    })
  return archiveAction(action, key, lastReport, openTask, restoreCode, dismiss)
}
variantInput.onchange = () => dispatch('change:' + variantInput.value)
document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')
  if (el) {
    sound.activate()
    sound.cue(650, 0.05, 0.009)
    dispatch(el.dataset.act!)
  }
})
const keyName = (e: KeyboardEvent) =>
  ({ ArrowUp: 'w', ArrowDown: 's', ArrowRight: 'd', ArrowLeft: 'a', ' ': 'space' })[e.key] ??
  e.key.toLowerCase()

window.addEventListener('keydown', (e) => {
  if (finishing) return
  if (isModal()) {
    if (e.key === 'Escape' && !ending) dismiss()
    return
  }
  if (home.lounge) {
    if (e.key === 'Enter' && !e.repeat && document.activeElement?.tagName !== 'BUTTON') {
      if (home.lounge === 'new') dispatch('create')
      if (home.lounge === 'return') dispatch('continue')
      if (home.lounge === 'manage') dispatch('rename')
    }
    if (e.key === 'Escape' && vault.active) dispatch('backdrive')
    return
  }
  if (stage >= 0) {
    if (cup || (formal() && busy)) return
    if (e.key === 'Escape') {
      if (document.body.classList.contains('coding')) studio.focusEditor(false)
      else if (!$('handbook').hidden) show('handbook', false)
      else if (document.body.classList.contains('wideview')) expand()
      else if (state === 'running') togglePause()
      return
    }
    if (e.code === 'F10' && state === 'paused' && focused()) {
      e.preventDefault()
      if (!e.repeat) {
        one = true
        status('running')
        control()
      }
      return
    }
    if ((e.ctrlKey || e.metaKey) && e.code === 'Enter' && !busy) {
      e.preventDefault()
      void run()
      return
    }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') {
      e.preventDefault()
      save(pref(stage), getText())
      note('已保存到本机')
      return
    }
    if (focused() && devices[stage].includes('keys')) {
      if (!e.metaKey && !e.ctrlKey && !e.altKey) e.preventDefault()
      if (!e.repeat) keys.add(e.code)
    }
    return
  }

  const k = keyName(e)
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if (['w', 'a', 's', 'd', 'j', 'space', 'shift'].includes(k)) {
    e.preventDefault()
    keys.add(k)
    sound.activate()
    if (autoCamera && view.mode === 3 && stage === -1) {
      changeCam(0, false)
      autoCamera = false
    }
  }
  if (e.repeat) return
  switch (k) {
    case 'escape':
      dispatch(state === 'running' ? 'pause' : 'settings')
      break
    case 'l':
      dispatch('board:-1')
      break
    case 'p':
      dispatch('code')
      break
    case 'c':
      dispatch('camera')
      break
    case 'm':
      dispatch('map')
      break
    case 'h':
      dispatch('hide')
      break
    case 'e':
      if (stage < 0) dispatch('accept')
      break
    case 'r':
      if (stage < 0) {
        quit(0)
        note(inPort ? '车辆已回到发车位' : '车辆已回到车库')
      } else dispatch('retry')
      break
    case 'f':
      showCam = !showCam
      save('hudcam', showCam)
      break
    case 'b':
      rear = !rear
      showCam = true
      break
    case 'g':
      dispatch('cars')
      break
  }
})

window.addEventListener('keyup', (e) => keys.delete(stage < 0 ? keyName(e) : e.code))
world.onblur = () => {
  keys.clear()
}
window.addEventListener('blur', () => {
  keys.clear()
  sound.update(sim, false)
  if (state === 'running') togglePause()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    keys.clear()
    if (state === 'running') togglePause()
  }
})

world.onpointerdown = (e) => {
  world.setPointerCapture(e.pointerId)
  world.focus()
  sound.activate()
}
world.onpointermove = (e) => {
  if (e.buttons === 1) {
    view.rotate(e.movementX, e.movementY)
    autoCamera = false
  }
}
world.onwheel = (e) => {
  e.preventDefault()
  view.zoom(e.deltaY)
  autoCamera = false
}

function stepGame(delta: number) {
  accumulator = Math.min(0.1, accumulator + delta)
  if (stage < 0) {
    command = keyboard([...keys], sim.p.speed)
    while (accumulator >= dt) {
      sim.step(command)
      accumulator -= dt
    }
    return
  }
  if (state !== 'running') return
  if (!remaining) {
    control()
    return
  }
  while (remaining > 0 && (accumulator >= dt || one)) {
    const phase = sim.phase,
      blocks = sim.blocks
    const lap = sim instanceof ChallengeSim ? sim.lap : 0
    const gates = sim instanceof ChallengeSim ? sim.splits.length : 0
    sim.step(command)
    if (sim instanceof ChallengeSim) {
      if (lap !== sim.lap) view.signs(sim.faces)
      if (sim.message) signal(sim.message)
      if (gates !== sim.splits.length) {
        const mark = teacher()?.splits[gates]
        signal(
          'L' +
            lap +
            ' · S' +
            ((gates % 4) + 1) +
            '　' +
            (mark ? difference(sim.final - mark) : '等待老师发车'),
        )
      }
    }
    if (blocks !== sim.blocks) view.layout(sim.blocks)
    if (stage < 6) {
      const n = splits.length
      split(sim, splits)
      if (n < splits.length && !sim.status) sound.cue(870)
    }
    if (stage === 8 && phase !== sim.phase && !sim.status)
      view.layout(sim.blocks, [custom.points[sim.phase + 1]])
    accumulator -= dt
    remaining--
    if (sim.status) {
      remaining = 0
      break
    }
  }
  if (!remaining) commit()
}
function freeCam() {
  studio.paint(ctx('cam'), view.photograph(rear))
  $('sensorTitle').textContent = rear ? '后视相机' : '前视相机'
  $('reading').textContent = '224 × 126　/　B 切换视角'
}
function roadHud() {
  strip.hidden =
    (stage >= 6 && stage !== 9 && stage !== challenge) ||
    state === 'done' ||
    state === 'ready' ||
    state === 'stopped'
  if (!strip.hidden) {
    const n = splits.length - 1,
      diff = previous?.splits?.[n]
    if (sim instanceof ChallengeSim) {
      strip.innerHTML =
        '<b>L' +
        sim.lap +
        '/' +
        (trial ? 1 : 3) +
        '</b><span>' +
        stamp(sim.final) +
        '</span><span>+' +
        sim.penalties.length * 5 +
        ' s</span><b class="cyan">' +
        (clock < feedTime
          ? str(feed)
          : sim.steps < sim.boostUntil
            ? 'BOOST'
            : (sim.branch || 'S' + ((sim.splits.length % 4) + 1)) +
              ' · ' +
              sim.drifts.length * 100 +
              ' 分') +
        '</b>'
    } else if (sim instanceof PortSim) {
      const start = sim.laps.at(-1) ?? 0
      strip.innerHTML =
        '<b>L' +
        sim.lap +
        ' / 3</b><span>' +
        stamp(sim.steps - start) +
        '</span><span>分段 ' +
        ((sim.sectors.length % 4) + 1) +
        ' / 4</span><b class="cyan">' +
        ['待进站', '入站 ' + fmt(sim.pitHold / 120, 1) + ' s', '待出库', '已出站'][sim.pit] +
        '</b>'
    } else
      strip.innerHTML =
        '<span>' +
        (ranked ? '正式' : '练习') +
        '　' +
        stamp(sim.steps + (legOne?.steps || 0)) +
        '</span>' +
        (n >= 0
          ? '<b>' +
            labels[stage][n] +
            ' ' +
            (diff === undefined ? stamp(splits[n]) : difference(splits[n] - diff)) +
            '</b>'
          : previous
            ? '<small>最佳　' + stamp(previous.steps!) + '</small>'
            : '')
  }
  const active = devices[stage].includes('keys')
  $('focusFlag').textContent = active ? (focused() ? '●  按键采集中' : '点击场景采集按键') : '●  仅程序控制'
  $('speedValue').textContent = fmt(sim.p.speed, 1) + ' m/s'
  $('roadState').textContent =
    (state === 'paused'
      ? '暂停　'
      : state === 'stopped'
        ? '已停车 · 驱动撤销　'
        : state === 'done'
          ? '已结束　'
          : '') +
    fmt(sim.time, 2) +
    ' s　/　' +
    (stage === 0
      ? ['前进越白线', '倒过黄线', '右转入青框并松键'][sim.phase]
      : stage === 8
        ? '检查点 ' + sim.phase + ' / ' + (custom.points.length - 1)
        : cameras[view.mode]) +
    '　·　' +
    fps +
    ' FPS'
  $('camera').textContent = '视角 · ' + cameras[view.mode]
}

function frame(now: number) {
  const elapsed = clamp((now - lastWall) * 0.001, 0, 0.08)
  lastWall = now
  clock += elapsed
  if (home.lounge || !vault.active) {
    if (!document.hidden) {
      view.showcase(clock - showSince, home.model, home.lounge === 'garage')
      sound.update(sim, false, true)
    }
    requestAnimationFrame(frame)
    return
  }
  if (clock > savedAt + 3 && stage < 0) {
    savedAt = clock
    recordPosition()
  }
  if (deadline) updateCountdown()
  if (ending) {
    view.model(sim.id, sim.p, null, elapsed, !!v)
    ending.frame(elapsed)
    sound.update(sim, false)
    requestAnimationFrame(frame)
    return
  }
  const active = (state === 'free' || state === 'running') && !isModal() && !document.hidden
  if (active || (one && state === 'running')) stepGame(elapsed)
  const dusk = !!v && [0, 3, 6, 7, 8].includes(stage)
  view.model(sim.id, sim.p, sim.lead, elapsed, dusk, stage < 0 ? undefined : sim.time)
  if (stage >= 0) {
    view.shadowCar(read('ghost', true) && state !== 'done' ? previous?.ticks : undefined, sim.time)
  }
  view.shoot(sim.p)
  sound.update(sim, active)

  if (clock > refresh) {
    refresh = clock + 0.065
    if (stage >= 0) {
      show('sensorHud', false)
      roadHud()
      if (sim instanceof ChallengeSim) drawRoute(ctx('playMap'), sim.p, sim.p.yaw, true, [], -1, true, true)
      if (state === 'ready' && clock > previewAt) {
        previewAt = clock + 0.17
        preview()
      }
    } else {
      gauge(sim, command, cameras[view.mode])
      drawRoute(ctx('radar'), sim.p, sim.p.yaw, false, [], next(), inPort)
      progress()
      show('sensorHud', showCam)
      if (showCam && !isModal()) freeCam()

      const pressed = [...keys].join('')
      if (oldKeys !== pressed) {
        oldKeys = pressed
        document
          .querySelectorAll<HTMLElement>('[data-key]')
          .forEach((el) => el.classList.toggle('active', keys.has(el.dataset.key!)))
      }
    }
  }
  frameCount++
  if (now - frameStart >= 1000) {
    fps = Math.round((frameCount * 1000) / (now - frameStart))
    frameStart = now
    frameCount = 0
  }
  requestAnimationFrame(frame)
}
view.trophies([])
void home.startMenu().catch((e) => {
  home.render('new')
  home.issue(e.message)
})
$('loading').remove()
requestAnimationFrame(frame)
if (import.meta.env.DEV)
  Object.assign(window, {
    lab: {
      get ticks() {
        return ticks
      },
      get command() {
        return command
      },
      get epoch() {
        return epoch
      },
      room,
      view,
      openTask,
      run,
      handle,
      keys,
      get sim() {
        return sim
      },
      get state() {
        return state
      },
      get fps() {
        return fps
      },
      changeCam,
      editor,
      setup(i: number, m: number, id = 0, d = 0) {
        sim.p = { ...sim.p, ...at(i, d).p, yaw: at(i, d).yaw, pitch: Math.atan(at(i, d).slope) }
        sim.s = i
        sim.id = id
        changeCam(m, false)
      },
    },
  })
