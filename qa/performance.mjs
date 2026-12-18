// Compare release and working tree in one process. No writes, no student code execution.
import { build } from 'esbuild'
import { unzipSync } from 'fflate'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createRequire } from 'node:module'
import { relative } from 'node:path'
import assert from 'node:assert/strict'

const baseline = unzipSync(execFileSync('git', ['archive', '--format=zip', 'v3.2.0', 'src']))
async function engine(old) {
  const bundle = await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: [
        "export {Simulation,idle} from './src/sim'",
        "export {measure} from './src/python'",
        "export {devices} from './src/programs'",
        "export {PortSim,pose,portRoad} from './src/circuit'",
        "export {roadInfo,project} from './src/track'",
        "export {ChallengeSim,challengeRoad} from './src/challenge'",
        "export {observe,verifyRun} from './src/race'",
        "export {pack,replay} from './src/recording'",
      ].join('\n'),
    },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    packages: 'external',
    write: false,
    plugins: old
      ? [
          {
            name: 'baseline',
            setup(b) {
              b.onLoad({ filter: /\.ts$/ }, ({ path }) => {
                const key = relative(process.cwd(), path).replaceAll('\\', '/')
                assert(baseline[key], key)
                return { contents: baseline[key], loader: 'ts' }
              })
            },
          },
        ]
      : [],
  })
  const module = { exports: {} }
  Function(
    'module',
    'exports',
    'require',
    bundle.outputFiles[0].text,
  )(module, module.exports, createRequire(import.meta.url))
  return module.exports
}
const base = await engine(true),
  next = await engine(false)
const create = (e, i, v = 0) =>
  i === 9 ? new e.PortSim() : i === 10 ? new e.ChallengeSim() : new e.Simulation(i, v)
let steps = 0,
  runs = 0,
  samples = 0
function compare(stage, variant, ticks) {
  const a = create(base, stage, variant),
    b = create(next, stage, variant)
  for (const t of ticks) {
    if (t.input) {
      base.observe(a, t.input, t.reads, t.cmd)
      next.observe(b, t.input, t.reads, t.cmd)
    }
    const read = (e, s) => e.measure(s, e.devices[stage], [], true, samples, [])
    // The release's mountain fixtures polluted the port radar. Filter these ONLY
    // for measuring sensors, not during any comparison of the physics steps.
    const source = stage === 10 ? Object.assign(Object.create(a), { obstacles: () => a.blocks }) : a
    assert.deepEqual(read(next, b), read(base, source))
    samples++
    for (let k = 0; k < 6 && !a.status; k++) {
      a.step(t.cmd)
      b.step(t.cmd)
      assert.deepEqual(b.p, a.p)
      assert.deepEqual(b.lead, a.lead)
      assert.equal(b.s, a.s)
      assert.equal(b.d, a.d)
      assert.equal(b.status, a.status)
      steps++
    }
    if (a.status) break
  }
  assert.equal(b.success, a.success)
  assert.deepEqual(b.stats(), a.stats())
  if (stage === 10) assert.deepEqual(b.score(), a.score())
}
for (const name of process.argv.slice(2)) {
  const bytes = readFileSync(name)
  const file = JSON.parse(bytes[0] === 31 ? gunzipSync(bytes) : bytes)
  for (const run of file.reports ?? [file]) {
    if (run.seq) {
      const ticks = run.seq.map((cmd) => ({ cmd }))
      compare(10, 0, ticks)
      for (const e of [base, next]) assert.deepEqual(e.replay(e.pack(ticks)), run.score)
    } else {
      if (!run.success || run.trial) continue
      for (const e of [base, next]) assert(e.verifyRun(run), 'stage ' + run.stage)
      compare(run.stage, run.variant, run.ticks)
    }
    runs++
  }
}
console.log({ runs, steps, samples })
let seed = 431
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
const points = Array.from({ length: 20000 }, () => [random() * 500 - 250, random() * 500 - 250])
for (const key of ['roadInfo', 'portRoad', 'challengeRoad'])
  for (const [x, z] of points) assert.deepEqual(next[key](x, z), base[key](x, z))
for (let i = 0; i < 11; i++)
  compare(
    i,
    0,
    Array.from({ length: 100 }, () => ({
      cmd: { ...next.idle(), v: random() * 30 - 6, steer: random() * 70 - 35 },
    })),
  )
let checksum = 0
function time(name, count, make) {
  const fns = [base, next].map(make)
  const times = [[], []]
  for (let j = 0; j < 7; j++)
    for (const n of j % 2 ? [1, 0] : [0, 1]) {
      const fn = fns[n],
        start = performance.now()
      for (let i = 0; i < count; i++) checksum += fn(i)
      if (j >= 2) times[n].push(((performance.now() - start) * 1000) / count)
    }
  const [a, b] = times.map((s) => s.sort((x, y) => x - y)[2])
  console.log(name, 'µs', a.toFixed(3), '→', b.toFixed(3), 'x' + (a / b).toFixed(2))
}
time('road', 20000, (e) => (i) => e.roadInfo(...points[i]).gap)
for (const i of [0, 1, 2, 3, 4, 5, 9, 10])
  time('measure ' + i, 300, (e) => {
    const s = create(e, i)
    return (j) => {
      s.p.x += 0.0002
      const m = e.measure(s, e.devices[i], [], true, j, [])
      return m.time + (m.radar?.length || 0) + (m.ultra?.front || 0) + m.speed + m.frame
    }
  })
for (const i of [0, 9, 10])
  time('step ' + i, 12000, (e) => {
    const cmd = e.idle()
    let s = create(e, i)
    return (j) => {
      if (j % 1200 === 0) s = create(e, i)
      s.step(cmd)
      return s.s
    }
  })
assert(Number.isFinite(checksum))
