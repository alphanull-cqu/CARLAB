import { ranks } from './timing'
import { tasks } from './track'
export const subjects = tasks.slice(0, 6)
export type Grade = {
  seat: string
  name: string
  no: string
  times: (number | null)[]
}
export const totalSteps = (times: Grade['times']) =>
  times.length === 6 && times.every((n) => n !== null)
    ? times.reduce<number>((sum, n) => sum + n!, 0)
    : null

// Only comparable results are ranked. Equal 120 Hz counts share their place.
export function standing<T extends Grade>(rows: T[], stage: number) {
  const list = rows.map((row) => ({
    row,
    score: stage < 0 ? totalSteps(row.times) : row.times[stage],
    count: row.times.filter(Boolean).length,
    rank: 0,
  }))
  list.sort(
    (a, b) =>
      (a.score ?? Infinity) - (b.score ?? Infinity) ||
      b.count - a.count ||
      a.row.name.localeCompare(b.row.name, 'zh-CN') ||
      a.row.seat.localeCompare(b.row.seat),
  )
  ranks(list, (item) => item.score).forEach((rank, i) => (list[i].rank = rank))
  return list
}
