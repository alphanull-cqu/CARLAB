import type { Score } from '../src/challenge'
type Row = { team: string; nick: string; final: number; penalty: number; drifts: number }
export type Board = {
  season: string
  teams: string[]
  teacher: Score | null
  rows: Row[]
  first: Row | null
  repeat: number
  beaten: number
}
export const safe = (v: unknown) => String(v).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
export function time(steps: number) {
  const ms = Math.round((steps * 1000) / 120)
  return (
    String(Math.floor(ms / 60000)).padStart(2, '0') + ':' + ((ms % 60000) / 1000).toFixed(3).padStart(6, '0')
  )
}
export const delta = (n: number) =>
  (n === 0 ? '±' : n < 0 ? '−' : '+') + (Math.abs(n) / 120).toFixed(3) + ' s'
export function display(root: HTMLElement, b: Board) {
  const pick = root.querySelector('select')?.value || ''
  const first = b.first
  root.innerHTML = `<div class="playboard"><div class="plhead"><b>跨班总榜　/　${safe(b.season)}</b>
    <select aria-label="按班级筛选"><option value="">全部班级</option>${b.teams.map((t) => '<option>' + safe(t) + '</option>').join('')}</select></div>
    <div class="plstats"><div>教师基准<strong>${b.teacher ? time(b.teacher.final) : '等待老师发车'}</strong></div><div>首位超越<strong>${first ? safe(first.team) + ' · ' + safe(first.nick) : '—'}</strong></div>
    <div>超越老师<strong>${safe(b.beaten)} 人</strong></div><div>至少两次 / 完赛人数<strong>${safe(b.repeat)} / ${b.rows.length}</strong></div></div>
    <div class="plscroll"><table><thead><tr><th>排名</th><th>班级</th><th>昵称</th><th>最终时间</th><th>罚时</th><th>漂移</th><th>与老师差距</th></tr></thead><tbody></tbody></table></div></div>`
  const select = root.querySelector('select')!
  if (b.teams.includes(pick)) select.value = pick
  const render = () => {
    const rows = b.rows.filter((r) => !select.value || select.value === r.team)
    let rank = 0
    root.querySelector('tbody')!.innerHTML =
      rows
        .map((r, i) => {
          if (!i || r.final !== rows[i - 1].final) rank = i + 1
          const gap = b.teacher ? r.final - b.teacher.final : 0
          return `<tr><td>${rank}</td><td>${safe(r.team)}</td><td>${first?.team === r.team && first.nick === r.nick ? '★ ' : ''}${safe(r.nick)}</td><td>${time(r.final)}</td><td>+${r.penalty / 120} s</td><td>${safe(r.drifts)}</td><td class="${gap < 0 ? 'win' : ''}">${b.teacher ? delta(gap) : '—'}</td></tr>`
        })
        .join('') || '<tr><td colspan="7">等待首位选手完赛</td></tr>'
  }
  select.onchange = render
  render()
}
