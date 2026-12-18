// Standalone browser QA. Use an isolated browser profile, never students' data.
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { join, resolve, extname, sep } from 'node:path'
import assert from 'node:assert/strict'

const puppeteer = createRequire(import.meta.url)('puppeteer-core')
const dir = resolve(process.argv[2] || 'dist')
const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
}
const server = createServer((req, res) => {
  const p = new URL(req.url, 'http://localhost').pathname
  const file = join(dir, p === '/' ? 'index.html' : p)
  if (!file.startsWith(dir + sep) || !existsSync(file)) {
    res.writeHead(404)
    res.end()
    return
  }
  res.writeHead(200, {
    'Content-Type': types[extname(file)] || 'application/octet-stream',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp',
    'Cache-Control': 'no-store',
  })
  res.end(readFileSync(file))
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: [
    '--enable-gpu',
    '--enable-precise-memory-info',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--window-size=1280,720',
  ],
})
try {
  for (let i = 0; i < Number(process.argv[3] || 3); i++) {
    const context = await browser.createBrowserContext(),
      p = await context.newPage()
    const errors = []
    p.on('pageerror', (e) => {
      errors.push(e.message)
      console.error(e.message.slice(0, 135))
    })
    await p.setViewport({ width: 1280, height: 720 })
    await p.evaluateOnNewDocument(() => {
      const webgl = WebGL2RenderingContext.prototype
      window.stats = { bytes: 0, draws: 0 }
      for (const m of [
        'bufferData',
        'drawElements',
        'drawElementsInstanced',
        'drawArrays',
        'drawArraysInstanced',
      ]) {
        const orig = webgl[m]
        webgl[m] = function (...args) {
          if (m === 'bufferData') stats.bytes += args[1]?.byteLength || Number(args[1]) || 0
          else stats.draws++
          return orig.apply(this, args)
        }
      }
      new MutationObserver(() => {
        if (!stats.ready && document.getElementById('pilot')) stats.ready = performance.now()
      }).observe(document, { childList: true, subtree: true })
    })
    await p.goto('http://127.0.0.1:' + server.address().port, { timeout: 60000 })
    await p.waitForSelector('#pilot', { timeout: 60000 })
    const sample = () =>
      p.evaluate(async () => {
        const frame = () => new Promise((r) => requestAnimationFrame(r))
        for (let j = 0; j < 8; j++) await frame()
        const d = stats.draws,
          t = performance.now()
        for (let j = 0; j < 35; j++) await frame()
        return {
          ms: +stats.ready.toFixed(1),
          interval: +((performance.now() - t) / 35).toFixed(2),
          draws: +((stats.draws - d) / 35).toFixed(2),
          buffers: stats.bytes,
          heap: performance.memory.usedJSHeapSize,
        }
      })
    const menu = await sample()
    const click = (a) =>
      p.evaluate((a) => {
        const el = [...document.querySelectorAll('[data-act="' + a + '"]')].find((b) => b.offsetWidth)
        if (!el) throw Error(a)
        el.click()
      }, a)
    await p.evaluate(() => {
      document.getElementById('pilot').value = '回归验证'
      document.getElementById('number').value = '000321'
    })
    await click('create')
    await p.waitForFunction(() => document.getElementById('lounge').hidden)
    const park = await sample()
    console.log(JSON.stringify({ menu, park }))
    if (i === 0) {
      await click('jlStart')
      await p.waitForSelector('#jlMap')
      console.log('dock', await sample())
      await click('jlLens')
      await p.waitForSelector('#sample')
      assert(await p.evaluate(() => document.getElementById('sample').width > 0))
      await p.evaluate(() => document.querySelector('#overlay [data-act=close]')?.click())
      await p.waitForFunction(() => document.getElementById('pyState').textContent.includes('CPython'), {
        timeout: 90000,
      })
      console.log('Python ready, lens ready')
    }
    assert.deepEqual(errors, [])
    await context.close()
  }
} finally {
  await browser.close()
  server.close()
}
