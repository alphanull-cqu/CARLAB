// Standalone browser QA. Use an isolated browser profile, never students' data.
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { join, resolve, extname, sep } from 'node:path'
import assert from 'node:assert/strict'

const puppeteer = createRequire(import.meta.url)('puppeteer-core')
const roots = [process.argv[2] || 'dist', process.argv[4]].filter(Boolean).map((path) => resolve(path))
let dir = roots[0]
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
  for (let pass = 0; pass < Number(process.argv[3] || 3) * roots.length; pass++) {
    const i = Math.floor(pass / roots.length)
    const version = i % 2 ? roots.length - 1 - (pass % roots.length) : pass % roots.length
    dir = roots[version]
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
    const session = await p.createCDPSession()
    const retained = async () => {
      await session.send('HeapProfiler.collectGarbage')
      const { usedSize, backingStorageSize } = await session.send('Runtime.getHeapUsage')
      return { usedSize, backingStorageSize }
    }
    const menu = { ...(await sample()), ...(await retained()) }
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
    const park = { ...(await sample()), ...(await retained()) }
    console.log(JSON.stringify({ version, menu, park }))
    if (i === 0) {
      const snap = async (name) => {
        if (process.env.CARLAB_SHOTS)
          await p.screenshot({ path: join(process.env.CARLAB_SHOTS, version + '-' + name + '.png') })
      }
      await snap('park')
      await click('jlStart')
      await p.waitForSelector('#jlMap')
      console.log('dock', version, JSON.stringify({ ...(await sample()), ...(await retained()) }))
      await click('jlLens')
      await p.waitForSelector('#sample')
      assert(await p.evaluate(() => document.getElementById('sample').width > 0))
      await p.evaluate(() => document.querySelector('#overlay [data-act=close]')?.click())
      await p.waitForFunction(() => document.getElementById('pyState').textContent.includes('CPython'), {
        timeout: 90000,
      })
      await p.waitForSelector('.cm-content')
      await p.click('.cm-content')
      await p.keyboard.down('Control')
      await p.keyboard.press('a')
      await p.keyboard.up('Control')
      await p.keyboard.sendCharacter(
        `from carlab import Car, show_image
import cv2
car = Car()
car.open_camera("front")
car.open_camera("rear")
while car.step():
    f = car.read_camera("front")
    r = car.read_camera("rear")
    if f is not None and r is not None:
        assert f.image.shape == r.image.shape == (126, 224, 3)
        show_image("gray", cv2.cvtColor(f.image, cv2.COLOR_BGR2GRAY))
        print("CHECK", car.speed, int(f.image.sum()), int(r.image.sum()))
`,
      )
      await snap('bench')
      await click('run')
      try {
        await p.waitForFunction(() => document.getElementById('console').textContent.includes('CHECK'), {
          timeout: 20000,
        })
      } catch (err) {
        console.error(await p.evaluate(() => document.getElementById('console').textContent.slice(-460)))
        throw err
      }
      await p.waitForFunction(
        () => document.getElementById('console').textContent.split('CHECK').length >= 4,
      )
      console.log(
        'camera',
        version,
        await p.evaluate(() =>
          document
            .getElementById('console')
            .textContent.match(/CHECK[^\n]+/g)
            ?.slice(0, 3),
        ),
      )
      await click('stop')
      await click('records')
      const open = await p.waitForSelector('#overlay [data-act^="detail:"]', { timeout: 8000 })
      await open.click()
      await p.waitForSelector('#trail')
      await click('play')
      await p.waitForFunction(() => +document.getElementById('scrub').value > 0)
      await click('close')
      console.log('CPython commands, lens, saved report and playback OK')
      if (process.env.CARLAB_ARCHIVE && version === 0) {
        // A separate, completed test profile exercises restore, isolation and the custom track editor.
        await p.reload()
        await p.waitForSelector('#lounge [data-act=restore]')
        p.on('dialog', (dialog) =>
          dialog.type() === 'confirm' && dialog.message().startsWith('导入 ')
            ? dialog.accept()
            : dialog.dismiss(),
        )
        for (let pass = 0; pass < 2; pass++) {
          const choose = p.waitForFileChooser()
          await click('restore')
          await (await choose).accept([resolve(process.env.CARLAB_ARCHIVE)])
          await p.waitForFunction(() =>
            /已恢复|未导入/.test(document.getElementById('issue')?.textContent || ''),
          )
          assert.match(await p.$eval('#issue', (el) => el.textContent), /已恢复/)
        }
        await click('continue')
        await p.waitForFunction(() => document.getElementById('lounge').hidden)
        await click('records')
        await p.waitForSelector('#overlay [data-act^="detail:"]')
        const rows = await p.$$('#overlay [data-act^="detail:"]')
        assert.equal(rows.length, 8)
        await click('close')
        await click('map')
        await click('builder')
        await p.waitForSelector('#layout')
        await click('blank')
        await click('undo')
        await click('saveLayout')
        assert.equal(await p.$eval('#why', (el) => el.textContent), '已保存')
        await click('close')
        await click('map')
        await click('classroom')
        await click('grades')
        await p.waitForSelector('#overlay table')
        assert.equal((await p.$$('#overlay [data-act^="detail:"]')).length, 0)
        console.log('Restore twice, 8 isolated reports, editor undo/save and empty teacher inbox OK')
      }
    }
    assert.deepEqual(errors, [])
    await context.close()
  }
} finally {
  await browser.close()
  server.close()
}
