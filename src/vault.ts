import type { Report } from './report'
import { summary, verifyRun, results, type Entry, edition } from './race'
type Fields = Record<string, unknown>
export type Player = { id: string; name: string; no: string; updated: number; data: Fields }
export let active: Player | undefined
export const teacher = () => 'teacher/' + owner()
export function owner() {
  if (!active) throw Error('请先选择玩家')
  return active.id
}
let connection: Promise<IDBDatabase> | undefined
function database() {
  return (connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('carlab-3', 1)
    req.onupgradeneeded = () => {
      const d = req.result
      d.createObjectStore('players', { keyPath: 'id' })
      for (const k of ['reports', 'entries'])
        d.createObjectStore(k, { keyPath: ['scope', 'uid'] }).createIndex('scope', 'scope')
      d.createObjectStore('meta')
    }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => resolve(req.result)
  }))
}
function wait<T>(req: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
async function write(keys: string[], change: (tx: IDBTransaction) => void) {
  const d = await database()
  return new Promise<void>((resolve, reject) => {
    const tx = d.transaction(keys, 'readwrite')
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error || Error('写入中止'))
    try {
      change(tx)
    } catch (e) {
      tx.abort()
      reject(e)
    }
  })
}
export async function players(): Promise<Player[]> {
  const list = await wait((await database()).transaction('players').objectStore('players').getAll())
  return list.sort((a, b) => b.updated - a.updated)
}
export async function meta(key: string) {
  return wait((await database()).transaction('meta').objectStore('meta').get(key))
}
export function identity(name: string, no: string) {
  if (
    typeof name !== 'string' ||
    typeof no !== 'string' ||
    !/^[^<>\x00-\x1f]{1,32}$/.test(name.trim()) ||
    !/^[a-zA-Z0-9_-]{1,40}$/.test(no.trim())
  )
    throw Error('请填写姓名与学号，学号使用数字、字母、短横线或下划线')
  return { name: name.trim(), no: no.trim() }
}
export async function create(name: string, no: string) {
  const p = { id: crypto.randomUUID(), ...identity(name, no), data: {}, updated: Date.now() }
  if ((await players()).some((a) => a.no === p.no)) throw Error('学号已存在，请切换到已有档案')
  await write(['players'], (tx) => tx.objectStore('players').add(p))
  return p
}
export async function select(p: Player) {
  if (active) throw Error('请先退出当前玩家')
  await write(['meta'], (tx) => tx.objectStore('meta').put(p.id, 'last'))
  active = p
}
export async function removeActive(no: string) {
  const id = owner(),
    inbox = teacher()
  if (active!.no !== no.trim()) throw Error('学号不符合当前档案')
  await flush()
  await write(['players', 'entries', 'reports', 'meta'], (tx) => {
    tx.objectStore('players').delete(id)
    for (const k of ['entries', 'reports']) {
      const store = tx.objectStore(k)
      for (const scope of [id, inbox]) store.delete(IDBKeyRange.bound([scope], [scope, []]))
    }
    const meta = tx.objectStore('meta')
    const last = meta.get('last')
    last.onsuccess = () => {
      if (last.result === id) meta.delete('last')
    }
  })
  active = undefined
}
export async function changeIdentity(name: string, no: string) {
  const p = active!,
    fields = identity(name, no)
  if ((await players()).some((a) => a.no === fields.no && a.id !== p.id)) throw Error('该学号已经建档')
  await write(['players'], (tx) => tx.objectStore('players').put({ ...p, ...fields }))
  Object.assign(p, fields)
}
export function read<T>(key: string, fallback: T): T {
  if (key === 'student') return (active?.name ?? fallback) as T
  if (key === 'studentNo') return (active?.no ?? fallback) as T
  return (active?.data[key] ?? fallback) as T
}
// Keep at most one unsnapshotted player write for synchronous changes. Once
// IndexedDB clones the value, any further edit starts its own transaction.
let queued: Player | undefined
let saving = Promise.resolve()
const pendingReports = new Set<Promise<void>>()
export async function flush() {
  await Promise.all([saving, ...pendingReports])
}
export function save(key: string, value: unknown) {
  if (!active) return
  const p = active
  p.data[key] = value
  p.updated = Date.now()
  if (queued === p) return
  queued = p
  saving = write(['players'], (tx) => {
    queued = undefined
    tx.objectStore('players').put(p)
  }).catch(() => {
    if (queued === p) queued = undefined
    const label = document.getElementById('saved')
    if (label) label.textContent = '写入失败'
    window.dispatchEvent(new Event('vault-error'))
  })
}
export async function entries(scope = owner()): Promise<Entry[]> {
  if (pendingReports.size) await Promise.allSettled(pendingReports)
  const all = await wait(
    (await database()).transaction('entries').objectStore('entries').index('scope').getAll(scope),
  )
  return all.sort((a, b) => b.id - a.id)
}
export async function getReport(uid: string, scope = owner()): Promise<Report> {
  const row = await wait((await database()).transaction('reports').objectStore('reports').get([scope, uid]))
  if (!row) throw Error('未找到该份运行记录')
  return row.report
}
export async function digest(code: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))
  return Array.from(new Uint8Array(buf), (v) => v.toString(16).padStart(2, '0')).join('')
}
function insert(tx: IDBTransaction, scope: string, r: Report, valid: boolean) {
  const uid = r.uid!
  r.verified = !!(valid && r.success && !r.trial && r.rules)
  tx.objectStore('reports').add({ scope, uid, report: r })
  tx.objectStore('entries').add({ scope, ...summary(r, valid) })
}
function sameReport(a: Report | Entry, b: Report) {
  return (
    a.sourceHash === b.sourceHash &&
    a.id === b.id &&
    a.studentNo === b.studentNo &&
    a.steps === b.steps &&
    a.stage === b.stage
  )
}
async function check(r: Report, local = false) {
  r.uid ??= crypto.randomUUID()
  if (!/^[a-zA-Z0-9-]{1,64}$/.test(r.uid)) throw Error('无效记录编号')
  const value = await digest(r.code)
  if (r.sourceHash && r.sourceHash !== value) throw Error('程序指纹不一致')
  r.sourceHash = value
  return local || (r.version === edition && verifyRun(r))
}
export function storeReport(r: Report, scope = owner()) {
  const pending = persistReport(r, scope)
  pendingReports.add(pending)
  const done = () => pendingReports.delete(pending)
  pending.then(done, done)
  return pending
}
async function persistReport(r: Report, scope: string) {
  const valid = await check(r, scope === owner())
  try {
    await write(['reports', 'entries'], (tx) => insert(tx, scope, r, valid))
  } catch (e) {
    if ((e as Error).name !== 'ConstraintError') throw e
    const prev = await getReport(r.uid!, scope)
    if (!sameReport(prev, r)) throw Error('记录编号冲突，已保留原记录')
  }
}
// Keep the JSON format compatible with early 3.0 archives. Build one report at
// a time so a semester of frames never becomes a single huge JS string.
export function gzip(blob: Blob) {
  return new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob()
}
export async function backup(p: Player) {
  // Classroom access stays bound to this installation, never to an imported file.
  const data = { ...p.data }
  delete data.classLink
  for (const key of Object.keys(data)) if (key.startsWith('jl')) delete data[key]
  const header = '{"format":"CARLAB-3","player":' + JSON.stringify({ ...p, data }) + ',"reports":['
  const files: Blob[] = []
  let parts: BlobPart[] = [header],
    size = 0
  async function finish() {
    const blob = new Blob([...parts, ']}'])
    if (blob.size > 512 * 1024 * 1024) throw Error('单份报告太大，无法压缩到可导入的分卷，请另存运行报告。')
    files.push(typeof CompressionStream !== 'undefined' ? await gzip(blob) : blob)
    parts = [header]
    size = 0
  }
  for (const row of await entries(p.id)) {
    const item = new Blob([JSON.stringify(await getReport(row.uid!, p.id))])
    if (size && size + item.size > 96 * 1024 * 1024) await finish()
    if (size) parts.push(',')
    parts.push(item)
    size += item.size
  }
  await finish()
  return files.map((file, i) => {
    const link = document.createElement('a')
    link.download =
      'CARLAB-' +
      p.name +
      '-' +
      new Date().toISOString().slice(0, 10) +
      (files.length > 1 ? '-' + (i + 1) + 'of' + files.length : '') +
      '.carlab'
    link.href = URL.createObjectURL(file)
    link.textContent = '下载第 ' + (i + 1) + ' 卷　' + (file.size / 1048576).toFixed(1) + ' MB'
    setTimeout(() => URL.revokeObjectURL(link.href), files.length === 1 ? 10000 : 1800000)
    return link
  })
}
export type Validator = (r: Report) => Report
type Version = { stage: number; code: string }
// Maintain local-first order without a quadratic findIndex scan over the semester.
function mergeVersions(local: Fields, incoming: Fields) {
  const versions = (source: Fields) => (source.versions as Version[] | undefined) ?? []
  const copies = [...versions(local), ...versions(incoming)]
  for (const [key, code] of Object.entries(incoming)) {
    if (key.startsWith('lab2.draft.') && typeof code === 'string' && key in local && local[key] !== code)
      copies.push({ stage: Number(key.split('.').pop()), code })
  }
  const seen = new Map<number, Set<string>>()
  return copies.filter(({ stage, code }) => {
    let programs = seen.get(stage)
    if (!programs) seen.set(stage, (programs = new Set()))
    if (programs.has(code)) return false
    programs.add(code)
    return true
  })
}
export async function restore(file: File, validate: Validator, layout: (x: any) => unknown) {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer())
  const stream =
    head[0] === 31 && head[1] === 139
      ? file.stream().pipeThrough(new DecompressionStream('gzip'))
      : file.stream()
  const reader = stream.getReader(),
    chunks: BlobPart[] = []
  let size = 0
  while (true) {
    const chunk = await reader.read()
    if (chunk.done) break
    size += chunk.value.byteLength
    if (size > 512 * 1024 * 1024) {
      await reader.cancel()
      throw Error('存档解压后超过 512 MB，请分卷迁移')
    }
    chunks.push(chunk.value as BlobPart)
  }
  const pack = JSON.parse(await new Blob(chunks).text()),
    p: Player = pack.player
  if (pack.format !== 'CARLAB-3' || !p?.data || typeof p.data !== 'object' || !Array.isArray(pack.reports))
    throw Error('无法识别该个人存档')
  const fields = identity(p.name, p.no)
  const all = await players()
  const old = all.find((a) => a.no === fields.no)
  if (
    old &&
    navigator.locks &&
    (await navigator.locks.query()).held?.some((lock) => lock.name === 'carlab-player-' + old.id)
  )
    throw Error('请先退出其他窗口正在使用的该档案')
  if (old && old.name !== fields.name) throw Error('本机同学号的姓名不一致，未写入任何内容')
  if (
    !confirm(
      '导入 ' +
        fields.name +
        ' 的 ' +
        pack.reports.length +
        ' 份记录？' +
        (old ? ' 已有草稿优先，冲突版本保留在档案中。' : ''),
    )
  )
    return
  const data: Fields = {}
  for (const [k, x] of Object.entries(p.data)) {
    if (k === 'signModel' && typeof x === 'string' && x.length <= 80000 && x) data.signModel = x
    if (/^lab2\.draft\.(?:[0-9]|10)$/.test(k) && typeof x === 'string' && x.length <= 100000) data[k] = x
    if (k === 'course' && typeof x === 'string') data[k] = x.slice(0, 48)
    if (k === 'layout') data[k] = layout(x)
    if (k === 'legacyProgress' && Array.isArray(x)) data[k] = progress(x)
    if (k === 'recent' && Number.isInteger(x) && Number(x) >= 0 && Number(x) < 10) data[k] = x
    if (['audio', 'ghost', 'clock', 'hudcam'].includes(k) && typeof x === 'boolean') data[k] = x
    if (k === 'model' && [0, 1, 2].includes(x as number)) data[k] = x
    if (k === 'quality' && [0.65, 0.85, 1, 1.25].includes(x as number)) data[k] = x
    if (k === 'camera' && Number.isInteger(x) && Number(x) >= 0 && Number(x) < 6) data[k] = x
    if (k === 'map' && (x === 'port' || x === 'park')) data[k] = x
    if ((k === 'parked' || k === 'moored') && x && typeof x === 'object') data[k] = x
    if (k === 'versions' && Array.isArray(x))
      data[k] = x.filter(
        (v) => typeof v?.code === 'string' && Number.isInteger(v.stage) && v.stage >= 0 && v.stage <= 10,
      )
  }
  const dest: Player = {
    id: old?.id ?? crypto.randomUUID(),
    ...fields,
    updated: Date.now(),
    data: { ...data, ...old?.data },
  }
  dest.data.legacyProgress = progress([
    ...((data.legacyProgress as number[]) || []),
    ...((old?.data.legacyProgress as number[]) || []),
  ])
  dest.data.versions = mergeVersions(old?.data ?? {}, data)
  const known = new Map((await entries(dest.id)).map((r) => [r.uid, r]))
  const fresh: [Report, boolean][] = []
  for (const item of pack.reports) {
    const r = validate(item),
      ok = await check(r)
    if (
      r.version === edition &&
      (r.playerId ? r.playerId !== p.id : r.studentNo !== p.no || r.student !== p.name)
    )
      throw Error('发现不同玩家的报告，已取消导入')
    if (r.version === edition) r.playerId = dest.id
    const prev = known.get(r.uid)
    if (prev) {
      if (!sameReport(prev, r)) throw Error('同一记录内容冲突，已取消导入')
      continue
    }
    fresh.push([r, ok])
    known.set(r.uid, summary(r, ok))
  }
  const scores = results([...known.values()])
  dest.data.progress = progress([
    ...(dest.data.legacyProgress as number[]),
    ...scores.flatMap((score, i) => (score ? [i] : [])),
  ])
  await write(['players', 'reports', 'entries'], (tx) => {
    tx.objectStore('players').put(dest)
    for (const [r, ok] of fresh) insert(tx, dest.id, r, ok)
  })
  return dest
}
export function progress(values: unknown[]) {
  return [
    ...new Set(values.filter((n): n is number => Number.isInteger(n) && Number(n) >= 0 && Number(n) < 6)),
  ]
}
function legacyValue(k: string) {
  try {
    return JSON.parse(localStorage.getItem('jialing.' + k) ?? 'null')
  } catch {
    return null
  }
}
export async function legacy() {
  const data: Fields = {}
  for (const k of [
    'progress',
    'course',
    'layout',
    'model',
    'audio',
    'quality',
    ...Array.from({ length: 9 }, (_, i) => 'lab2.draft.' + i),
  ]) {
    const v = legacyValue(k)
    if (v !== null) data[k] = v
  }
  const recovered = []
  for (let i = 0; i < 6; i++) {
    const entry = legacyValue('lab2.passed.' + i)
    if (typeof entry?.code === 'string' && entry.code.trim() && data['lab2.draft.' + i] !== entry.code)
      recovered.push({ stage: i, code: entry.code })
  }
  if (recovered.length) data.versions = recovered
  const done = await meta('legacy')
  const rows: Report[] = []
  const req = indexedDB.open('carlab-lab-v2')
  req.onupgradeneeded = () => req.transaction!.abort()
  const old = await wait(req).catch(() => null)
  if (old) {
    try {
      if (old.objectStoreNames.contains('reports')) {
        const cursor = old.transaction('reports').objectStore('reports').openCursor()
        await new Promise<void>((ok, no) => {
          cursor.onerror = () => no(cursor.error)
          cursor.onsuccess = () => {
            const c = cursor.result
            if (!c) return ok()
            const r = c.value
            if (!done?.ids?.includes(r.id))
              rows.push({ id: r.id, student: r.student, stage: r.stage, course: r.course } as Report)
            c.continue()
          }
        })
      }
    } finally {
      old.close()
    }
  }
  return { data: done?.claimed ? {} : data, student: String(legacyValue('student') || '未标注'), rows }
}
export async function claim(
  data: Fields,
  ids: number[],
  asTeacher: boolean,
  validate: Validator,
  layout: (x: any) => unknown,
) {
  const p = active!,
    target = asTeacher ? teacher() : owner()
  const old = (await meta('legacy')) ?? { ids: [], claimed: false }
  const taking = Object.keys(data).length > 0 && !asTeacher
  if (taking && old.claimed) throw Error('该组草稿已认领')
  const dest = structuredClone(p)
  if (taking) {
    const deep = { ...data }
    if (deep.layout) deep.layout = layout(deep.layout)
    if (deep.progress) deep.legacyProgress = deep.progress = progress(deep.progress as number[])
    if (![0, 1, 2].includes(Number(deep.model))) delete deep.model
    if (![0.65, 0.85, 1, 1.25].includes(Number(deep.quality))) delete deep.quality
    const versions = mergeVersions(dest.data, deep)
    dest.data = {
      ...deep,
      ...dest.data,
      versions,
      progress: progress([
        ...((deep.progress as number[]) || []),
        ...((p.data.progress as number[]) || []),
      ]),
    }
  }
  const incoming: Report[] = []
  if (ids.length) {
    const oldDb = await wait(indexedDB.open('carlab-lab-v2'))
    try {
      const store = oldDb.transaction('reports').objectStore('reports')
      for (const item of await Promise.all(ids.map((i) => wait(store.get(i))))) {
        const r = validate(item)
        r.uid = 'legacy-' + r.id
        r.source = '旧版归档'
        incoming.push(r)
      }
    } finally {
      oldDb.close()
    }
  }
  await write(['players', 'reports', 'entries', 'meta'], (tx) => {
    const req = tx.objectStore('meta').get('legacy')
    req.onsuccess = () => {
      const latest = req.result ?? old
      if ((taking && latest.claimed) || ids.some((i) => latest.ids.includes(i))) {
        tx.abort()
        return
      }
      if (taking) tx.objectStore('players').put(dest)
      tx.objectStore('meta').put(
        { ids: [...latest.ids, ...ids], claimed: latest.claimed || taking },
        'legacy',
      )
      for (const r of incoming) insert(tx, target, r, false)
    }
  })
  if (taking) Object.assign(p, dest)
}
