import { defineConfig } from 'vite'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs'
mkdirSync('public/python', { recursive: true })
for (const name of [
  'pyodide.js',
  'pyodide.asm.js',
  'pyodide.asm.wasm',
  'pyodide-lock.json',
  'python_stdlib.zip',
]) {
  copyFileSync('node_modules/pyodide/' + name, 'public/python/' + name)
}
const lock = JSON.parse(readFileSync('public/python/pyodide-lock.json', 'utf8'))
for (const name of ['numpy', 'opencv-python']) {
  const { file_name, sha256 } = lock.packages[name]
  const path = 'public/python/' + file_name
  if (createHash('sha256').update(readFileSync(path)).digest('hex') !== sha256)
    throw Error('Python 离线包校验失败 ' + path)
}
const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}
export default defineConfig({
  base: './',
  preview: { headers },
  server: {
    headers,
    port: 5176,
    watch: {
      ignored: ['**/*.zip', '**/交付/**', '**/qa/**', '**/第三方许可/**', '**/教学资料/**', '**/evidence/**'],
    },
  },
  build: {
    chunkSizeWarningLimit: 750,
    rollupOptions: {
      output: {
        manualChunks: {
          engine: ['three'],
          editor: ['codemirror', '@codemirror/lang-python', '@codemirror/theme-one-dark'],
        },
      },
    },
  },
})
