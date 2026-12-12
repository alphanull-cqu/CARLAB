import './style.css'
import * as studio from './studio'
import { pref, getText, setText, log, editor } from './studio'
import { devices, variants, instructions, skeleton, criteria, reflection } from './programs'
import { rad } from './track'
import { Python, Output, measure, action as commandFrom } from './python'
import { createView, cameras } from './view'
import { tasks, names, at, starts, Layout, sample, clamp, cones } from './track'
import { Simulation, keyboard, idle, spawn, range, dt } from './sim'
import {
  $,
  str,
  show,
  code,
  button as btn,
  num,
  initHud,
  modal,
  note,
  ctx,
  drawRoute,
  gauge,
  drawLayout,
} from './hud'
import {
  Report,
  Tick,
  report,
  reports,
  storeReport,
  recordTable,
  metrics,
  save,
  read,
  download,
  pickFile,
  validReport,
  csv,
  fmt,
} from './report'
import { Classroom } from './classroom'
import { AudioBus } from './sound'
import { explosion } from './gameover'

initHud()
const world = $<HTMLCanvasElement>('world')
const view = createView(world)
const sound = new AudioBus()
studio.mount()
const variantInput = studio.variant()
const keys = new Set<string>()
const vehicleNames = names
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
let previewAt = 0

let ticks: Tick[] = [],
  frames: Report['frames'] = [],
  lastReport: Report | undefined,
  archive: Report[] = []
let lastWall = performance.now(),
  accumulator = 0,
  clock = 0,
  refresh = 0,
  frameCount = 0,
  fps = 0,
  frameStart = 0,
  quality = read('quality', 1)
const keyLegend = $('keys').innerHTML
const room = new Classroom(() => {
  if ($('classMsg')) $('classMsg').textContent = room.notice
  else note(room.notice)
  if ($('members'))
    $('members').textContent = room.online.length + ' 人在线　' + room.online.map((l) => l.name).join(' · ')
  if ($('pairOut')) $<HTMLTextAreaElement>('pairOut').value = room.out
  if ($('job'))
    $('job').innerHTML = room.job
      ? btn(
          'receive',
          str(room.job.course) +
            ' · ' +
            tasks[room.job.stage] +
            ' / ' +
            str(variants[room.job.stage][room.job.variant]) +
            '　开始作业',
          'live',
        )
      : ''
})
const unlocked = (i: number) =>
  i < 0 ||
  i === 0 ||
  (i >= 6 && i < 8) ||
  (i === 8 && completed.length === 6) ||
  (i > 0 && i < 6 && completed.includes(i - 1))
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
    note(String(e))
  })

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
    })
    .catch((e) => {
      if (worker === py) {
        $('pyState').textContent = '加载失败'
        log(e.message, true)
      }
    })
}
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
  if (notify) note('视角　/　' + cameras[i], 1350)
}
function fit() {
  const c = stage === 3 ? 2 : stage === 0 ? 2 : 0
  changeCam(c, false)
}
function useSim(s: Simulation) {
  sim = s
  view.layout(s.blocks, s.stage === 8 ? [custom.points[1]] : [])
  view.model(sim.id, sim.p, sim.lead, 0, !!v && [0, 3, 6, 7, 8].includes(stage))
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
  if (stage !== 0 || deadline) return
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
  if (ticks.length) {
    const record = (lastReport = report(sim, program, trial, ticks, frames))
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
  beginChallenge()
  resetControl()
  useSim(new Simulation(stage, v, car, custom))
  ticks = []
  frames = []
  studio.clearTrace(ticks)
  status('ready')
  preview()
  warm()
}
function openTask(i: number, practice = false, version = 0) {
  if (!Number.isInteger(i) || !tasks[i] || !Number.isInteger(version) || !variants[i][version]) return
  if (i !== 0) cancelChallenge()
  if (stage < 0) parked = sim
  dismiss()
  resetControl()
  stage = i
  trial = practice || i >= 6
  v = version
  batch = false
  studio.setup(i, trial, v, read(pref(i), ''))
  bench(true)
  resetTask()
}
function quit(goTo?: number) {
  cancelChallenge()
  dismiss()
  resetControl()
  batch = false

  let s = parked ?? new Simulation(-1, 0, car)
  if (goTo !== undefined) {
    s = new Simulation(-1, 0, car)
    s.p = spawn(goTo, 0, custom)
    s.s = starts[goTo]
    s.origin = { ...s.p }
  } else if (!trial && stage >= 0 && sim.success) {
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
async function run(single = false) {
  if (stage < 0 || busy) return
  const code = getText()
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
  resetTask()
  const id = epoch
  busy = true
  one = single
  program = code
  status('starting')
  $('console').textContent = ''
  log('▶ main.py  ·  ' + variants[stage][v] + '  /  20 Hz')
  world.focus()
  try {
    const out = await py!.start(program, devices[stage], studio.tracing())
    if (id !== epoch || terminal(out)) return
    opened = out.opened
    status('running')
    lastWall = performance.now()
    control()
  } catch (e) {
    if (id === epoch) stopTask((e as Error).message, true)
  }
}
function togglePause() {
  if (state === 'paused') {
    keys.clear()
    one = false
    world.focus()
    accumulator = 0
    status('running')
  } else if (state === 'running') {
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

function atMission() {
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
          btn(
            'accept',
            code('E') + '　' + (near >= 6 ? '独立练习' : completed.includes(near) ? '再次挑战' : '接受委托'),
            'primary',
          )
        : '<p>沿园区道路驶向下一个试验点，或展开地图选择起点。</p>' +
          btn('map', code('M') + '　查看园区地图', 'primary'))
  lastHint = near
  progress()
}
function progress() {
  const near = atMission()
  if (lastHint !== near) {
    order()
    return
  }
  const i = near >= 0 ? near : next()
  $('progress').textContent =
    near >= 0
      ? (near >= 6 ? '操控练习' : '正式委托') + '　/　' + (completed.includes(i) ? '已完成' : '可接取')
      : i === 8
        ? '开放探索'
        : '距起点 ' + Math.round(range(sim.p, spawn(i))) + ' m'
}
let calculating = false
function control() {
  if (state !== 'running' || calculating || pending || remaining || isModal()) return
  const id = epoch,
    dev = devices[stage]
  const cameras = opened.filter((n) => dev.includes(n) && (n === 'front' || n === 'rear'))
  const photos: Record<string, Uint8Array> = {}
  const input = measure(sim, dev, [...keys], focused(), ticks.length, cameras)
  view.model(sim.id, sim.p, sim.lead, 0, !!v && [0, 3, 6, 7, 8].includes(stage))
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
      const keyed = input.keys?.some((k) => reads.includes('key:' + k)) ?? false
      sim.released = !input.keys?.length
      sim.usedKeys ||= keyed
      sim.keyedMotion[0] ||= keyed && command.v > 0 && sim.phase === 0
      sim.keyedMotion[1] ||= keyed && command.v < 0 && sim.phase === 1
      sim.keyedMotion[2] ||= keyed && command.steer > 0 && sim.phase === 2
      if (reads.includes('front') && photos.front) {
        sim.cameraFrames++
        sim.usedCamera = true
      }
      sim.readRadar ||= reads.includes('radar')
      sim.readUltra ||=
        stage === 3 ? reads.includes('ultra:right') : reads.some((x) => x.startsWith('ultra:'))
      pending = { c: { input, photos, images: out.images }, out }
      remaining = 6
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
  c.tick = t
  studio.record(c)
  captureFrame(c)
  if (sim.status) {
    finish()
    return
  }
  const breakAt = studio.breakpoint()
  if (breakAt && t.executed.includes(breakAt)) {
    one = true
    studio.jump(breakAt)
    log('断点 · 第 ' + breakAt + ' 行已执行，本周期 #' + t.input.frame + ' 结束')
  }
  if (one) {
    one = false
    status('paused')
    accumulator = 0
    return
  }
  control()
}
function finish() {
  if (stage === 0) cancelChallenge()
  const record = (lastReport = report(sim, program, trial, ticks, frames))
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
  status('done')
  storeReport(record).catch(() => note('报告写入失败，请手动导出'))
  const required = stage === 1 ? [1, 2] : stage === 2 ? [0, 1] : [v]
  const stamp = 'lab2.passed.' + stage
  const passed = read<{ code: string; variants: number[] }>(stamp, { code: '', variants: [] })
  if (passed.code !== program) {
    passed.code = program
    passed.variants = []
  }
  if (!trial && sim.success && !passed.variants.includes(v)) {
    passed.variants.push(v)
    save(stamp, passed)
  }
  const missing = required.find((k) => !passed.variants.includes(k))
  if (!trial && sim.success && missing === undefined && stage < 6 && !completed.includes(stage)) {
    completed.push(stage)
    save('progress', completed)
  }
  log(sim.status, !sim.success)
  sound.tone(sim.success)
  if (batch && stage === 1 && v === 1) {
    v = 2
    variantInput.value = '2'
    warm()
    void run()
    return
  }
  batch = false
  const more = sim.success && !trial && missing !== undefined
  const hint = more
    ? '同版待测 · ' + variants[stage][missing!]
    : sim.success && !trial
      ? '委托完成 · 返回园区可继续下一项'
      : ''
  modal(
    num(stage) + '　' + tasks[stage],
    '<div class="stack"><h2 class="' +
      (sim.success ? 'cyan' : 'orange') +
      '">' +
      (sim.success ? '本工况通过' : '本次未通过') +
      '</h2><p>' +
      str(sim.status) +
      '</p>' +
      metrics(record) +
      '<strong>' +
      hint +
      '</strong><p>' +
      reflection[stage] +
      '</p><div class="row wrap">' +
      btn('detail:' + record.id, '复核') +
      btn('close', '查看帧') +
      btn('retry', '重新运行') +
      (more ? btn('change:' + missing, '下一工况', 'primary') : '') +
      btn('exit', '返回园区') +
      '</div></div>',
    true,
  )
  warm()
}

function map() {
  const rows = tasks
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
        (completed.includes(i) ? '已完成' : !enabled ? '未解锁' : practice ? '练习' : '可接取') +
        '</small></div>' +
        (i === 8
          ? enabled
            ? btn('builder', '编辑挑战')
            : ''
          : btn('travel:' + i, '前往', 'flat') + btn('try:' + i, '试跑')) +
        (enabled ? btn('task:' + i, practice ? '开始' : '接取', 'primary') : '') +
        '</div>'
      )
    })
    .join('')
  modal(
    '嘉陵折岸　<small>园区地图　/　委托 ' + completed.length + ' · 6</small>',
    '<div class="cols"><div class="stack"><canvas class="maparea" id="fullmap" width="850" height="850"></canvas><div class="row spread"><small>点击编号可前往起点　·　橙色为下一项委托</small>' +
      btn('cars', '车库 · ' + names[car]) +
      '</div></div><div class="stack"><div class="tasklist">' +
      rows +
      '</div><small>试跑不改变正式进度，每项任务独立保存自己的 Python 程序。</small><div class="row">' +
      btn('free', '自由驾驶', 'live') +
      btn('classroom', '教学与作业') +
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
function garage() {
  modal(
    '试验车库',
    '<div class="stack">' +
      vehicleNames
        .map(
          (name, i) =>
            '<div class="card row spread"><div><h3 class="' +
            (i === car ? 'orange' : '') +
            '">' +
            name +
            '</h3><small>' +
            ['基础型　/　最高 75.6 km/h', '宽胎护板　/　最高 68.4 km/h', '低重心　/　最高 97.2 km/h'][i] +
            '</small></div>' +
            (canDrive(i)
              ? btn('drive:' + i, i === car ? '正在使用' : '换车', 'primary')
              : '<small>' + (i === 1 ? '通过施工绕行' : '完成六项委托') + '</small>') +
            '</div>',
        )
        .join('') +
      '<small>切换车辆将回到园区驾驶，当前正式代码会自动保存。</small></div>',
    true,
  )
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
    '<div class="stack"><p>按 M 选择任务，按 P 进入编程工作台。试跑可以直接练习各项委托，正式委托按序解锁。</p><p>在 main.py 编写完整程序。可插入空循环，查看接口手册或先观察静止采样。运行后点击场景采集按键。自由驾驶的快捷键在实训中全部断开。</p><p>暂停后可单步推进一个 50 ms 控制周期。拖动时间轴查看输入、指令和响应，停止后编辑重跑。</p><div class="row">' +
      btn('map', '选择任务') +
      btn('code', '进入工作台', 'primary') +
      '</div></div>',
    true,
  )
}
async function records() {
  archive = await reports()
  modal(
    '实训报告　<small>' + archive.length + ' 份本地记录</small>',
    '<div class="stack"><div class="row wrap">' +
      btn('classroom', '班级作业') +
      btn('importReport', '导入报告') +
      btn('csv', '导出汇总') +
      btn('batch', '本机草稿 · 左右复测', 'primary') +
      '</div>' +
      (archive.length
        ? recordTable(archive)
        : '<div class="card">尚无试跑记录。完成或驶出任务边界后，报告会自动保存在这里。</div>') +
      '</div>',
  )
}
function detail(r: Report) {
  const frame = r.ticks[0]
  modal(
    '复核　/　' +
      tasks[r.stage] +
      '　<small>' +
      str(variants[r.stage][r.variant]) +
      ' · ' +
      str(r.hash) +
      ' · 控制延迟 P95 ' +
      fmt(r.stats.controlP95ms ?? 0, 1) +
      ' ms</small>',
    '<div class="stack"><div class="row spread"><b class="' +
      (r.success ? 'cyan' : 'orange') +
      '">' +
      str(r.message) +
      '</b><small>' +
      str(r.student) +
      ' · ' +
      str(r.version) +
      '</small></div>' +
      metrics(r) +
      '<div class="cols"><div><canvas id="trail" width="700" height="700" class="maparea"></canvas><input id="scrub" type="range" min="0" max="' +
      Math.max(0, r.ticks.length - 1) +
      '" value="0"><div class="row spread">' +
      btn('play', '▶ 轨迹回放') +
      '<small id="moment"></small></div></div><div class="stack"><div id="reviewFrames" style="display:flex;flex-wrap:wrap"></div><div id="command" class="card mono"></div><details><summary>程序 · ' +
      str(r.hash) +
      '</summary><pre>' +
      str(r.code) +
      '</pre></details><div class="row">' +
      btn('records', '全部记录') +
      btn('export:' + r.id, '导出 JSON', 'primary') +
      btn('reuse:' + r.id, '载入试跑') +
      (room.online.some((l) => l.student) ? btn('submit:' + r.id, '提交教师', 'live') : '') +
      '</div></div></div></div>',
  )
  const scrub = $<HTMLInputElement>('scrub')
  function render() {
    const j = +scrub.value,
      t = r.ticks[j] ?? frame
    if (!t) return

    const a = r.frames.filter((f) => Math.abs(f.t - t.input.time) < 0.001)
    $('reviewFrames').innerHTML = a.length
      ? a
          .map(
            (f) =>
              '<div style="width:50%"><small>' +
              str(f.name) +
              '</small><img alt="采样帧" style="width:100%" src="' +
              str(f.src) +
              '"></div>',
          )
          .join('')
      : '<small>本帧未存图 · 每秒采集一次，当前显示同一帧数据</small>'

    drawRoute(
      ctx('trail'),
      t.vehicle,
      t.vehicle.yaw,
      true,
      r.ticks.slice(0, j + 1).map((q) => q.vehicle),
    )
    $('moment').textContent = fmt(t.t) + ' / ' + fmt(r.stats.time) + ' s'

    $('command').textContent =
      `#${t.input.frame}  ${fmt(t.input.time)} s   读取 ${t.reads.join(' · ') || '无'}
调用行  ${t.lines.join(' ← ') || '无'}    ${t.sent ? fmt(t.cmd.v) + ' m/s · ' + fmt(t.cmd.steer * rad, 3) + ' rad' : '无指令'} ${t.cmd.brake ? '制动' : t.cmd.hand ? '手刹' : ''}
执行行  ${t.executed.join(' → ')}\n局部量  ${JSON.stringify(t.variables)}\n响应    ${fmt(t.input.speed)} → ${fmt(t.vehicle.speed)} m/s  ·  ${fmt(t.input.steering, 3)} → ${fmt(t.vehicle.steer, 3)} rad
复盘偏移  ${fmt(t.d)} m   /   日志  ${t.log.join(' ')}
${JSON.stringify(t.plots)}
${JSON.stringify(t.input, (_k, v) => (typeof v === 'number' ? +v.toFixed(4) : v))}`
    $('command').style.cssText =
      'white-space:pre-wrap;overflow-wrap:anywhere;max-height:220px;overflow:auto;user-select:text'
  }
  scrub.oninput = render
  render()
  const play = document.querySelector<HTMLButtonElement>('[data-act=play]')!
  let playing = false
  play.onclick = () => {
    playing = !playing
    play.textContent = playing ? '暂停' : '▶ 轨迹回放'
    if (!playing) return
    if (+scrub.value >= +scrub.max) scrub.value = '0'
    const timer = setInterval(() => {
      if (!playing || !scrub.isConnected) {
        clearInterval(timer)
        return
      }
      scrub.value = String(+scrub.value + 1)
      render()
      if (+scrub.value >= +scrub.max) {
        playing = false
        play.textContent = '▶ 轨迹回放'
        clearInterval(timer)
      }
    }, 50)
  }
}
function classroom() {
  modal(
    '班级与作业',
    '<div class="stack"><p>教师选择工况并导出作业单。学生导入后运行自己的程序，将报告 JSON 交给教师。教师导入多份报告后可复核关键帧、导出成绩汇总。</p><label>班级 / 课程</label><input id="course" type="text" maxlength="48" value="' +
      str(read('course', '山城巡检')) +
      '"><label>学生姓名或编号</label><input id="student" type="text" maxlength="36" value="' +
      str(read('student', '本机学生')) +
      '"><div class="row">' +
      btn('connect', '课堂直连', 'live') +
      btn('profile', '保存身份') +
      btn('importWork', '导入作业') +
      btn('importReport', '导入报告') +
      '</div><label>教师指定工况</label><select id="assigned">' +
      tasks
        .slice(0, 6)
        .map((t, i) =>
          variants[i]
            .map((name, j) => '<option value="' + i + ',' + j + '">' + t + ' · ' + str(name) + '</option>')
            .join(''),
        )
        .join('') +
      '</select><div class="row">' +
      btn('assign', '导出作业单', 'primary') +
      btn('broadcast', '在线发布') +
      btn('grades', '班级成绩') +
      btn('csv', '导出汇总') +
      '</div><div id="classMsg" class="cyan"></div></div>',
    true,
  )
}
function network() {
  modal(
    '课堂直连　/　局域网',
    '<div class="stack"><p>教师为每名学生生成一份邀请。学生粘贴邀请并生成应答，教师再粘贴应答完成配对。双方保持页面打开，使用班级面板发布作业，学生在报告复核页提交。不支持直连的网络可交换 JSON 文件。</p><div class="row">' +
      btn('newInvite', '教师生成邀请', 'primary') +
      btn('disconnect', '断开全部') +
      btn('classroom', '班级面板') +
      '</div><textarea rows="2" id="pairIn" placeholder="粘贴对方的邀请或应答"></textarea><div class="row">' +
      btn('pair', '载入配对码', 'live') +
      btn('copyPair', '复制下方本机码') +
      '</div><textarea readonly rows="2" id="pairOut"></textarea><span class="muted" id="members"></span><span id="classMsg" class="cyan"></span><div id="job"></div></div>',
    true,
  )
  room.update()
}
function profile() {
  save('student', $<HTMLInputElement>('student').value.slice(0, 36) || '本机学生')
  save('course', $<HTMLInputElement>('course').value.slice(0, 48) || '山城巡检')
  $('classMsg').textContent = '已保存在本机'
}
let draft: Layout = structuredClone(custom),
  brush = 'point',
  history: Layout[] = []
function builder() {
  if (!unlocked(8)) return
  modal(
    '滨江操控场　/　挑战编辑器',
    '<div class="stack"><div class="row wrap"><input id="trackName" maxlength="30" type="text" value="' +
      str(draft.name) +
      '">' +
      ['起点', '检查点', '终点', '锥桶', '横围挡', '竖围挡']
        .map((label, i) => btn('brush:' + i, label, brush === String(i) ? 'live' : ''))
        .join('') +
      btn('undo', '撤销') +
      '</div><canvas id="layout" class="maparea" width="860" height="396"></canvas><small>点击布置。S 是起点，F 是终点。黄色为跳台，青色为着地区。检查点依次插在终点之前。</small><div class="row wrap">' +
      btn('blank', '清空障碍与检查点') +
      btn('importLayout', '导入') +
      btn('exportLayout', '导出') +
      btn('saveLayout', '保存') +
      btn('race', '保存并开始', 'primary') +
      '</div><p id="why"></p></div>',
  )
  const c = ctx('layout')
  drawLayout(c, draft)
  $<HTMLInputElement>('trackName').oninput = (e) => (draft.name = (e.target as HTMLInputElement).value)
  c.canvas.onclick = (e) => {
    const r = c.canvas.getBoundingClientRect(),
      x = Math.round(((e.clientX - r.left) / r.width) * 143.33 - 68),
      z = Math.round(((e.clientY - r.top) / r.height) * 66 + 91)
    if (x < -63 || x > 71 || z < 96 || z > 152) return
    history.push(structuredClone(draft))
    if (brush === '0') draft.points[0] = { x, z }
    else if (brush === '2') draft.points[draft.points.length - 1] = { x, z }
    else if (+brush >= 3)
      draft.items.push({
        x,
        z,
        kind: brush === '3' ? 'cone' : 'barrier',
        yaw: brush === '5' ? Math.PI / 2 : 0,
        w: brush === '3' ? 0.62 : 5.4,
        l: brush === '3' ? 0.62 : 0.85,
      })
    else draft.points.splice(-1, 0, { x, z })
    drawLayout(c, draft)
  }
}
function validLayout(a: Layout) {
  if (
    !a ||
    !Array.isArray(a.points) ||
    a.points.length < 2 ||
    a.points.length > 50 ||
    !Array.isArray(a.items) ||
    a.items.length > 100 ||
    typeof a.name !== 'string'
  )
    throw Error('布局须有 2 到 50 个导航点，最多 100 个障碍')
  for (const p of [...a.points, ...a.items])
    if (!(Number.isFinite(p.x) && Number.isFinite(p.z) && p.x >= -63 && p.x <= 71 && p.z >= 96 && p.z <= 152))
      throw Error('坐标超出操控场')
  for (const p of a.points)
    if (cones.some((b) => range(b, p) < 2.55) || (p.x > 10 && p.x < 25 && Math.abs(p.z - 140) < 5))
      throw Error('导航点须避开固定锥桶和跳台')
  for (const b of a.items)
    if (
      !['cone', 'barrier'].includes(b.kind) ||
      ![b.w, b.l, b.yaw].every(Number.isFinite) ||
      b.w < 0.4 ||
      b.w > 7 ||
      b.l < 0.4 ||
      b.l > 1 ||
      a.points.some((p) => range(b, p) < b.w / 2 + 2.35)
    )
      throw Error('障碍尺寸异常或遮挡检查点')
  for (let i = 1; i < a.points.length; i++)
    if (range(a.points[i - 1], a.points[i]) < 5) throw Error('相邻检查点至少间隔 5 m')
  return a
}
async function handle(name: string) {
  const [action, key] = name.split(':'),
    i = Number(key)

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
    if (['map', 'records', 'help'].includes(action) && state === 'running') togglePause()
    studio.studioAction(action, i)
  }
  if (action === 'code') openTask(next() < 8 ? next() : 0)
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
    openTask(1, true, 1)
    if (!getText().trim()) {
      log('先编写车道保持程序，再从报告页启动两次复测。')
      return
    }
    batch = true
    await run()
  }

  if (action === 'map') map()
  if (action === 'cars') garage()
  if (action === 'drive' && canDrive(i)) {
    car = i
    save('model', car)
    quit()
    changeCam(3, false)
    autoCamera = true
  }
  if (action === 'settings') settings()
  if (action === 'classroom') classroom()
  if (action === 'help') guide()
  if (action === 'free' || action === 'exit') quit()
  if (action === 'travel') quit(i)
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
  if (action === 'records') await records()
  if (action === 'grades') {
    profile()
    archive = (await reports()).filter((r) => r.course === read('course', '山城巡检'))
    modal(
      '班级成绩　/　' + str(read('course', '山城巡检')),
      '<div class="stack"><div class="row">' +
        btn('classroom', '班级作业') +
        btn('classCSV', '导出本班成绩', 'primary') +
        '</div>' +
        recordTable(archive) +
        '</div>',
    )
  }
  if (action === 'classCSV') csv(archive)
  if (['detail', 'export', 'reuse'].includes(action)) {
    const r = lastReport?.id === i ? lastReport : archive.find((e) => e.id === i)!
    if (!r) return
    if (action === 'detail') detail(r)
    if (action === 'export') download('CARLAB-' + num(r.stage) + '-' + r.hash + '-' + r.id + '.json', r)
    if (action === 'reuse') {
      openTask(r.stage, true, r.variant)
      setText(r.code)
      log('已载入报告程序，请检查后手动运行')
    }
  }
  if (action === 'profile') profile()
  if (action === 'connect') {
    profile()
    network()
  }
  if (action === 'newInvite') {
    try {
      await room.invite()
    } catch (e) {
      room.say(String(e))
    }
  }
  if (action === 'pair') {
    try {
      await room.pair($<HTMLTextAreaElement>('pairIn').value, read('student', '本机学生'))
    } catch {
      room.say('配对失败，请检查两端的邀请和应答码是否对应')
    }
  }
  if (action === 'disconnect') room.close()
  if (action === 'copyPair') {
    const el = $<HTMLTextAreaElement>('pairOut')
    el.select()
    try {
      await navigator.clipboard.writeText(el.value)
      room.say('已复制到剪贴板')
    } catch {
      room.say('请按 Ctrl+C 复制')
    }
  }
  if (action === 'receive' && room.job) {
    save('course', room.job.course)
    openTask(room.job.stage, true, room.job.variant)
  }
  if (action === 'broadcast') {
    profile()
    const [stage, variant] = $<HTMLSelectElement>('assigned').value.split(',').map(Number)
    room.broadcast({ stage, variant, course: read('course', '山城巡检') })
  }
  if (action === 'submit') {
    const r = lastReport?.id === i ? lastReport : archive.find((r) => r.id === i)
    if (r) {
      try {
        room.submit(r)
        network()
      } catch (e) {
        modal('提交失败', str(e), true)
      }
    }
  }
  if (action === 'assign') {
    profile()
    const [stage, variant] = $<HTMLSelectElement>('assigned').value.split(',').map(Number)
    download('作业-' + tasks[stage] + '.json', {
      course: read('course', '山城巡检'),
      version: 'JL-2.0',
      stage,
      variant,
      brief: instructions[stage],
      criteria: criteria[stage],
    })
  }
  const bad = (message: string) => {
    if ($('why')) $('why').textContent = message
    else if ($('classMsg')) $('classMsg').textContent = message
    else modal('导入失败', str(message), true)
  }
  if (action === 'importWork') {
    profile()
    pickFile((val) => {
      if (
        val.version !== 'JL-2.0' ||
        !Number.isInteger(val.stage) ||
        !tasks[val.stage] ||
        !(val.stage === 1 ? [0, 1, 2] : [0, 1]).includes(val.variant) ||
        val.stage > 5
      )
        throw Error('作业工况不匹配')
      save('course', String(val.course).slice(0, 48))
      openTask(val.stage, true, val.variant)
      log('请完成试跑并导出实训报告')
    }, bad)
  }
  if (action === 'csv') csv(await reports())
  if (action === 'importReport')
    pickFile((val) => {
      const r = validReport(val)
      storeReport(r)
        .then(records)
        .catch((e) => bad(String(e)))
    }, bad)
  if (action === 'builder') {
    history = []
    brush = '1'
    draft = structuredClone(custom)
    builder()
  }
  if (action === 'brush') {
    brush = key
    builder()
  }
  if (action === 'undo') {
    draft = history.pop() ?? draft
    builder()
  }
  if (action === 'blank') {
    history.push(structuredClone(draft))
    draft.items = []
    draft.points = [draft.points[0], draft.points.at(-1)!]
    builder()
  }
  if (action === 'importLayout')
    pickFile((val) => {
      history.push(structuredClone(draft))
      draft = validLayout(val)
      builder()
    }, bad)
  if (['exportLayout', 'saveLayout', 'race'].includes(action)) {
    try {
      validLayout(draft)
    } catch (e) {
      bad(String(e))
      return
    }
    if (action === 'exportLayout') download('滨江挑战.json', draft)
    else {
      custom = structuredClone(draft)
      save('layout', custom)
      $('why').textContent = '已保存'
      if (action === 'race') openTask(8, true)
    }
  }
}
variantInput.onchange = () => {
  v = +variantInput.value
  batch = false
  resetTask()
  log(variants[stage][v])
}
document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')
  if (el) {
    sound.activate()
    dispatch(el.dataset.act!)
  }
})
const keyName = (e: KeyboardEvent) =>
  ({ ArrowUp: 'w', ArrowDown: 's', ArrowRight: 'd', ArrowLeft: 'a', ' ': 'space' })[e.key] ??
  e.key.toLowerCase()

window.addEventListener('keydown', (e) => {
  if (isModal()) {
    if (e.key === 'Escape' && !ending) dismiss()
    return
  }
  if (stage >= 0) {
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
        note('车辆已回到车库')
      } else dispatch('retry')
      break
    case 'f':
      showCam = !showCam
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
    const phase = sim.phase
    sim.step(command)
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
  view.model(sim.id, sim.p, sim.lead, elapsed, dusk)
  view.shoot(sim.p)
  sound.update(sim, active)

  if (clock > refresh) {
    refresh = clock + 0.065
    if (stage >= 0) {
      show('sensorHud', false)
      roadHud()
      if (state === 'ready' && clock > previewAt) {
        previewAt = clock + 0.17
        preview()
      }
    } else {
      gauge(sim, command, cameras[view.mode])
      drawRoute(ctx('radar'), sim.p, sim.p.yaw, false, [], next())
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
sound.on = read('audio', true)
view.resolution(quality)
changeCam(3, false)
order()
view.model(sim.id, sim.p, null, 0)
view.shoot(sim.p)
$('loading').remove()
world.focus()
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
