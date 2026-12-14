import { build } from 'esbuild'
import { copyFileSync, mkdirSync } from 'node:fs'
mkdirSync('teacher/bin', { recursive: true })
await build({
  entryPoints: ['teacher/host.mjs'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  outfile: 'teacher/bin/room.cjs',
  minify: true,
})
copyFileSync('teacher/tower.html', 'teacher/bin/tower.html')

await build({
  entryPoints: ['teacher/observer.ts'],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  outfile: 'teacher/bin/observer.js',
  minify: true,
})
copyFileSync('teacher/observer.html', 'teacher/bin/observer.html')

await build({
  entryPoints: ['teacher/school.ts'],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  outfile: 'teacher/bin/school.js',
  minify: true,
})
for (const name of ['school.html', 'school.css']) copyFileSync('teacher/' + name, 'teacher/bin/' + name)
