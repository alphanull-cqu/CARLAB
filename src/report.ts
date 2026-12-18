import { Simulation, Command } from './sim'
import type { Pose } from './view'
import { tasks, Layout } from './track'
import { variants } from './programs'
import { $, modal, num, str, button } from './hud'
import { read, owner } from './vault'
export { save, read, storeReport, reports } from './vault'
import { edition, type Entry, stamp } from './race'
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
export function importError(message: string) {
  if ($('why')) $('why').textContent = message
  else if ($('classMsg')) $('classMsg').textContent = message
  else modal('导入失败', str(message), true)
}
export function pickFile(
  callback: (value: any) => void | Promise<void>,
  onError: (why: string) => void,
  multiple = false,
) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json'
  input.multiple = multiple
  input.onchange = async () => {
    try {
      for (const f of Array.from(input.files || [])) {
        if (f.size > 128000000) throw Error('文件过大')
        await callback(JSON.parse(await f.text()))
      }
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
  challenge?: import('./challenge').Score
  modelHash?: string
  playerId?: string
  verified?: boolean
  cup?: {
    laps: number[]
    sectors: number[]
    pit: number
    events: string[]
    receipt?: { number: number; room: string; ok: boolean; steps: number; message: string }
  }
  uid?: string
  studentNo?: string
  attempt?: string
  rules?: string
  steps?: number
  splits?: number[]
  sourceHash?: string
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
    playerId: owner(),
    uid: crypto.randomUUID(),
    studentNo: read('studentNo', ''),
    steps: sim.steps,
    student: read('student', '本机学生'),
    course: read('course', '山城巡检'),
    version: edition,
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
export const fmt = (v: number, n = 2) => Number(v).toFixed(n)
export function metrics(r: Report) {
  const s = r.stats,
    f = fmt,
    stage = r.stage
  const pairs = [
    r.challenge ? ['技巧分', String(r.challenge.drifts.length * 100)] : ['得分', s.score + ' / 100'],
    ['用时', f(s.time) + ' s'],
    ['行程', f(s.distance) + ' m'],
    ['碰撞 / 越界', s.collisions + ' / ' + s.exits],
  ]
  if (r.challenge)
    pairs.push(
      ['罚时', String(r.challenge.penalties.length * 5) + ' s'],
      ['最终时间', r.success ? stamp(r.challenge.final) : '—'],
    )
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
export function recordTable(list: (Report | Entry)[], inbox = false) {
  return (
    '<table><thead><tr><th>学生 / 时间</th><th>项目 · 工况</th><th>版本</th><th>分数</th><th>用时</th><th>证据</th></tr></thead><tbody>' +
    list
      .map(
        (r) =>
          '<tr><td>' +
          str(r.student) +
          '　' +
          str(r.studentNo || '') +
          '<br><small>' +
          new Date(r.id).toLocaleString('zh-CN') +
          '</small></td><td>' +
          num(r.stage) +
          ' ' +
          tasks[r.stage] +
          ' <small>' +
          resultType(r, inbox) +
          '</small><br><small>' +
          str(variants[r.stage][r.variant]) +
          '</small></td><td class="mono">' +
          str(r.hash) +
          '</td><td class="' +
          (r.success ? 'cyan' : 'orange') +
          '">' +
          (r.challenge ? r.challenge.drifts.length * 100 + ' 技巧' : r.stats.score) +
          '</td><td>' +
          fmt(r.challenge ? r.challenge.final / 120 : r.stats.time) +
          ' s</td><td>' +
          button('detail:' + r.uid, '复核') +
          ' ' +
          button('export:' + r.uid, '导出') +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table>'
  )
}
const numericList = (v: unknown, max: number) =>
  Array.isArray(v) && v.length <= max && v.every((n) => Number.isSafeInteger(n) && n >= 0)
function resultType(r: Report | Entry, inbox: boolean) {
  if (r.version !== edition) return '旧版归档'
  if (r.trial) return '练习'
  if (!r.success) return '未通过'
  return r.verified ? (inbox ? '复算通过' : '本地通过') : '待复核'
}
export function validReport(r: Report) {
  if (
    !r ||
    !['JL-2.0 / 120 Hz', edition].includes(r.version) ||
    (r.studentNo !== undefined && typeof r.studentNo !== 'string') ||
    (r.uid !== undefined && (typeof r.uid !== 'string' || !/^[a-zA-Z0-9-]{1,64}$/.test(r.uid))) ||
    (r.playerId !== undefined &&
      (typeof r.playerId !== 'string' || !/^[a-zA-Z0-9-]{1,64}$/.test(r.playerId))) ||
    (r.attempt !== undefined &&
      (typeof r.attempt !== 'string' || !/^[a-zA-Z0-9-]{1,64}$/.test(r.attempt))) ||
    (r.steps !== undefined && (!Number.isSafeInteger(r.steps) || r.steps < 0)) ||
    (r.splits !== undefined && !numericList(r.splits, 12)) ||
    typeof r.trial !== 'boolean' ||
    !Number.isSafeInteger(r.id) ||
    !Number.isInteger(r.stage) ||
    !tasks[r.stage] ||
    !Number.isInteger(r.variant) ||
    !variants[r.stage]?.[r.variant] ||
    typeof r.code !== 'string' ||
    r.code.length > 100000 ||
    typeof r.student !== 'string' ||
    typeof r.course !== 'string' ||
    typeof r.message !== 'string' ||
    typeof r.version !== 'string' ||
    typeof r.success !== 'boolean' ||
    !Number.isFinite(r.stats?.time) ||
    !Number.isFinite(r.stats?.score) ||
    hash(r.code) !== r.hash ||
    !Array.isArray(r.ticks) ||
    r.ticks.length > (r.stage === 0 || r.stage >= 9 ? 144000 : 6300) ||
    !r.ticks.length ||
    (r.challenge !== undefined &&
      (!r.challenge ||
        r.stage !== 10 ||
        !Array.isArray(r.challenge.drifts) ||
        !Array.isArray(r.challenge.branches) ||
        !Array.isArray(r.challenge.penalties) ||
        !numericList(r.challenge.splits, 12) ||
        !Number.isSafeInteger(r.challenge.final))) ||
    (r.cup !== undefined &&
      (!numericList(r.cup?.laps, 3) ||
        !numericList(r.cup?.sectors, 12) ||
        !Number.isInteger(r.cup.pit) ||
        !Array.isArray(r.cup.events) ||
        r.cup.events.some((x) => typeof x !== 'string'))) ||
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
export function csv(list: (Report | Entry)[], inbox = false) {
  const data = [
    [
      '班级',
      '姓名',
      '学号',
      '项目',
      '工况',
      '模式',
      '时间',
      '程序',
      '结果',
      '轨迹复核',
      '得分',
      '秒',
      '计时',
      '分段累计步数',
      '挑战编号',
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
      r.studentNo || '',
      tasks[r.stage],
      variants[r.stage][r.variant],
      r.trial ? '试跑' : '正式',
      new Date(r.id).toLocaleString('zh-CN'),
      r.hash,
      r.success ? '通过' : '未通过',
      resultType(r, inbox),
      r.challenge ? r.challenge.drifts.length * 100 : r.stats.score,
      r.stats.time,
      r.challenge ? stamp(r.challenge.final) : r.steps ? stamp(r.steps) : '',
      (r.challenge?.splits ?? r.splits)?.join('/') || '',
      r.attempt || '',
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
  exportCSV('CARLAB-成绩汇总.csv', data)
}
export function exportCSV(filename: string, data: (string | number)[][]) {
  download(
    filename,
    '\ufeff' +
      data
        .map((row) =>
          row
            .map(
              (v) =>
                '"' +
                String(v)
                  .replace(/^\s*[=+@-]/, "'$&")
                  .replaceAll('"', '""') +
                '"',
            )
            .join(','),
        )
        .join('\r\n'),
    true,
  )
}
