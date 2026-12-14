// Package from a clean build. Do not copy a teacher's live data directory.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { zipSync } from 'fflate'

const read = (path) => new Uint8Array(readFileSync(path))
if (process.platform !== 'win32' || process.arch !== 'x64' || !process.version.startsWith('v24.'))
  throw Error('需要 Windows x64 上的 Node.js 24')
if (!process.argv[2] || !readFileSync(process.argv[2], 'utf8').includes('Node.js is licensed'))
  throw Error('请提供与本机 Node.js 版本相同的 LICENSE 路径')
const version = JSON.parse(readFileSync('package.json', 'utf8')).version.split('.').slice(0, 2).join('.')
const prefix = 'CARLAB-' + version + '-'
const manual = prefix + 'Manual.html'
const common = { '使用手册.html': read('release/' + manual), LICENSE: read('LICENSE') }
function include(files, paths) {
  for (const name of paths) files[name] = read(name)
}
include(common, [
  '教学资料/01-学生任务单.md',
  '教学资料/02-教师讲义与评分.md',
  '教学资料/03-嘉陵杯开赛说明.md',
  '教学资料/04-班级收成绩.md',
])
const hashes = []
function save(name, bytes) {
  if (bytes) writeFileSync('release/' + name, bytes)
  hashes.push(
    createHash('sha256')
      .update(bytes || read('release/' + name))
      .digest('hex') +
      '  ' +
      name,
  )
}
const student = { ...common }
include(student, [
  '启动游戏.cmd',
  'serve.ps1',
  '快速开始.txt',
  'THIRD_PARTY.txt',
  'dist/index.html',
  'dist/driver.js',
  'dist/carlab.py',
])
for (const dir of ['dist/assets', 'dist/python', '第三方许可']) {
  const files = readdirSync(dir, { withFileTypes: true }).filter(
    (x) => x.isFile() && /\.(js|css|wasm|whl|zip|json|txt)$/.test(x.name),
  )
  include(
    student,
    files.map((f) => dir + '/' + f.name),
  )
}
save(prefix + 'Student.zip', zipSync(student, { level: 6 }))
const teacher = {
  ...common,
  '启动教师主机.cmd': read('teacher/启动教师主机.cmd'),
  '先读我.txt': read('teacher/先读我.txt'),
  '打开教师管理端.url': Buffer.from('[InternetShortcut]\r\nURL=http://127.0.0.1:5194/\r\n'),
  'node.exe': read(process.execPath),
  'Node-LICENSE.txt': read(process.argv[2]),
  'ws-LICENSE.txt': read('node_modules/ws/LICENSE'),
  'fflate-LICENSE.txt': read('node_modules/fflate/LICENSE'),
  'Three-LICENSE.txt': read('node_modules/three/LICENSE'),
}
for (const f of [
  'room.cjs',
  'school.html',
  'school.css',
  'school.js',
  'tower.html',
  'observer.html',
  'observer.js',
])
  teacher['bin/' + f] = read('teacher/bin/' + f)
save(prefix + 'Teacher-x64.zip', zipSync(teacher, { level: 6 }))
save(manual)
writeFileSync('release/SHA256.txt', hashes.join('\n') + '\n')
console.log(hashes.join('\n'))
