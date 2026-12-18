// A tile caches candidates, never a rounded pose or a sampled distance. At any
// point inside it, distance to a segment can change by at most half the diagonal.
// Hence no segment farther than min + diagonal at the centre can win.
type Point = { x: number; z: number; y: number }
type Tile = { ids: number[]; cells: (number[] | undefined)[] }
export function centerline(points: Point[], port = false) {
  const n = points.length - 1
  const segments = Array.from({ length: n }, (_, i) => {
    const { x, z } = points[i],
      dx = points[i + 1].x - x,
      dz = points[i + 1].z - z
    return { x, z, dx, dz, length2: dx * dx + dz * dz, length: Math.hypot(dx, dz) }
  })
  const all = segments.map((_, i) => i)
  const tiles = new Map<number, Tile>()
  const coarse = 32,
    size = 4,
    stride = coarse / size

  function nearest(x: number, z: number, ids: number[], start = 0, end = n) {
    let best = Infinity,
      s = 0,
      d = 0
    for (const i of ids) {
      if (i < start || i >= end) continue
      const v = segments[i],
        u = x - v.x,
        w = z - v.z
      const t = Math.max(0, Math.min(1, (u * v.dx + w * v.dz) / v.length2))
      const r = (u - t * v.dx) ** 2 + (w - t * v.dz) ** 2
      if (r < best) {
        best = r
        s = i + t
        d = (v.dx * w - v.dz * u) / v.length
      }
    }
    return { s, d, dist: Math.sqrt(best) }
  }
  function narrow(ids: number[], x: number, z: number, side: number) {
    const limit = nearest(x, z, ids).dist + Math.SQRT2 * side + 1e-8
    // Distance to a segment's bounding box is a conservative lower bound.
    return ids.filter((i) => {
      const v = segments[i]
      const dx = Math.max(0, Math.abs(x - v.x - v.dx / 2) - Math.abs(v.dx) / 2)
      const dz = Math.max(0, Math.abs(z - v.z - v.dz / 2) - Math.abs(v.dz) / 2)
      return dx * dx + dz * dz <= limit * limit
    })
  }
  function candidates(x: number, z: number) {
    if (Math.abs(x) > 512 || Math.abs(z) > 512) return port ? [] : all
    const a = Math.floor(x / coarse),
      b = Math.floor(z / coarse),
      key = a * 64 + b
    let tile = tiles.get(key)
    if (!tile) {
      // Preserve the original port grid's finite footprint (also used by replay).
      const ids = port
        ? all.filter((i) => {
            const p = points[i]
            return (
              Math.abs(Math.floor(p.x / coarse) - a) <= 1 && Math.abs(Math.floor(p.z / coarse) - b) <= 1
            )
          })
        : narrow(all, (a + 0.5) * coarse, (b + 0.5) * coarse, coarse)
      tile = { ids, cells: [] }
      tiles.set(key, tile)
    }
    const u = Math.floor(x / size),
      v = Math.floor(z / size)
    const id = (u - a * stride) * stride + (v - b * stride)
    return (tile.cells[id] ??= narrow(tile.ids, (u + 0.5) * size, (v + 0.5) * size, size))
  }
  const project = (x: number, z: number, start = 0, end = n) =>
    start === 0 && end === n ? nearest(x, z, candidates(x, z)) : nearest(x, z, all, Math.floor(start), end)
  project.clearCache = () => tiles.clear()
  return project
}

export function heightAt(points: Point[], s: number) {
  const i = Math.min(points.length - 2, Math.floor(s)),
    y = points[i].y
  return y + (points[i + 1].y - y) * (s - i)
}
