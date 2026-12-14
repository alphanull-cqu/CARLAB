import { $, str, drawRoute, ctx } from '../src/hud'
import { stamp } from '../src/race'
import { type Grade, subjects, standing, totalSteps } from '../src/grades'
import { tasks } from '../src/track'
import { variants } from '../src/programs'
import { download, type Report } from '../src/report'
type Activity = { mode: 'free' | 'editor' | 'run' | 'pause' | 'done'; stage: number; passed: number }
type Member = Grade & { online: boolean; activity?: Activity; last: number }
type Course = { id: string; open: number; code: string; name: string }
type Host = {
  id?: string
  classes: Course[]
  rows: Member[]
  hosts: string[]
  interfaces?: Record<string, string>
  port: number
}
type Received = { id: number; stage: number; steps: number; received: number; hash: string }
const select = (id: string) => $<HTMLSelectElement>(id)
const input = (id: string) => $<HTMLInputElement>(id)
const dialog = (id: string) => $<HTMLDialogElement>(id)
const time = (n?: number | null) => (n ? stamp(n) : '—')
const when = (ts: number) => new Date(ts).toLocaleString('zh-CN', { hour12: false })
let course: Course | undefined,
  rows: Member[] = [],
  tab = -1,
  projection = sessionStorage.getItem('projector') === 'on',
  lastDOM = '',
  hide = 0,
  sequence = 0
let id = localStorage.getItem('class') || ''
let preferred = localStorage.getItem('host') || ''
function toast(text: string) {
  $('toast').textContent = text
  $('toast').hidden = false
  clearTimeout(hide)
  hide = window.setTimeout(() => ($('toast').hidden = true), 3800)
}
async function api<T>(path: string, body?: object): Promise<T> {
  const response = await fetch(
    '/api/' + path,
    body
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
      : {},
  )
  const result = await response.json()
  if (!response.ok) throw Error(result.error || '操作未完成')
  return result
}
function options(el: HTMLSelectElement, items: string[], current: string) {
  const html = items.join('')
  if (el.dataset.content !== html) {
    el.innerHTML = html
    el.dataset.content = html
  }
  if (el.value !== current) el.value = current
}
function update(h: Host) {
  course = h.classes.find((c) => c.id === h.id)
  rows = h.rows
  $('welcome').hidden = !!course
  for (const x of ['dashboard', 'export', 'classes']) $(x).hidden = !course
  if (!course) return
  id = course.id
  localStorage.setItem('class', id)
  options(
    select('classes'),
    h.classes.map(
      (c) => '<option value="' + c.id + '">' + str(c.name) + (c.open ? '' : ' · 暂停') + '</option>',
    ),
    id,
  )
  const addrs = h.hosts.map((host) => host + (h.port === 5194 ? '' : ':' + h.port))
  const usable = addrs.includes(preferred) ? preferred : addrs[0]
  options(
    select('hosts'),
    addrs.map((s, i) => {
      const adapter = h.interfaces?.[h.hosts[i]]
      return '<option value="' + str(s) + '">' + str(s) + (adapter ? ' · ' + str(adapter) : '') + '</option>'
    }),
    usable,
  )
  $('pin').textContent = course.code
  $('export').hidden = projection
  $<HTMLAnchorElement>('export').href = '/api/export?id=' + id
  $('online').textContent = String(rows.filter((r) => r.online).length)
  $('enrolled').textContent = ' / ' + rows.length + ' 人'
  $('complete').textContent = String(rows.filter((r) => r.times.every(Boolean)).length)
  $('received').textContent = String(rows.reduce((n, r) => n + r.times.filter(Boolean).length, 0))
  $('possible').textContent = ' / ' + rows.length * 6 + ' 项'
  $('state').textContent = !course.open
    ? '收件已暂停，学生在本机排队等待补交'
    : !usable
      ? '未检测到局域网地址，请连接机房网络后重启主机'
      : h.hosts.length > 1
        ? '正在收取　·　检测到多个地址，请选择与学生机互通的网卡，再复制入班邀请'
        : '正在收取　·　学生在游戏中打开「班级」，输入教师地址和班级码，或粘贴邀请'
  $('toggle').textContent = course.open ? '暂停收取' : '恢复收取'
  render()
}
function render() {
  const q = input('find').value.trim().toLowerCase()
  const list = standing(rows, tab).filter(
    ({ row: r }) => r.name.toLowerCase().includes(q) || (!projection && r.no.toLowerCase().includes(q)),
  )
  const header =
    '<tr><th>名次</th><th>' +
    (projection ? '选手' : '姓名 / 学号') +
    '</th><th>当前状态</th><th title="学生端报告的本机正式有效项目数">本机</th><th>已收</th>' +
    subjects.map((t, i) => '<th class="' + (tab === i ? 'active' : '') + '">' + t + '</th>').join('') +
    '<th>综合用时</th>' +
    (projection ? '' : '<th>记录</th>') +
    '</tr>'
  if ($('columns').dataset.header !== header) {
    $('columns').innerHTML = header
    $('columns').dataset.header = header
  }
  const html = list
    .map(({ row: r, count, rank }) => {
      const a = r.activity
      const mode = a
        ? { editor: '编程', run: '运行', free: '自由驾驶', pause: '暂停', done: '结算' }[a.mode]
        : '在线'
      const status = !r.online ? '离线' : a && a.stage >= 0 ? tasks[a.stage] + ' · ' + mode : mode
      const total = totalSteps(r.times)
      return (
        '<tr><td class="rank">' +
        (rank ? '# ' + rank : '—') +
        '</td><td><b>' +
        str(projection ? r.name.replaceAll(r.no, '••••') : r.name) +
        '</b>' +
        (projection ? '' : '<small>' + str(r.no) + '</small>') +
        '</td><td class="' +
        (r.online ? 'on' : 'off') +
        '">' +
        str(status) +
        '</td><td class="muted">' +
        (a ? a.passed + '/6' : '—') +
        '</td><td>' +
        count +
        '/6</td>' +
        [...r.times, total]
          .map(
            (t, i) =>
              '<td class="score ' +
              (t ? (tab === i || (i === 6 && tab === -1) ? 'active' : '') : 'muted') +
              '">' +
              time(t) +
              '</td>',
          )
          .join('') +
        (projection
          ? ''
          : '<td><button data-seat="' + r.seat + '">' + (count ? '复盘' : '管理') + '</button></td>') +
        '</tr>'
      )
    })
    .join('')
  if (lastDOM !== html) {
    $('body').innerHTML = html
    lastDOM = html
  }
  $('empty').hidden = !!list.length
  $('empty').textContent = rows.length
    ? '没有匹配的学生'
    : '等待学生加入　·　入班后即可查看在线状态与任务进度'
}
async function refresh() {
  const seq = ++sequence
  try {
    const h = await api<Host>('status?id=' + encodeURIComponent(id))
    if (seq !== sequence) return
    if (id && !h.id) {
      id = ''
      return refresh()
    }
    update(h)
    $('service').textContent = '●　主机在线'
    $('service').className = 'ok'
  } catch {
    $('service').textContent = '连接中断 · 数据未更新'
    $('service').className = 'rank'
  }
}
function tabs() {
  $('tabs').innerHTML = ['六项综合', ...subjects]
    .map(
      (t, i) =>
        '<button data-tab="' +
        (i - 1) +
        '" class="' +
        (tab === i - 1 ? 'selected' : '') +
        '">' +
        t +
        '</button>',
    )
    .join('')
}
$('tabs').onclick = (e) => {
  const val = (e.target as HTMLElement).dataset.tab
  if (val !== undefined) {
    tab = Number(val)
    tabs()
    render()
  }
}
$('first').onclick = $('new').onclick = () => {
  input('title').value = ''
  dialog('add').showModal()
  input('title').focus()
}
$('cancel').onclick = () => dialog('add').close()
$('newClass').onsubmit = async (e) => {
  e.preventDefault()
  const btn = $<HTMLButtonElement>('create')
  btn.disabled = true
  try {
    id = (await api<{ id: string }>('create', { name: input('title').value })).id
    dialog('add').close()
    input('find').value = ''
    await refresh()
  } catch (e) {
    alert((e as Error).message)
  } finally {
    btn.disabled = false
  }
}
$('classes').onchange = () => {
  id = select('classes').value
  input('find').value = ''
  void refresh()
}
$('hosts').onchange = () => {
  preferred = select('hosts').value
  localStorage.setItem('host', preferred)
}
$('find').oninput = render
$('toggle').onclick = async () => {
  if (course?.open && !confirm('暂停本班收件？已收成绩保留，学生恢复连接后可以补交。')) return
  try {
    await api('toggle', { id })
    await refresh()
  } catch (e) {
    toast((e as Error).message)
  }
}
function setProjection() {
  sessionStorage.setItem('projector', projection ? 'on' : 'off')
  input('find').value = ''
  input('find').placeholder = projection ? '查找姓名' : '查找姓名或学号'
  $('privacy').textContent = projection ? '退出投影' : '投影模式'
  $('export').hidden = projection
  render()
}
$('privacy').onclick = () => {
  projection = !projection
  setProjection()
}
if (projection) setProjection()
$('copy').onclick = async () => {
  const addr = select('hosts').value
  if (!addr || !course) return
  const text = addr + '#' + course.code
  try {
    await navigator.clipboard.writeText(text)
    toast('已复制邀请　' + text)
  } catch {
    prompt('复制以下内容发给学生', text)
  }
}
let who: Member,
  group: Report[] = [],
  view = 0,
  request = 0,
  timer = 0,
  raw = false
const details = dialog('detail')
$('back').onclick = () => details.close()
function pause() {
  clearInterval(timer)
  timer = 0
  $('play').textContent = '▶ 回放'
}
details.onclose = () => {
  pause()
  request++
  group = []
  $('text').textContent = ''
  $('snapshot').innerHTML = ''
}
$('transfer').onclick = async () => {
  if (!confirm('为 ' + who.name + ' 生成一次性换机码？新设备使用后旧设备会断开，请仅告知学生本人。')) return
  try {
    const { token } = await api<{ token: string }>('transfer', { id, seat: who.seat })
    alert(
      '换机码　' +
        token +
        '　·　10 分钟内有效\n学生使用原姓名和学号，在「加入班级 → 换电脑或重新绑定」中填写。',
    )
  } catch (e) {
    alert((e as Error).message)
  }
}
function frame() {
  const r = group[view],
    j = Number(input('scrub').value),
    t = r.ticks[j]
  const track = []
  for (let i = 0; i <= j; i += Math.max(1, Math.floor(j / 1500))) track.push(r.ticks[i].vehicle)
  track.push(t.vehicle)
  drawRoute(ctx('map'), t.vehicle, t.vehicle.yaw, true, track, r.stage)
  $('moment').textContent = t.t.toFixed(2) + ' / ' + r.stats.time.toFixed(2) + ' s　·　帧 ' + j
  if (raw)
    $('text').textContent = JSON.stringify(
      {
        传感器输入: t.input,
        实际读取: t.reads,
        底层控制: t.cmd,
        发送指令: t.sent,
        车辆状态: t.vehicle,
        程序行: t.lines,
        局部量: t.variables,
        日志: t.log,
        曲线: t.plots,
      },
      null,
      2,
    )
  const at = r.frames.reduce((last, f) => (f.t <= t.input.time + 0.0001 ? Math.max(last, f.t) : last), -1)
  const images = r.frames.filter((f) => f.t === at).slice(0, 4)
  const snap = $('snapshot')
  if (snap.dataset.t !== String(at)) {
    snap.dataset.t = String(at)
    snap.innerHTML =
      images
        .map(
          (f) =>
            '<figure><img alt="实训关键帧" src="' +
            f.src +
            '"><figcaption>' +
            str(f.name) +
            ' · ' +
            f.t.toFixed(2) +
            ' s</figcaption></figure>',
        )
        .join('') || '本时刻之前无图像采样'
  }
}
function loadLeg() {
  pause()
  const r = group[view]
  $('time').textContent = time(r.steps) + '　/　' + r.hash
  input('scrub').max = String(r.ticks.length - 1)
  input('scrub').value = '0'
  $('snapshot').dataset.t = ''
  $('text').textContent = r.code
  $('text').scrollTop = 0
  frame()
}
$('raw').onclick = $('py').onclick = (e) => {
  raw = (e.target as HTMLElement).id === 'raw'
  $('raw').classList.toggle('selected', raw)
  $('py').classList.toggle('selected', !raw)
  $('text').textContent = group[view].code
  $('text').scrollTop = 0
  frame()
}
$('leg').onchange = () => {
  view = +select('leg').value
  loadLeg()
}
$('getPy').onclick = () => download(who.no + '-' + tasks[group[view].stage] + '.py', group[view].code, true)
$('getJSON').onclick = () =>
  download(who.no + '-' + tasks[group[view].stage] + '-工况' + (view + 1) + '.json', group[view])
$('scrub').oninput = () => {
  pause()
  frame()
}
$('play').onclick = () => {
  if (timer) return pause()
  const s = input('scrub')
  if (+s.value === +s.max) s.value = '0'
  const start = performance.now() - Number(s.value) * 50
  $('play').textContent = 'Ⅱ 暂停'
  timer = window.setInterval(() => {
    s.value = String(Math.min(+s.max, Math.floor((performance.now() - start) / 50)))
    frame()
    if (+s.value >= +s.max) pause()
  }, 50)
}
function placeholder(msg: string) {
  pause()
  $('runview').hidden = true
  $('none').hidden = false
  $('none').textContent = msg
}
async function loadRun(run: number) {
  const seq = ++request
  placeholder('读取实训报告…')
  try {
    const data = await api<Report[]>('report?id=' + id + '&seat=' + who.seat + '&run=' + run)
    if (seq !== request) return
    group = data
    view = 0
    $('none').hidden = true
    $('runview').hidden = false
    for (const el of document.querySelectorAll<HTMLElement>('#history button'))
      el.classList.toggle('selected', el.dataset.run === String(run))
    select('leg').innerHTML = group
      .map((r, i) => '<option value="' + i + '">' + str(variants[r.stage][r.variant]) + '</option>')
      .join('')
    loadLeg()
  } catch {
    if (seq === request) placeholder('读取失败，请确认主机在线后重试。')
  }
}
$('history').onclick = (e) => {
  const run = (e.target as HTMLElement).closest('button')?.dataset.run
  if (run) void loadRun(+run)
}
$('body').onclick = async (e) => {
  if (projection) return
  const m = rows.find((x) => x.seat === (e.target as HTMLElement).dataset.seat)
  if (!m) return
  const seq = ++request
  who = m
  $('student').textContent = m.name
  $('num').textContent = m.no
  $('history').innerHTML = ''
  placeholder('读取提交历史…')
  details.showModal()
  try {
    const history = await api<Received[]>('history?id=' + id + '&seat=' + m.seat)
    if (seq !== request) return
    $('history').innerHTML = history
      .map(
        (r) =>
          '<button data-run="' +
          r.id +
          '">' +
          subjects[r.stage] +
          '　' +
          time(r.steps) +
          '<small>#' +
          r.id +
          '　' +
          when(r.received) +
          '</small><small>' +
          str(r.hash.slice(0, 10)) +
          (r.steps === m.times[r.stage] ? '　·　个人最佳' : '') +
          '</small></button>',
      )
      .join('')
    if (!history.length) return placeholder('学生已入班，还没有提交成绩。')
    const focus = history.find((r) => tab === r.stage && r.steps === m.times[tab]) || history[0]
    await loadRun(focus.id)
  } catch {
    if (request === seq) placeholder('读取失败，请确认主机仍在运行。')
  }
}
tabs()
void refresh()
setInterval(() => void refresh(), 2200)
