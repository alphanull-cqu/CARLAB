import { Simulation, Command } from './sim'
import type { Pose } from './view'
import { tasks, Layout } from './track'
import { variants } from './programs'
import { num, str, button } from './hud'
export const save = (key: string, x: unknown) => localStorage.setItem('jialing.' + key, JSON.stringify(x))
export function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem('jialing.' + key) ?? 'null') ?? fallback
  } catch {
    return fallback
  }
}
export function download(name: string, x: unknown, plain = false) {
  const a = document.createElement('a')
  a.download = name
  a.href = URL.createObjectURL(
    new Blob([plain ? String(x) : JSON.stringify(x, null, (x as Report)?.ticks?.length > 6000 ? 0 : 2)], {
      type: plain ? 'text/plain;charset=utf-8' : 'application/json',
    }),
  )
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
export function pickFile(callback: (value: any) => void, onError: (why: string) => void) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json'
  input.onchange = async () => {
    try {
      const f = input.files![0]
      if (f.size > 48000000) throw Error('文件过大')
      callback(JSON.parse(await f.text()))
    } catch (e) {
      onError('无法导入 · ' + (e as Error).message)
    }
  }
  input.click()
}
function hash(str: string) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619)
  return (h >>> 0).toString(16).padStart(8, '0')
}
export type Tick = {
  t: number
  vehicle: Pose
  lead: Pose | null
  cmd: Command
  s: number
  d: number
  range: number
  input: import('./python').Inputs
  reads: string[]
  lines: number[]
  plots: Record<string, number>
  log: string[]
  sent: boolean
  executed: number[]
  variables: Record<string, string>
}
export type Report = {
  id: number
  student: string
  course: string
  version: string
  stage: number
  variant: number
  idCar: number
  trial: boolean
  code: string
  hash: string
  success: boolean
  message: string
  stats: ReturnType<Simulation['stats']>
  ticks: Tick[]
  frames: { t: number; src: string; name: string }[]
  layout?: Layout
  source?: string
}
export function report(
  sim: Simulation,
  code: string,
  trial: boolean,
  ticks: Tick[],
  frames: Report['frames'],
): Report {
  return {
    id: Date.now(),
    student: read('student', '本机学生'),
    course: read('course', '山城巡检'),
    version: 'JL-2.0 / 120 Hz',
    stage: sim.stage,
    variant: sim.variant,
    idCar: sim.id,
    trial,
    code,
    hash: hash(code),
    success: sim.success,
    message: sim.status,
    stats: sim.stats(),
    ticks,
    frames,
    layout: sim.stage === 8 ? sim.layout : undefined,
  }
}
const db = new Promise<IDBDatabase>((ok, no) => {
  const req = indexedDB.open('carlab-lab-v2', 1)
  req.onupgradeneeded = () => req.result.createObjectStore('reports', { keyPath: 'id' })
  req.onsuccess = () => ok(req.result)
  req.onerror = () => no(req.error)
})
export async function storeReport(r: Report) {
  const idb = await db
  return new Promise<void>((ok, no) => {
    const tx = idb.transaction('reports', 'readwrite')
    tx.objectStore('reports').put(r)
    tx.oncomplete = () => ok()
    tx.onerror = () => no(tx.error)
  })
}
export async function reports() {
  const idb = await db
  return new Promise<Report[]>((ok, no) => {
    const req = idb.transaction('reports').objectStore('reports').getAll()
    req.onsuccess = () => ok(req.result.reverse())
    req.onerror = () => no(req.error)
  })
}
export const fmt = (v: number, n = 2) => Number(v).toFixed(n)
export function metrics(r: Report) {
  const s = r.stats,
    f = fmt,
    stage = r.stage
  const pairs = [
    ['得分', s.score + ' / 100'],
    ['用时', f(s.time) + ' s'],
    ['行程', f(s.distance) + ' m'],
    ['碰撞 / 越界', s.collisions + ' / ' + s.exits],
  ]
  if (stage === 3) pairs.push(['泊车偏差', f(s.parkError) + ' m'], ['换向次数', String(s.adjustments)])
  else if (stage === 4) pairs.push(['稳定跟车', f(100 * s.stable, 1) + '%'], ['终点车距', f(s.gap) + ' m'])
  else if (stage === 5) pairs.push(['制动余距', f(s.gap) + ' m'], ['峰值速度', f(s.peakSpeed) + ' m/s'])
  else if (stage === 7) pairs.push(['腾空', f(s.airtime) + ' s'], ['落点 X', f(s.landing) + ' m'])
  else if (stage === 6)
    pairs.push(['侧滑时间', f(s.peakSpeed) + ' s'], ['平均横向加速度', f(s.meanLateral) + ' m/s²'])
  else if (stage === 1 || stage === 2)
    pairs.push(['偏移 RMS', f(s.rms) + ' m'], ['最大偏移', f(s.max) + ' m'])
  return (
    '<div class="stats">' +
    pairs.map(([k, v]) => '<div><small>' + k + '</small><b>' + v + '</b></div>').join('') +
    '</div>'
  )
}
export function recordTable(list: Report[]) {
  return (
    '<table><thead><tr><th>学生 / 时间</th><th>项目 · 工况</th><th>版本</th><th>分数</th><th>用时</th><th>证据</th></tr></thead><tbody>' +
    list
      .map(
        (r) =>
          '<tr><td>' +
          str(r.student) +
          '<br><small>' +
          new Date(r.id).toLocaleString('zh-CN') +
          '</small></td><td>' +
          num(r.stage) +
          ' ' +
          tasks[r.stage] +
          ' <small>' +
          (r.trial ? '试跑' : '正式') +
          '</small><br><small>' +
          str(variants[r.stage][r.variant]) +
          '</small></td><td class="mono">' +
          str(r.hash) +
          '</td><td class="' +
          (r.success ? 'cyan' : 'orange') +
          '">' +
          r.stats.score +
          '</td><td>' +
          fmt(r.stats.time) +
          ' s</td><td>' +
          button('detail:' + r.id, '复核') +
          ' ' +
          button('export:' + r.id, '导出') +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table>'
  )
}
export function validReport(r: Report) {
  if (
    !r ||
    r.version !== 'JL-2.0 / 120 Hz' ||
    !Number.isSafeInteger(r.id) ||
    !Number.isInteger(r.stage) ||
    !tasks[r.stage] ||
    !(r.stage === 1 ? [0, 1, 2] : [0, 1]).includes(r.variant) ||
    typeof r.code !== 'string' ||
    r.code.length > 100000 ||
    typeof r.student !== 'string' ||
    typeof r.course !== 'string' ||
    typeof r.message !== 'string' ||
    typeof r.version !== 'string' ||
    typeof r.success !== 'boolean' ||
    !Number.isFinite(r.stats?.score) ||
    hash(r.code) !== r.hash ||
    !Array.isArray(r.ticks) ||
    r.ticks.length > (r.stage === 0 ? 24500 : 6300) ||
    !r.ticks.length ||
    !Array.isArray(r.frames) ||
    !r.frames.every(
      (f) =>
        Number.isFinite(f.t) &&
        typeof f.name === 'string' &&
        /^data:image\/jpeg;base64,[A-Za-z\d+/=]+$/.test(f.src),
    ) ||
    !Object.values(r.stats).every(Number.isFinite) ||
    !r.ticks.every(
      (t, i) =>
        t?.input?.frame === i &&
        Number.isFinite(t.input.time) &&
        Number.isFinite(t.t) &&
        Number.isFinite(t.vehicle?.x) &&
        Number.isFinite(t.vehicle?.z) &&
        Number.isFinite(t.cmd?.v) &&
        Number.isFinite(t.cmd?.steer) &&
        [t.reads, t.lines, t.log, t.executed].every(Array.isArray) &&
        typeof t.variables === 'object' &&
        typeof t.plots === 'object',
    )
  )
    throw Error('报告格式或代码校验异常')
  return r
}
export function csv(list: Report[]) {
  const data = [
    [
      '班级',
      '学生',
      '项目',
      '工况',
      '模式',
      '时间',
      '程序',
      '结果',
      '得分',
      '秒',
      '偏移 RMS',
      '碰撞',
      '越界',
      '稳定比例',
      '余距',
      '泊车精度',
      '换向',
      '说明',
    ],
    ...list.map((r) => [
      r.course,
      r.student,
      tasks[r.stage],
      variants[r.stage][r.variant],
      r.trial ? '试跑' : '正式',
      new Date(r.id).toLocaleString('zh-CN'),
      r.hash,
      r.success ? '通过' : '未通过',
      r.stats.score,
      r.stats.time,
      r.stats.rms,
      r.stats.collisions,
      r.stats.exits,
      r.stats.stable,
      r.stats.gap,
      r.stats.parkError,
      r.stats.adjustments,
      r.message,
    ]),
  ]
  download(
    'CARLAB-班级汇总.csv',
    '\ufeff' +
      data
        .map((row) =>
          row
            .map(
              (v) =>
                '"' +
                String(v)
                  .replace(/^[=+@-]/, "'$&")
                  .replaceAll('"', '""') +
                '"',
            )
            .join(','),
        )
        .join('\r\n'),
    true,
  )
}
