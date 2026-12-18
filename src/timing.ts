export const physicsHz = 120
export const stamp = (steps: number) => {
  const ms = Math.round((steps * 1000) / physicsHz)
  return (
    String(Math.floor(ms / 60000)).padStart(2, '0') +
    ':' +
    String(Math.floor(ms / 1000) % 60).padStart(2, '0') +
    '.' +
    String(ms % 1000).padStart(3, '0')
  )
}
export const difference = (steps: number) =>
  (steps > 0 ? '+' : steps < 0 ? '−' : '±') + (Math.abs(steps) / physicsHz).toFixed(3) + ' s'

// Input is already in display order. Unfinished rows do not receive a place.
export function ranks<T>(rows: T[], score: (row: T) => number | null | undefined) {
  let rank = 0,
    previous: number | null | undefined
  return rows.map((row, i) => {
    const value = score(row)
    if (value == null) return 0
    if (value !== previous) rank = i + 1
    previous = value
    return rank
  })
}
