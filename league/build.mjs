import { build } from 'esbuild'
import { mkdirSync, copyFileSync } from 'node:fs'
mkdirSync('league/bin', { recursive: true })
await build({
  entryPoints: ['league/server.mjs'],
  platform: 'node',
  format: 'cjs',
  bundle: true,
  target: 'node24',
  outfile: 'league/bin/league.cjs',
})
await build({
  entryPoints: ['league/screen.ts'],
  platform: 'browser',
  bundle: true,
  minify: true,
  outfile: 'league/bin/screen.js',
})
for (const file of ['index.html', 'board.css']) copyFileSync('league/' + file, 'league/bin/' + file)
