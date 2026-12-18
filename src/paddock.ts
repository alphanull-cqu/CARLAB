import { ChallengeSim, season, challenge, titles, innerLength, gaps, segment, type Score } from './challenge'
import { modal, $, ctx, drawRoute, button as btn, str } from './hud'
import { read, save, entries, getReport, owner } from './vault'
import { pack } from './recording'
import { weights, practice } from './lens'
import { display, delta, time, type Board } from '../league/board'
import '../league/board.css'
import './play.css'

type Link = { url: string; code: string; nick: string; team: string; teacher: boolean }
const link = () => read<Link | undefined>('jlLink', undefined)
const queue = () => read<string[]>('jlQueue.' + season, [])
export const teacher = () => read<Score | undefined>('jlTeacher.' + season, undefined)
const initialUrl = import.meta.env.VITE_LEAGUE_URL || 'http://127.0.0.1:5210'
const endpoint = () => read<string>('jlServer', initialUrl)
let sending = false
let info = ''
let last: Board | undefined
let error = ''
async function get(url: string, path: string, code?: string, data?: object) {
  const response = await fetch(url + path, {
    method: code ? 'POST' : 'GET',
    cache: code ? 'no-store' : 'no-cache',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    headers: code ? { Authorization: 'Bearer ' + code, 'Content-Type': 'application/json' } : {},
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(data ? 24000 : 5000),
  })
  const result = await response.json()
  if (!response.ok) throw Error(result.error || '请检查服务地址')
  if (!data && result.season !== season) throw Error('榜期不一致，请确认游戏版本')
  return result
}
export async function refresh() {
  const url = endpoint()
  if (!read('jlServer', '')) return
  try {
    const data: Board = await get(url, '/board')
    if (url !== endpoint()) return
    if (
      !Array.isArray(data.rows) ||
      !Array.isArray(data.teams) ||
      (data.teacher &&
        (!Number.isInteger(data.teacher.final) ||
          data.teacher.splits?.length !== 12 ||
          !data.teacher.splits.every(Number.isInteger)))
    )
      throw Error('无效榜单')
    last = data
    error = ''
    if (JSON.stringify(data.teacher) !== JSON.stringify(teacher() ?? null))
      save('jlTeacher.' + season, data.teacher || undefined)
  } catch (e) {
    error = '离线 · ' + String(e)
  }
  repaint()
}
function repaint() {
  const zone = document.getElementById('jlBoard')
  if (zone && last) display(zone, last)
  const line = document.getElementById('jlSync')
  if (line)
    line.textContent = [
      error ||
        info ||
        (zone
          ? '填写服务地址即可查看总榜，提交时需要个人参赛码'
          : link()
            ? '已绑定 ' + link()!.team + ' · ' + link()!.nick
            : '可离线挑战，绑定个人参赛码后补交'),
      queue().length ? '待交 ' + queue().length + ' 场' : '',
    ]
      .filter(Boolean)
      .join('　')
}
export function enqueue(uid: string) {
  save('jlQueue.' + season, [...new Set([...queue(), uid])])
  void submit()
}
async function submit() {
  const account = link()
  if (!account || sending || !queue().length) return
  const who = owner()
  sending = true
  try {
    while (queue().length && owner() === who && account.code === link()?.code) {
      info = '正在复算…'
      error = ''
      repaint()
      const r = await getReport(queue()[0])
      if (!r?.challenge || r.rules !== season || !r.success || r.trial || !r.attempt || r.playerId !== who)
        throw Error('需要本期正式完赛记录')
      const result = await get(account.url, '/finish', account.code, {
        season,
        race: r.attempt,
        record: pack(r.ticks),
      })
      if (owner() !== who) return
      if (result.race !== r.attempt || result.final !== r.challenge.final) throw Error('本地与复算结果不一致')
      save(
        'jlQueue.' + season,
        queue().filter((id) => id !== r.uid),
      )
      info =
        '✓ 已核验 ' +
        time(result.final) +
        (result.best ? '　刷新最佳' : '') +
        (account.teacher ? '　场次 ' + r.attempt : '')
      await refresh()
    }
  } catch (e) {
    info = '未提交，已保留记录　' + String(e)
    error = ''
  } finally {
    sending = false
    repaint()
  }
}
window.addEventListener('online', () => void submit())

export function ranking() {
  const user = link()
  modal(
    '嘉陵杯　 /　 跨班总榜',
    `<div class="jl"><div class="jlrow">
    <input type="url" aria-label="排行榜地址" id="jlUrl" value="${str(endpoint())}">
    ${user ? `<b>${str(user.team)} · ${str(user.nick)}${user.teacher ? '　教师' : ''}</b>` : '<input type="password" id="jlCode" autocomplete="off" aria-label="参赛码" placeholder="个人参赛码（可选）">'}
    <button id="jlConnect">${user ? '解除绑定' : '连接'}</button>
    <button id="jlSend">刷新并补交</button>${document.body.classList.contains('jlmode') ? btn('jlHome', '返回赛道') : btn('records', '返回记录')}</div>
    <p id="jlSync" role="status"></p><div id="jlBoard"></div><p>绑定后自动提交本档案待交的正式场次。服务只接收参赛码、场次号、榜期和控制指令。请使用自己的编号，不要在投屏时输入参赛码。</p></div>`,
  )
  const url = $<HTMLInputElement>('jlUrl')
  url.disabled = !!user
  const zone = $('jlBoard')
  $('jlConnect').onclick = async () => {
    try {
      if (sending) throw Error('正在提交，请稍候')
      if (user) {
        if (queue().length) {
          if (!confirm('解除后，未提交的场次将从自动队列移除。本地报告仍保留，可在实训报告里重新补交。'))
            return
          save('jlQueue.' + season, [])
        }
        save('jlLink', undefined)
        info = '绑定已解除'
        ranking()
        return
      }
      const target = new URL(url.value.trim())
      if (
        target.username ||
        target.password ||
        !/^\/(?:[\w.-]+\/)*[\w.-]*$/.test(target.pathname) ||
        target.search ||
        target.hash ||
        !(
          target.protocol === 'https:' ||
          (target.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(target.hostname))
        )
      )
        throw Error('请输入 HTTPS 榜单地址，本机可用 HTTP')
      const base = target.origin + target.pathname.replace(/\/+$/, '')
      const code = $<HTMLInputElement>('jlCode').value.trim()
      const result = await get(base, code ? '/me' : '/board', code || undefined)
      if (!zone.isConnected) return
      if (base !== endpoint()) {
        last = undefined
        save('jlTeacher.' + season, undefined)
      }
      save('jlServer', base)
      error = ''
      if (code)
        save('jlLink', {
          url: base,
          code,
          nick: result.nick,
          team: result.team,
          teacher: result.teacher,
        })
      info = code ? '绑定成功' : '只读连接'
      ranking()
      void submit()
    } catch (e) {
      error = String(e)
      repaint()
    }
  }
  $('jlSend').onclick = () => {
    void refresh()
    void submit()
  }
  repaint()
  const poll = async () => {
    if (zone.isConnected) {
      await refresh()
      if (zone.isConnected) setTimeout(poll, 10000)
    }
  }
  void poll()
}
const badge = () => (teacher() ? time(teacher()!.final) : '等待老师发车')
export async function pb() {
  const list = (await entries()).filter(
    (r) => r.rules === season && r.stage === challenge && r.success && !r.trial && r.challenge,
  )
  return list.sort((a, b) => a.challenge!.final - b.challenge!.final)[0]?.challenge
}
export function paddock(sim: ChallengeSim) {
  modal(
    '嘉陵杯　 /　 挑战老师',
    `<div class="jl"><div class="jlcols"><div class="jlroute"><canvas id="jlMap" width="780" height="600"></canvas>
    <p>嘉陵智港　·　巡山 01　 /　 120 Hz</p></div>
    <div><div class="jlkicker">PLAYLAB　/　${season}</div><h2>三圈，你能快过老师吗？</h2>
    <div class="jltimes"><span>教师基准<b id="targetTime">${badge()}</b></span><span>个人最佳<b id="bestTime">—</b></span></div>
    <ol><li><b>01</b> 读 30 / 50 牌，黄线起测速 38 米。</li>
    <li><b>02</b> <em>A</em> 外环 160 m　<strong>B</strong> 捷径 ${innerLength.toFixed(1)} m。选一路通过中间门。</li>
    <li><b>03</b> 汇合后读蓝牌，从指定一侧绕过围挡。</li>
    <li><b>04</b> 紫弯稳定出漂可获 100 技巧分与 1.5 秒加速。</li></ol>
    <p>超速、错侧、撞障碍、越界各罚 5 秒。技巧分单列。正式赛锁定程序与模型，纯 Python 驾驶。</p>
    <div class="jlrow">${btn('jlPractice', '单圈练习') + btn('jlRace', '正式三圈　›', 'primary')}</div></div></div>
    <div class="jlrow foot">${btn('jlLens', '读牌实验室') + btn('jlBoard', '跨班总榜' + (queue().length ? ' · 待交 ' + queue().length : '')) + btn('close', '回工作台') + btn('exit', '离开赛道')}<span>${weights() ? '已装载模型' : '未装载模型'}　·　${sim.practice ? '练习 ' + practice.speed + ' km/h · 靠' + (practice.side === 1 ? '右' : '左') : '正式三圈'}</span></div>
    <p id="jlSync"></p></div>`,
  )
  drawRoute(ctx('jlMap'), sim.p, sim.p.yaw, true, [], -1, true, true)
  const best = $('bestTime'),
    target = $('targetTime')
  void pb().then((x) => {
    best.textContent = x ? time(x.final) : '—'
  })
  void refresh().then(() => {
    target.textContent = badge()
  })
  if (link() && queue().length) void submit()
  repaint()
}
function analysis(score: Score, ref?: Score) {
  if (!ref) return '等待老师发车'
  const loss = gaps(score, ref),
    worst = Math.max(...loss),
    i = loss.indexOf(worst)
  const ahead = score.final - ref.splits[score.splits.length - 1]
  return (
    (ahead === 0
      ? '追平老师'
      : (ahead < 0 ? '快过老师 ' : '落后老师 ') + (Math.abs(ahead) / 120).toFixed(3) + ' 秒') +
    '　 /　' +
    (worst > 0
      ? '丢时最多　L' + (1 + Math.floor(i / 4)) + ' · ' + titles[i % 4] + ' ' + delta(worst)
      : '各段均未落后')
  )
}
export function settlement(s: ChallengeSim, recorded: boolean, best?: Score, attempt?: string) {
  const a = s.score(),
    ref = teacher(),
    diff = ref ? gaps(a, ref) : []
  const penalties = a.penalties.reduce(
    (m, p) => m.set(p.reason, (m.get(p.reason) || 0) + 5),
    new Map<string, number>(),
  )
  const trial = !!s.practice
  const laps = Array.from({ length: trial ? 1 : 3 }, (_, i) => {
    const b = a.branches[i]
    return (
      '<tr><th>L' +
      (i + 1) +
      '</th><td>' +
      (b ? b.path + '　' + time(b.steps) : '—') +
      '</td>' +
      titles
        .map((_, j) => {
          const k = i * 4 + j,
            x = diff[k]
          return (
            '<td>' +
            (a.splits[k]
              ? time(segment(a.splits, k)) +
                (x == null ? '' : '<small class="' + (x > 0 ? 'slow' : 'fast') + '">' + delta(x) + '</small>')
              : '—') +
            '</td>'
          )
        })
        .join('') +
      '</tr>'
    )
  }).join('')
  modal(
    s.status,
    `<div class="jl">
    <div class="jlkicker">${trial ? '单圈练习　 /　 不计榜' : season + '　 /　 正式赛'}</div>
    <h2>${s.success ? analysis(a, ref) : '未完赛 · 本次不计榜'}</h2>
    <div class="jltimes"><span>原始用时<b>${time(a.raw)}</b></span><span>罚时<b class="slow">+${(a.final - a.raw) / 120} s</b></span><span>技巧分<b>${a.drifts.length * 100}</b></span><span>最终时间<b class="fast">${s.success ? time(a.final) : '—'}</b></span>
    <span>个人最佳 · 三圈<b>${best ? time(best.final) : '—'}</b></span><span>教师基准 · 三圈<b>${badge()}</b></span></div>
    <p>${[...penalties].map(([k, v]) => k + ' +' + v + ' s').join('　 /　 ') || '本场无罚时'}　·　分段含罚时，选线单列实际用时${trial ? '，练习对照老师首圈' : ''}</p>
    ${a.penalties.length ? '<details><summary>逐项罚时记录</summary>' + a.penalties.map((p) => 'L' + p.lap + '　' + time(p.at) + '　' + p.reason + ' +5 s').join('<br>') + '</details>' : ''}
    <div class="jlscroll"><table><tr><th>圈次</th><th>选线 / 耗时</th>${titles.map((t) => '<th>' + t + '</th>').join('')}</tr>${laps}</table></div>
    <div class="jlrow foot">${btn('retry', '再跑一次　↻', 'primary') + (trial ? btn('jlSwap', '换牌重试') : btn('jlBoard', '跨班总榜')) + btn('close', '改程序') + btn('jlHome', '赛道') + btn('exit', '离开')}</div>
    <p id="jlSync"></p>${attempt ? '<small>场次　' + str(attempt) + '</small>' : ''}</div>`,
  )
  if (!recorded) $('jlSync').textContent = '报告保存失败，检查可用空间。'
  else if (!trial) repaint()
}
