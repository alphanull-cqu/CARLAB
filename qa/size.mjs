// Count exact duplicate token runs in production TS/JS modules. This deliberately
// misses renamed variables and semantically similar code. Report several thresholds.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { unzipSync } from 'fflate'
import ts from 'typescript'

const tag = 'v3.2.0'
const scope = [
  'src',
  'teacher',
  'league',
  'public/*.js',
  'public/*.py',
  'qa',
  'index.html',
  'serve.ps1',
  '启动游戏.cmd',
  'vite.config.js',
]
const git = (...args) => execFileSync('git', args, { maxBuffer: 32 * 1024 * 1024 })
const base = unzipSync(git('archive', '--format=zip', tag, ...scope))
const tracked = git('ls-files', '-z', '--', ...scope)
  .toString()
  .split('\0')
function tokens(file, source) {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
  const words = []
  function visit(node) {
    const parts = node.getChildren(sf)
    if (parts.length) parts.forEach(visit)
    else if (node.getWidth()) words.push(node.getText(sf))
  }
  visit(sf)
  return words
}
function repeated(modules, width) {
  const seen = new Set()
  let count = 0
  for (const words of modules) {
    let end = 0
    for (let i = 0; i <= words.length - width; i++) {
      const key = words.slice(i, i + width).join('\0')
      if (!seen.has(key)) seen.add(key)
      else {
        count += i + width - Math.max(end, i)
        end = i + width
      }
    }
  }
  return count
}
for (const old of [true, false]) {
  const files = (old ? Object.keys(base) : tracked)
    .filter((f) => /\.(?:ts|m?js|py|css|html|cmd|ps1)$/.test(f))
    .sort()
  const modules = []
  let lines = 0,
    nonblank = 0,
    qa = 0,
    main = 0
  for (const file of files) {
    const s = (old ? Buffer.from(base[file]) : readFileSync(file)).toString()
    const rows = s.replace(/\r?\n$/, '').split(/\r?\n/)
    if (file.startsWith('qa/')) {
      qa += rows.length
      continue
    }
    lines += rows.length
    nonblank += rows.filter((r) => r.trim()).length
    if (file === 'src/main.ts') main = rows.length
    if (/\.(ts|m?js)$/.test(file)) modules.push(tokens(file, s))
  }
  console.log(old ? tag : 'working tree', {
    lines,
    nonblank,
    main,
    qa,
    tokens: modules.reduce((n, w) => n + w.length, 0),
    duplicates: [20, 30, 35, 40].map((min) => ({ min, tokens: repeated(modules, min) })),
  })
}
