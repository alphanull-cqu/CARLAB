// Only this worker can block. No map, scoring data or vehicle model is loaded here.
importScripts('./python/pyodide.js')
let claimed = false,
  config,
  header,
  bytes,
  logs = [],
  images = new Map(),
  plots = new Map()
const output = (s) => {
  if (logs.length < 24) logs.push(String(s).slice(0, 512))
}
const send = (kind, data) => {
  const frames = [...images.values()]
  postMessage(
    { kind, ...data, log: logs, images: frames, plots: Object.fromEntries(plots) },
    frames.map((x) => x.data.buffer),
  )
  logs = []
  images.clear()
  plots.clear()
}
const size = 224 * 126 * 4,
  decoder = new TextDecoder()
const bridge = {
  claim() {
    if (claimed) return false
    return (claimed = true)
  },
  tracing() {
    return config.tracing
  },
  devices() {
    return JSON.stringify(config.devices)
  },
  pixels(name) {
    const start = 65536 + (name === 'rear' ? size : 0)
    return bytes.slice(start, start + size)
  },
  image(name, w, h, proxy) {
    if (images.size >= 4 && !images.has(name)) return false
    const data = proxy.toJs().slice()
    images.set(name, { name, w, h, data })
    return true
  },
  plot(name, value) {
    if (plots.size >= 16 && !plots.has(name)) return false
    plots.set(name, value)
    return true
  },
  exchange(message) {
    const [opened, reads, drive, executed, variables] = JSON.parse(message)
    send('wait', { opened, reads, drive, executed, variables })
    while (Atomics.load(header, 0) === 0) Atomics.wait(header, 0, 0)
    const n = Atomics.exchange(header, 0, 0)
    return n < 0 ? '' : decoder.decode(bytes.slice(8, 8 + n))
  },
}
function fault(e) {
  const msg = String(e?.message || e)
  const a = msg.indexOf('File "main.py"')
  send('error', { text: (a >= 0 ? msg.slice(a) : msg).trim().slice(-4500) })
}
;(async () => {
  if (!self.crossOriginIsolated) throw Error('请使用新版启动游戏.cmd 启动，静态服务需启用 COOP 和 COEP。')
  const runtime = await loadPyodide({
    indexURL: new URL('./python/', location.href).href,
    stdout: output,
    stderr: output,
  })
  await runtime.loadPackage(['numpy', 'opencv-python'], { messageCallback: () => {} })
  const response = await fetch('./carlab.py')
  if (!response.ok) throw Error('无法读取 carlab.py')
  runtime.FS.writeFile('/home/pyodide/carlab.py', await response.text())
  const signs = await fetch('./signnet.py')
  if (signs.ok) runtime.FS.writeFile('/home/pyodide/signnet.py', await signs.text())
  runtime.registerJsModule('_labport', bridge)
  runtime.runPython('import carlab, numpy, cv2')
  self.onmessage = ({ data }) => {
    config = data
    header = new Int32Array(data.buffer, 0, 2)
    bytes = new Uint8Array(data.buffer)
    try {
      if (data.weights) runtime.FS.writeFile('/home/pyodide/signs.json', data.weights)
      const globals = runtime.runPython('dict(__name__="__main__",__file__="main.py")')
      runtime.runPython(data.code, { filename: 'main.py', globals })
      send('end', {})
    } catch (e) {
      fault(e)
    }
  }
  logs = []
  postMessage({ kind: 'ready' })
})().catch(fault)
