import { $, str, button as b, modal, show, num } from './hud'
import { names, tasks } from './track'
import { variants } from './programs'
import * as db from './vault'
import { mask, results, stamp, sum, type Entry } from './race'
import { validReport, exportCSV } from './report'
import type { Layout } from './track'

export type Menu = 'start' | 'garage' | 'list' | 'new' | 'return' | 'manage'
export let lounge: Menu | undefined = 'start'
export let model = 0
let roster: db.Player[] = [],
  selected: db.Player | undefined
const field = (id: string) => $<HTMLInputElement>(id).value
const brand = '<div class="wordmark"><i></i>CARLAB<sup>3.2</sup></div>'
const section = (text: string) => '<div class="kicker"><em></em>' + text + '</div>'
const primary = (key: string, label: string) =>
  b(key, '<span>' + label + '</span><strong>→</strong>', 'launch')
const profileFields = (p?: db.Player) =>
  '<label>姓名<input autocomplete="off" id="pilot" maxlength="32" placeholder="输入姓名" value="' +
  str(p?.name ?? '') +
  '"></label><label>学号<input autocomplete="off" id="number" maxlength="40" placeholder="输入学号，保留前导零" value="' +
  str(p?.no ?? '') +
  '"></label>'
export async function startMenu() {
  roster = await db.players()
  const last = await db.meta('last')
  selected = roster.find((p) => p.id === last) ?? roster[0]
  model = selected && [0, 1, 2].includes(Number(selected.data.model)) ? Number(selected.data.model) : 0
  render(selected ? 'return' : 'new')
}
export function closeMenu() {
  lounge = undefined
  document.body.classList.remove('atHome')
  show('lounge', false)
}
function player(p: db.Player) {
  return '<div class="pilotName"><b>' + str(p.name) + '</b><small>' + str(mask(p.no)) + '</small></div>'
}
export function render(page: Menu, car = model) {
  lounge = page
  model = car
  show('lounge', true)
  document.body.classList.add('atHome')
  const me = db.active || selected,
    complete = db.progress((me?.data.progress as number[]) || [])
  const id = model
  const can = !id || (id === 1 && complete.includes(2)) || complete.length === 6
  let content = ''
  if (page === 'garage') {
    content =
      section('GARAGE　/　试验车库') +
      '<h1>' +
      names[id] +
      '</h1><p>' +
      ['均衡操控　·　统一计时用车', '宽胎护板　·　高抓地力', '低重心　·　高性能'][id] +
      '</p>' +
      '<div class="carTabs">' +
      names.map((_, i) => b('showcar:' + i, '<b>' + num(i) + '</b>', i === id ? 'picked' : '')).join('') +
      '</div>' +
      '<div class="specs">' +
      ['极速 / km·h⁻¹', '加速 / m·s⁻²', '抓地 / m·s⁻²']
        .map(
          (t, i) =>
            '<div><small>' +
            t +
            '</small><b>' +
            [
              [75.6, 5.6, 9.45],
              [68.4, 5.2, 10.2],
              [97.2, 6.45, 11.6],
            ][id][i] +
            '</b></div>',
        )
        .join('') +
      '</div>' +
      (can
        ? primary('drive:' + id, '驾驶出库')
        : '<p class="locked">' + (id === 1 ? '通过施工绕行' : '完成六项基础挑战') + '后解锁</p>') +
      '<div class="subnav">' +
      b('backdrive', '返回园区', 'flat') +
      b('account', '个人档案', 'flat') +
      '</div>'
  } else if (page === 'manage' && me) {
    content =
      section('DRIVER　/　个人档案') +
      profileFields(me) +
      primary('rename', '保存身份') +
      '<div class="subnav">' +
      b('backup', '导出存档') +
      b('migrate', '迁移旧存档') +
      b('switch', '切换玩家') +
      '</div><div class="subnav">' +
      b('backdrive', '← 返回园区', 'flat') +
      b('versions', '程序版本', 'flat') +
      b('classroom', '文件作业', 'flat') +
      '</div><div class="subnav">' +
      b('removeLocal', '移除本机档案', 'flat') +
      '</div>'
  } else if (page === 'list') {
    content =
      section('DRIVERS　/　切换玩家') +
      '<div class="roster">' +
      roster.map((p, i) => b('pick:' + i, player(p) + '<strong>→</strong>', 'pilotRow')).join('') +
      '</div><div class="subnav">' +
      b('new', '＋ 创建玩家') +
      b('restore', '导入存档') +
      '</div>'
  } else if (page === 'new') {
    content =
      section('DRIVER　/　创建本地档案') +
      profileFields() +
      primary('create', '进入试验园') +
      '<div class="subnav">' +
      b('restore', '导入存档 ↓', 'flat') +
      (roster.length ? b('list', '切换玩家', 'flat') : '<small>仅保存在本机浏览器</small>') +
      '</div>'
  } else if (me) {
    content =
      section('DRIVER　/　上次驾驶') +
      player(me) +
      '<div class="mile">' +
      legsBar(complete) +
      '<small>' +
      complete.length +
      ' / 6　基础挑战</small></div>' +
      primary('continue', '继续游戏') +
      b('jlStart', '嘉陵杯　 /　 挑战老师　↗', 'jlStart') +
      '<div class="subnav">' +
      b('list', '切换玩家') +
      b('new', '新建档案') +
      b('restore', '导入存档') +
      '</div>'
  }
  $('lounge').innerHTML =
    '<div class="editionTop"><span><i class="bars"></i>　ALPHANULL　 /　智能汽车实验室</span>' +
    b('ambient', '◖　环境音', 'flat') +
    '</div><div class="welcome">' +
    (page === 'garage' || page === 'manage'
      ? ''
      : brand + '<div class="under">智能汽车编程挑战　 /　 山地试验园</div>') +
    '<div class="homeform">' +
    content +
    '<div id="issue" role="status"></div></div></div>' +
    '<div class="heroInfo"><small>VEHICLE　/　' +
    num(id) +
    '</small><b>' +
    names[id] +
    '</b><i></i><span>山地试验园　·　橙门车库</span></div><div class="editionBottom">CARLAB　 /　 MOUNTAIN PROVING GROUND <span>LOCAL　 •　 03.2</span></div>'
}
export function legsBar(list: number[]) {
  return (
    '<div class="legs">' +
    tasks
      .slice(0, 6)
      .map((t, i) => '<i title="' + t + '" class="' + (list.includes(i) ? 'lit' : '') + '"></i>')
      .join('') +
    '</div>'
  )
}
export function issue(text: string) {
  if ($('issue')) $('issue').textContent = text
}
type Validator = (x: Layout) => Layout
export async function menuAction(
  action: string,
  i: number,
  layout: Validator,
  enter: (p: db.Player) => Promise<void>,
) {
  if (action === 'new' || action === 'list') render(action)
  if (action === 'pick') {
    selected = roster[i]
    render('return', Number(selected!.data.model || 0))
  }
  if (action === 'create') await enter(await db.create(field('pilot'), field('number')))
  if (action === 'continue' && selected) await enter(selected)
  if (action === 'showcar' && names[i]) render('garage', i)
  if (action === 'backup') {
    issue('正在整理本机存档…')
    const files = await db.backup(db.active!)
    if (files.length === 1) files[0].click()
    else {
      modal(
        '个人存档分卷',
        '<div class="stack" id="volumes"><p>请逐一下载所有分卷。换电脑时从启动页多选这些文件，系统会按记录合并并去重。</p></div>',
        true,
      )
      $('volumes').append(...files)
    }
    issue('存档包含姓名、学号及程序，请妥善保管。')
  }
  if (action === 'removeLocal') {
    modal(
      '移除本机档案',
      '<div class="stack"><p>将从当前浏览器移除 ' +
        str(db.active!.name) +
        ' 的程序、进度、实训记录和教师收件。此操作无法撤销，其他玩家的资料保持不变。</p><p>请先导出个人存档，教师收件请另行保留。输入当前完整学号确认。</p><input id="confirmNo" placeholder="确认学号" autocomplete="off"><div class="row">' +
        b('close', '取消', 'primary') +
        b('removeNow', '确认移除') +
        '</div><small id="removeIssue" class="orange"></small></div>',
      true,
    )
  }
  if (action === 'removeNow') {
    try {
      await db.removeActive(field('confirmNo'))
      location.reload()
    } catch (e) {
      $('removeIssue').textContent = (e as Error).message
    }
  }
  if (action === 'rename') {
    await db.changeIdentity(field('pilot'), field('number'))
    $('accountBtn').textContent = db.active!.name
    issue('已保存。原报告保留运行时身份。')
  }
  if (action === 'restore') {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.accept = '.carlab,.json'
    input.onchange = async () => {
      if (!input.files?.length) return
      try {
        issue('正在校验存档与实际运行记录…')
        let p: db.Player | undefined
        for (const file of Array.from(input.files)) p = (await db.restore(file, validReport, layout)) ?? p
        if (!p) return issue('')
        roster = await db.players()
        selected = p
        render('return', Number(p.data.model || 0))
        issue('已恢复存档，可继续游戏。')
      } catch (e) {
        roster = await db.players()
        issue('当前文件未导入 · ' + (e as Error).message)
      }
    }
    input.click()
  }
  if (action === 'migrate') await migration(layout)
}
export async function migration(layout: Validator) {
  const old = await db.legacy(),
    has = Object.keys(old.data).length > 0
  modal(
    '迁移旧版资料',
    '<div class="stack"><p>旧身份　' +
      str(old.student) +
      '　 →　' +
      str(db.active!.name) +
      '</p><p>仅勾选属于本人的记录。教师代收的报告请单独导入教师收件箱。原始数据保持不变。</p>' +
      (has
        ? '<label><input type="checkbox" id="takeData"> 认领旧浏览器的任务进度、程序草稿、车辆与设置</label>'
        : '') +
      (!has && !old.rows.length
        ? '<p>此地址下没有未认领的旧资料。请确认使用原浏览器和原启动地址。</p>'
        : '') +
      '<div class="legacyRows">' +
      old.rows
        .map(
          (r, i) =>
            '<label><input type="checkbox" value="' +
            i +
            '"> ' +
            str(r.student) +
            ' · ' +
            str(r.course) +
            '　' +
            str(tasks[r.stage]) +
            '　' +
            new Date(r.id).toLocaleString() +
            '</label>',
        )
        .join('') +
      '</div>' +
      '<div class="row"><button id="takeMine" class="primary">认领为本人资料</button><button id="takeClass">导入教师收件箱</button></div><small id="oldMsg"></small></div>',
  )
  const take = async (teacher: boolean) => {
    const ids = Array.from(
      document.querySelectorAll<HTMLInputElement>('.legacyRows input:checked'),
      (n) => old.rows[+n.value].id,
    )
    const own = !teacher && $<HTMLInputElement>('takeData')?.checked
    if (!ids.length && !own) {
      $('oldMsg').textContent = '请先选择要迁移的资料'
      return
    }
    try {
      await db.claim(own ? old.data : {}, ids, teacher, validReport, layout)
      location.reload()
    } catch (e) {
      $('oldMsg').textContent = (e as Error).message
    }
  }
  $('takeMine').onclick = () => void take(false)
  $('takeClass').onclick = () => void take(true)
}
export async function leaderboard(index = -1, school = false) {
  const rows: { name: string; no: string; scores: ReturnType<typeof results> }[] = []
  if (school) {
    const group = new Map<string, Entry[]>()
    for (const r of await db.entries(db.teacher())) {
      if (!r.studentNo || r.course !== db.read('course', '山城巡检')) continue
      const sub = group.get(r.studentNo) || []
      sub.push(r)
      group.set(r.studentNo, sub)
    }
    for (const [no, list] of group) rows.push({ name: list[0].student, no, scores: results(list) })
  } else {
    for (const p of await db.players())
      rows.push({ name: p.name, no: p.no, scores: results(await db.entries(p.id)) })
  }
  const tab = school ? 'school' : 'board'
  const list = rows
    .map((row) => ({ ...row, value: index < 0 ? sum(row.scores) : row.scores[index]?.steps }))
    .filter((r) => r.value !== undefined)
    .sort((a, b) => a.value! - b.value!)
  let rank = 0
  modal(
    '计时榜　<small>山地试验园　 /　 巡山 01</small>',
    '<div class="stack"><div class="row wrap">' +
      b('board:' + index, '本机选手', !school ? 'live' : '') +
      b('campusRank:' + index, '班级排行榜', 'live') +
      b('school:' + index, '本机收件 · ' + str(db.read('course', '山城巡检')), school ? 'live' : '') +
      '<span class="grow"></span>' +
      b('versions', '我的程序') +
      b('records', '实训记录') +
      '</div>' +
      '<div class="row wrap">' +
      ['六项综合', ...tasks.slice(0, 6)]
        .map((t, i) => b(tab + ':' + (i - 1), t, index === i - 1 ? 'primary' : ''))
        .join('') +
      '</div>' +
      '<table><thead><tr><th>排名</th><th>选手</th>' +
      (index < 0
        ? tasks
            .slice(0, 6)
            .map((t) => '<th>' + t + '</th>')
            .join('')
        : '<th>工况 / 程序版本</th>') +
      '<th>有效用时</th></tr></thead><tbody>' +
      list
        .map((r, i) => {
          if (!i || list[i - 1].value !== r.value) rank = i + 1
          return (
            '<tr class="' +
            (r.no === db.active!.no ? 'mine' : '') +
            '"><td class="orange"># ' +
            rank +
            '</td><td>' +
            str(r.name) +
            ' <small>' +
            str(mask(r.no)) +
            '</small></td>' +
            (index < 0
              ? r.scores.map((s) => '<td class="mono">' + stamp(s!.steps) + '</td>').join('')
              : '<td>' +
                r.scores[index]!.runs.map((s) => variants[index][s.variant] + ' ' + stamp(s.steps!)).join(
                  ' ＋ ',
                ) +
                '　/　' +
                str(r.scores[index]!.runs[0].hash) +
                '</td>') +
            '<td class="cyan mono">' +
            stamp(r.value!) +
            '</td></tr>'
          )
        })
        .join('') +
      '</tbody></table>' +
      (list.length
        ? ''
        : '<div class="empty">暂无有效成绩　·　' +
          (index < 0 ? '集齐六项正式纪录后参与总榜' : '完成一次正式挑战即可上榜') +
          '</div>') +
      '<small>同一版程序完整通过左右起步或两种施工布局，计入两次用时之和。总成绩取六项各自最快的有效用时之和。同分并列。</small>' +
      '<div class="row">' +
      b('map', '查看挑战', 'primary') +
      (school ? b('classroom', '文件作业') + '<button id="scoreFile">教师导出完整成绩</button>' : '') +
      '</div></div>',
  )
  if (school)
    $('scoreFile').onclick = () => {
      let pos = 0
      const columns = index < 0 ? tasks.slice(0, 6) : [tasks[index]]
      exportCSV('CARLAB-班级计时榜.csv', [
        ['名次', '姓名', '学号', ...columns, '总秒数', '物理步数'],
        ...list.map((r, j) => {
          if (!j || r.value !== list[j - 1].value) pos = j + 1
          const scored = index < 0 ? r.scores : [r.scores[index]]
          return [
            pos,
            r.name,
            r.no,
            ...scored.map((score) => stamp(score!.steps)),
            (r.value! / 120).toFixed(3),
            r.value!,
          ]
        }),
      ])
    }
}
