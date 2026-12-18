import { challenge, season } from './challenge'
import { Classroom } from './classroom'
import { tasks, rad } from './track'
import { log } from './studio'
import { isAssignment, variants, instructions, criteria } from './programs'
import { $, button as btn, ctx, drawRoute, modal, note, num, str } from './hud'
import {
  type Report,
  recordTable,
  metrics,
  fmt,
  csv,
  pickFile,
  download,
  read,
  save,
  storeReport,
  validReport,
  importError,
} from './report'
import * as vault from './vault'
import { stamp } from './race'

let archiveScope = ''
export function personalArchive() {
  archiveScope = vault.owner()
}

export const room = new Classroom(() => {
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
async function records() {
  archiveScope = vault.owner()
  const archive = await vault.entries()
  modal(
    '实训报告　<small>' + archive.length + ' 份本地记录</small>',
    '<div class="stack"><div class="row wrap">' +
      btn('campus', '我的班级', 'live') +
      btn('classroom', '文件作业') +
      btn('importReport', '导入报告') +
      btn('csv', '个人汇总') +
      btn('versions', '程序版本') +
      btn('board:-1', '计时榜') +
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
  const trail = r.ticks.map((t) => t.vehicle)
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
      (r.challenge
        ? '<details><summary>选线、罚时与模型版本</summary><p>' +
          r.challenge.branches
            .map((leg, i) => 'L' + (i + 1) + ' · ' + str(leg.path) + '  ' + stamp(leg.steps))
            .join('　') +
          '</p><p>' +
          r.challenge.penalties
            .map((p) => 'L' + p.lap + '　' + stamp(p.at) + '　' + str(p.reason) + ' +5 s')
            .join('<br>') +
          '</p><p>模型 SHA-256　' +
          str(r.modelHash || '未装载') +
          '</p></details>'
        : '') +
      (r.cup
        ? '<details><summary>比赛事件 · ' +
          r.cup.laps.length +
          ' 圈</summary><p>' +
          r.cup.events.map(str).join('<br>') +
          '</p></details>'
        : '') +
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
      btn('export:' + r.uid, '导出 JSON', 'primary') +
      (archiveScope === vault.teacher() ? btn('grades', '返回本班') : btn('reuse:' + r.uid, '载入试跑')) +
      (archiveScope === vault.owner() &&
      r.verified &&
      r.attempt &&
      r.stage < 6 &&
      r.student === vault.active?.name &&
      r.studentNo === vault.active?.no
        ? btn('campusSend:' + r.attempt, '提交正式成绩到班级', 'live')
        : '') +
      (archiveScope === vault.owner() &&
      r.challenge &&
      r.rules === season &&
      r.success &&
      !r.trial &&
      r.attempt
        ? btn('jlResend:' + r.uid, '补交跨班榜')
        : '') +
      (archiveScope === vault.owner() && r.stage !== challenge && room.online.some((l) => l.student)
        ? btn('submit:' + r.uid, '直连发送单份报告', 'live')
        : '') +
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
      trail,
      -1,
      r.stage >= 9,
      r.stage === challenge,
      j + 1,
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
    '文件作业与课堂直连',
    '<div class="stack">' +
      btn('campus', '局域网班级 · 提交成绩', 'live') +
      '<p>教师选择工况并导出作业单。学生导入后运行自己的程序，将报告 JSON 交给教师。教师导入多份报告后可复核关键帧、导出成绩汇总。</p><label>班级 / 课程</label><input id="course" type="text" maxlength="48" value="' +
      str(course()) +
      '"><label>当前玩家与学号</label><input id="student" type="text" maxlength="36" value="' +
      str(vault.active!.name + '　' + vault.active!.no) +
      '" readonly><div class="row">' +
      btn('connect', '课堂直连', 'live') +
      btn('profile', '保存班级') +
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
      btn('grades', '本机收件') +
      btn('classCSV', '教师汇总') +
      btn('school:-1', '班级计时榜') +
      '</div><p>嘉陵杯　/　教师机启动「启动教师主机.cmd」后，<a href="http://127.0.0.1:5194/race" target="_blank" rel="noopener" class="cyan">打开本机观赛台 ↗</a>。学生在智港工作台加入。</p><div id="classMsg" class="cyan"></div></div>',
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
export function profile() {
  if (!$('course')) return
  save('course', $<HTMLInputElement>('course').value.slice(0, 48) || '山城巡检')
  $('classMsg').textContent = '已保存在本机'
}
const course = () => read('course', '山城巡检')
const inbox = async () => (await vault.entries(vault.teacher())).filter((r) => r.course === course())
async function grades() {
  profile()
  archiveScope = vault.teacher()
  const archive = await inbox()
  modal(
    '本机收件　/　' + str(course()),
    '<div class="stack"><div class="row">' +
      btn('classroom', '文件作业') +
      btn('classCSV', '导出本班成绩', 'primary') +
      btn('importReport', '接收报告') +
      btn('school:-1', '计时榜') +
      '</div>' +
      recordTable(archive, true) +
      '</div>',
  )
}

export async function archiveAction(
  action: string,
  key: string,
  lastReport: Report | undefined,
  openTask: (stage: number, practice: boolean, variant: number) => void,
  restoreCode: (stage: number, code: string, variant: number) => Promise<void>,
  dismiss: () => void,
) {
  if (action === 'classroom') classroom()
  if (action === 'records') await records()
  if (action === 'grades') await grades()
  if (action === 'classCSV') {
    profile()
    csv(await inbox(), true)
  }
  if (['detail', 'export', 'reuse'].includes(action)) {
    const r =
      archiveScope !== vault.teacher() && lastReport?.uid === key
        ? lastReport
        : await vault.getReport(key, archiveScope || vault.owner())
    if (!r) return
    if (action === 'detail') detail(r)
    if (action === 'export') download('CARLAB-' + num(r.stage) + '-' + r.hash + '-' + r.id + '.json', r)
    if (action === 'reuse') {
      if (archiveScope === vault.teacher()) throw Error('教师收件仅供复核')
      await restoreCode(r.stage, r.code, r.variant)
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
      await room.pair($<HTMLTextAreaElement>('pairIn').value, vault.active!.name, vault.active!.no)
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
  if (action === 'broadcast' || action === 'assign') {
    profile()
    const [stage, variant] = $<HTMLSelectElement>('assigned').value.split(',').map(Number)
    const job = { stage, variant, course: course() }
    if (action === 'broadcast') room.broadcast(job)
    else
      download('作业-' + tasks[stage] + '.json', {
        ...job,
        version: 'JL-3.0',
        brief: instructions[stage],
        criteria: criteria[stage],
      })
  }
  if (action === 'submit') {
    const r = lastReport?.uid === key ? lastReport : await vault.getReport(key)
    if (r) {
      try {
        room.submit(r)
        network()
      } catch (e) {
        modal('提交失败', str(e), true)
      }
    }
  }
  if (action === 'importWork') {
    profile()
    pickFile((val) => {
      if (!['JL-2.0', 'JL-3.0'].includes(val.version) || !isAssignment(val.stage, val.variant))
        throw Error('作业工况不匹配')
      save('course', String(val.course).slice(0, 48))
      openTask(val.stage, true, val.variant)
      log('请完成试跑并导出实训报告')
    }, importError)
  }
  if (action === 'csv') csv(await vault.entries())
  if (action === 'importReport')
    pickFile(
      async (val) => {
        const r = validReport(val)
        dismiss()
        await storeReport(r, vault.teacher())
        if (r.course !== course()) save('course', r.course.slice(0, 48))
        await grades()
      },
      importError,
      true,
    )
}
