import { challenge } from './challenge'
import type { Entry } from './race'
import { $, str, button as b, modal, num, ctx, drawRoute } from './hud'
import { tasks, rad } from './track'
import { variants } from './programs'
import * as db from './vault'
import { stamp, difference, results, labels } from './race'
import { type Report, fmt } from './report'

const elapsed = (r: Report | Entry) => r.challenge?.final ?? r.steps ?? Math.round(r.stats.time * 120)
type Copy = { stage: number; code: string }
export function retain(i: number, code: string) {
  if (!code.trim()) return
  const list = db.read<Copy[]>('versions', [])
  if (!list.some((v) => v.stage === i && v.code === code))
    db.save('versions', [{ stage: i, code }, ...list])
}
export async function versions(current: number, restore: (i: number, s: string, v: number) => void) {
  const all = await db.entries(),
    best = results(all),
    backups = db.read<Copy[]>('versions', [])
  const i = current >= 0 ? current : (all[0]?.stage ?? db.read('recent', 0))
  const entries = all.filter((r) => r.stage === i)
  modal(
    '程序版本　<small>当前档案　 /　 ' + str(db.active!.name) + '</small>',
    '<div class="stack"><div class="row wrap">' +
      tasks.map((t, j) => b('history:' + j, num(j) + ' ' + t, i === j ? 'primary' : '')).join('') +
      '</div>' +
      '<div class="row"><b>' +
      tasks[i] +
      '</b><span class="grow"></span><small>勾选同工况的两次运行</small><button id="pairRuns" class="live">对比运行</button></div><small class="orange" id="pairError"></small>' +
      backups
        .map((v, j) =>
          v.stage === i
            ? '<details><summary>保留的草稿　' +
              (j + 1) +
              '　<button class="pull" data-copy="' +
              j +
              '">恢复</button></summary><pre>' +
              str(v.code) +
              '</pre></details>'
            : '',
        )
        .join('') +
      (entries.length
        ? '<table><thead><tr><th></th><th>时间 / 结果</th><th>程序指纹</th><th>工况</th><th>用时</th><th>操作</th></tr></thead><tbody>' +
          entries
            .map(
              (r, index) =>
                '<tr><td><input type="checkbox" value="' +
                index +
                '" aria-label="选择第' +
                (index + 1) +
                '次"></td><td>' +
                new Date(r.id).toLocaleString() +
                '<br><small>' +
                (!r.success
                  ? '未通过'
                  : !r.trial && !r.verified
                    ? '待复核'
                    : r.trial
                      ? '练习通过'
                      : best[i]?.runs.some((x) => x.uid === r.uid)
                        ? '个人最佳'
                        : '已通过') +
                '</small></td><td class="mono">' +
                str(r.hash) +
                '</td><td>' +
                variants[i][r.variant] +
                '</td><td>' +
                stamp(elapsed(r)) +
                '</td><td>' +
                b('detail:' + r.uid, '复盘') +
                ' ' +
                b('reuse:' + r.uid, '恢复代码') +
                '</td></tr>',
            )
            .join('') +
          '</tbody></table>'
        : '<div class="empty">完成一次运行后，这里会保留源码和行驶数据。</div>') +
      '<small>恢复前自动保留当前草稿。正式成绩取完整的一组，不能把不同版本的工况相加。</small></div>',
  )
  document
    .querySelectorAll<HTMLButtonElement>('.pull')
    .forEach((el) => (el.onclick = () => restore(i, backups[Number(el.dataset.copy)].code, 0)))
  $('pairRuns').onclick = async () => {
    const picks = Array.from(
      document.querySelectorAll<HTMLInputElement>('#overlay tbody input:checked'),
      (x) => entries[+x.value],
    )
    if (picks.length !== 2 || picks[0].variant !== picks[1].variant) {
      $('pairError').textContent = '请选择两份工况一致的运行记录。'
      return
    }
    await compare(picks[1].uid!, picks[0].uid!)
  }
}
const lines = (code: string, other: string) => {
  const a = code.split('\n'),
    b = other.split('\n')
  return a
    .map(
      (v, i) =>
        '<span>' +
        String(i + 1).padStart(3, ' ') +
        '　' +
        (b[i] === v ? str(v) : '<mark>' + str(v) + '</mark>') +
        '</span>',
    )
    .join('')
}
export async function compare(left: string, right: string) {
  const [a, z] = await Promise.all([db.getReport(left), db.getReport(right)])
  if (a.stage !== z.stage || a.variant !== z.variant) throw Error('请选择同一任务与工况')
  const duo = [a, z],
    palette = ['#5dfcdf', '#ff934d']
  const points = duo.map((r) => r.challenge?.splits ?? r.cup?.sectors ?? r.splits ?? [])
  const times = duo.map((r) => elapsed(r))
  const item = (r: Report, i: number) =>
    '<b style="color:' +
    palette[i] +
    '">' +
    (i ? 'B' : 'A') +
    ' / ' +
    str(r.hash) +
    '　' +
    stamp(times[i]) +
    '</b>'
  modal(
    '运行对比　<small>' + tasks[a.stage] + ' · ' + variants[a.stage][a.variant] + '</small>',
    '<div class="stack compare"><div class="row spread">' +
      duo.map(item).join('') +
      '<strong>' +
      (a.success && z.success ? 'B − A　' + difference(times[1] - times[0]) : '含未完成运行') +
      '</strong>' +
      b('history:' + a.stage, '返回版本') +
      '</div>' +
      '<div class="comparison"><canvas id="paths" width="640" height="640"></canvas><aside>' +
      '<div class="row spread"><b>对应仿真时刻</b><b class="mono" id="when"></b></div><input type="range" id="both" min="0" max="' +
      (Math.max(a.ticks.length, z.ticks.length) - 1) +
      '" value="0">' +
      '<div id="speeds"></div><select id="signal"><option>车速　m/s</option><option>实测转向　rad</option><option>目标转向　rad</option><option>横向偏移　m</option><option>前车间距　m</option></select><canvas id="traces" width="840" height="215"></canvas>' +
      '<div>' +
      points[0]
        .map((end, j) =>
          points[1][j]
            ? '<div class="resultLine"><small>' +
              (labels[a.stage]?.[j] || 'L' + (Math.floor(j / 4) + 1) + ' S' + ((j % 4) + 1)) +
              '</small> ' +
              stamp(end) +
              '　' +
              stamp(points[1][j]) +
              '　' +
              difference(points[1][j] - end) +
              '</div>'
            : '',
        )
        .join('') +
      '</div></aside></div>' +
      '<div class="cols">' +
      duo
        .map(
          (r, i) =>
            '<div>' +
            item(r, i) +
            '<div id="sample' +
            i +
            '"></div><pre>' +
            lines(r.code, duo[1 - i].code) +
            '</pre>' +
            b('reuse:' + r.uid, '从此版继续练习') +
            '</div>',
        )
        .join('') +
      '</div></div>',
  )
  const signals = $<HTMLSelectElement>('signal'),
    slider = $<HTMLInputElement>('both')
  function draw() {
    const n = +slider.value,
      limit = +slider.max + 1
    const pos = duo.map((r) => r.ticks[Math.min(n, r.ticks.length - 1)])
    $('when').textContent = fmt(pos[0].input.time, 2) + ' s / ' + fmt(pos[1].input.time, 2) + ' s'
    $('speeds').innerHTML = pos
      .map(
        (t, i) =>
          '<div style="color:' +
          palette[i] +
          '">' +
          fmt(t.vehicle.speed) +
          ' m/s　' +
          fmt(t.cmd.steer * rad, 3) +
          ' → ' +
          fmt(t.vehicle.steer, 3) +
          ' rad　' +
          str(t.reads.join(' ')) +
          '</div>',
      )
      .join('')
    const c = ctx('paths')
    const dock = a.stage === 9 || a.stage === challenge,
      scale = 640 / (dock ? 410 : 370)
    drawRoute(c, pos[0].vehicle, pos[0].vehicle.yaw, true, [], -1, dock, a.stage === challenge)
    c.save()
    c.translate(320, 320)
    c.scale(scale, scale)
    if (!dock) c.translate(13, -7)
    duo.forEach((r, i) => {
      c.beginPath()
      for (const t of r.ticks) c.lineTo(t.vehicle.x, t.vehicle.z)
      c.setLineDash(i ? [2, 2] : [])
      c.lineWidth = i ? 1.4 : 2.6
      c.strokeStyle = palette[i]
      c.stroke()
      c.beginPath()
      c.fillStyle = palette[i]
      c.arc(pos[i].vehicle.x, pos[i].vehicle.z, 3.3, 0, Math.PI * 2)
      c.fill()
      const frame = [...r.frames].reverse().find((f) => f.t <= pos[i].input.time)
      $('sample' + i).innerHTML = frame
        ? '<small>最近关键图 · ' +
          str(frame.name) +
          ' / ' +
          fmt(frame.t) +
          ' s</small><br><img width="224" src="' +
          frame.src +
          '">'
        : ''
    })
    c.restore()
    const series = duo.map((r) =>
      r.ticks.map(
        (t) => [t.vehicle.speed, t.vehicle.steer, t.cmd.steer * rad, t.d, t.range][signals.selectedIndex],
      ),
    )
    const min = Math.min(0, ...series.flat()),
      max = Math.max(0.001, ...series.flat())
    const g = ctx('traces')
    g.clearRect(0, 0, 840, 215)
    g.font = '18px Consolas'
    g.fillStyle = '#cccccc'
    g.fillText(fmt(max), 5, 24)
    g.fillText(fmt(min), 5, 207)
    series.forEach((data, i) => {
      g.beginPath()
      data.forEach((v, j) => g.lineTo(75 + (750 * j) / limit, 195 - (175 * (v - min)) / (max - min)))
      g.strokeStyle = palette[i]
      g.lineWidth = 2.7
      g.stroke()
    })
    g.fillStyle = 'white'
    g.fillRect(75 + (750 * n) / limit, 8, 2, 197)
  }
  slider.oninput = draw
  signals.onchange = draw
  draw()
}
