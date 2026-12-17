import { strToU8, zipSync } from 'fflate'
import { pose } from './circuit'
import { type ChallengeSim, signAt } from './challenge'
import type { createView } from './view'
import { kinds } from './playfield'
import { read, save } from './vault'
import { modal, $ } from './hud'
type View = ReturnType<typeof createView>
type Sample = { file: string; label: string; box: number[] | null; distance: number; offset: number }
const frames = new Map<Sample, Uint8Array>()
export const practice = { speed: 30 as 30 | 50, side: -1 as 1 | -1, offset: 0 }
export function rotateFaces() {
  practice.speed = practice.speed === 30 ? 50 : 30
  practice.side = practice.side === -1 ? 1 : -1
}
export function validWeights(value: string) {
  if (!value || value.length > 80000) return false
  try {
    const m = JSON.parse(value)
    return (
      m.format === 'CL-SIGN-1' &&
      Number.isFinite(m.cutoff) &&
      m.cutoff > 0 &&
      m.cutoff <= 255 &&
      Array.isArray(m.weights) &&
      m.weights.length === 4 &&
      m.weights.every(
        (g: unknown) =>
          Array.isArray(g) &&
          g.length > 0 &&
          g.length <= 12 &&
          g.every(
            (v) =>
              Array.isArray(v) &&
              v.length === 144 &&
              v.every((n) => Number.isInteger(n) && n >= 0 && n <= 255),
          ),
      )
    )
  } catch {
    return false
  }
}
export const weights = () => {
  const value = read('signModel', '')
  return validWeights(value) ? value : ''
}
function download(name: string, bytes: Uint8Array | string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([typeof bytes === 'string' ? bytes : bytes.slice()]))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
function archive() {
  if (!frames.size) throw Error('请先采集画面')
  const files: Record<string, Uint8Array> = {
    'labels.json': strToU8(JSON.stringify([...frames.keys()], null, 2)),
  }
  frames.forEach((data, row) => (files[row.file] = data))
  return zipSync(files, { level: 0 })
}
function infer(data: unknown) {
  return new Promise<{ model?: string; result?: string }>((resolve, reject) => {
    const worker = new Worker('./train.js')
    const done = () => {
      worker.terminate()
      clearTimeout(timer)
    }
    const timer = setTimeout(() => {
      done()
      reject(Error('模型加载超时，请重试'))
    }, 90000)
    worker.onmessage = (e) => {
      done()
      if (e.data.error) reject(Error(e.data.error))
      else resolve(e.data)
    }
    worker.onerror = (e) => {
      done()
      reject(Error(e.message))
    }
    worker.postMessage(data)
  })
}
export function lens(view: View, sim: ChallengeSim, apply: () => void) {
  modal(
    '读牌实验室　/　VISION',
    `<div id="lens" class="jl">
    <div class="jlcols"><div><canvas id="sample" width="224" height="126"></canvas><p id="boxtext"></p><b id="prediction"></b></div>
    <div><h3>前视相机　·　224 × 126</h3>
    <div class="jlrow"><label>标志 <select id="face"><option>30</option><option>50</option><option>left</option><option>right</option><option>无牌</option></select></label>
    <label>前后移动 <select id="offset"><option>-5</option><option>0</option><option>5</option></select> m</label></div>
    <label>距标志 <input id="look" type="range" min="18" max="44" value="25"> <span id="metres"></span></label>
    <div class="jlrow"><button id="take">采一张</button><button id="sweep">批量采集 60 张</button><button id="apply">应用到单圈</button></div>
    <p>批量采集覆盖四类标志、无牌背景和不同车位。选定一张图可单独测试识别。</p></div></div>
    <div class="jlrow"><b id="framecount"></b><button id="dataset">导出数据 ZIP</button><button id="emptySet">清空样本</button><button id="train" class="primary">本地训练</button><button id="infer">识别当前帧</button><button id="saveWeights">导出权重</button><button id="readModel">导入权重</button><button id="clearWeights">卸载</button></div>
    <input type="file" accept=".json" id="weightFile" hidden>
    <p id="labNote" role="status"></p>
    <div class="jlrow"><a href="./recognize.py" download>下载识别示例</a><a href="./signnet.py" download>下载训练与推理源码</a><span>训练完成即装载到下一次运行。Python 可用 from signnet import SignNet</span></div>
  </div>`,
  )
  const root = $('lens'),
    info = $('labNote'),
    canvas = $<HTMLCanvasElement>('sample'),
    ctx = canvas.getContext('2d')!
  const face = $<HTMLSelectElement>('face'),
    offset = $<HTMLSelectElement>('offset'),
    look = $<HTMLInputElement>('look')
  face.value = String(practice.speed)
  offset.value = String(practice.offset)
  const buttons = root.querySelectorAll('button,input,select')
  const update = (msg: string) => {
    if (!root.isConnected) return
    $('framecount').textContent = frames.size + ' 张'
    info.textContent = (weights() ? '● 权重已装载' : '○ 未装载模型') + '　' + msg
  }
  const render = (i = face.selectedIndex, distance = +look.value, move = +offset.value, lateral = 0) => {
    const dir = i === 2 || i === 3 || (i === 4 && lateral < 0)
    const f = {
      speed: i === 1 ? (50 as const) : (30 as const),
      side: i === 3 ? (1 as const) : (-1 as const),
      offset: move,
    }
    view.model(0, pose(signAt(dir, f) - distance, lateral))
    view.signs(f, i === 4)
    const rgba = view.photograph()
    const box = i === 4 ? null : view.signBox(dir)
    view.signs(sim.faces)
    view.model(sim.id, sim.p, sim.lead)
    ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), 224, 126), 0, 0)
    $('metres').textContent = distance + ' m'
    $('prediction').textContent = ''
    $('boxtext').textContent = box ? '可见框　[x, y, w, h]　' + box.join(' / ') : '无牌背景'
    return {
      label: box ? kinds[i] : 'none',
      distance,
      offset: move,
      box,
      file: 'front-' + String(frames.size).padStart(4, '0') + '.png',
    }
  }
  const png = () => Uint8Array.from(atob(canvas.toDataURL().split(',')[1]), (c) => c.charCodeAt(0))
  const task = (id: string, fn: () => void | Promise<void>) =>
    ($(id).onclick = async () => {
      buttons.forEach((b) => b.setAttribute('disabled', ''))
      try {
        await fn()
      } catch (e) {
        update(String(e))
      } finally {
        buttons.forEach((b) => b.removeAttribute('disabled'))
      }
    })
  const take = (row: Sample) => {
    if (frames.size >= 600) throw Error('已达 600 张上限，请导出后重新进入游戏')
    frames.set(row, png())
    update('样本仅保留到刷新或切换玩家，请及时导出')
  }
  for (const input of [face, offset, look]) input.oninput = () => render()
  task('take', () => take(render()))
  task('sweep', async () => {
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 12; j++) {
        if (!root.isConnected) return
        take(render(i, 18 + 2 * j, ((j % 3) - 1) * 5, [-0.78, 0.1, 0.93, -0.32][j % 4]))
        if (j % 3 === 2) await new Promise(requestAnimationFrame)
      }
    render()
  })
  task('emptySet', () => {
    if (confirm('清空尚在内存中的采样图像？已导出的文件不受影响。')) {
      frames.clear()
      update('样本已清空')
    }
  })
  task('dataset', () => download('front.zip', archive()))
  task('train', async () => {
    update('正在用离线 NumPy 和 OpenCV 训练…')
    const { model } = await infer(archive())
    if (!root.isConnected) return
    if (!model || !validWeights(model)) throw Error('无有效权重')
    save('signModel', model)
    update('训练完成，可以换一张图复测')
  })
  task('infer', async () => {
    if (!weights()) throw Error('请先训练或导入权重')
    update('正在识别…')
    const { result } = await infer({ frame: png(), weights: weights() })
    if (!root.isConnected) return
    const prediction = JSON.parse(result!)
    $('prediction').textContent = prediction
      ? '识别为 ' + prediction[0] + '　像素误差 ' + prediction[2].toFixed(1)
      : '未检出'
    update('推理只读取图像像素')
  })
  task('saveWeights', () => {
    if (!weights()) throw Error('请先训练')
    download('signs.json', weights())
  })
  task('clearWeights', () => {
    save('signModel', '')
    update('已卸载')
  })
  const input = $<HTMLInputElement>('weightFile')
  input.onchange = async () => {
    const file = input.files?.[0]
    if (!file) return
    const next = file.size <= 80000 ? await file.text() : ''
    if (!validWeights(next)) return update('权重格式不匹配，需要 CL-SIGN-1 的四组数值向量')
    save('signModel', next)
    update('已导入')
  }
  $('readModel').onclick = () => input.click()
  task('apply', () => {
    if (face.selectedIndex === 4) return update('无牌仅用于采集背景')
    if (face.selectedIndex < 2) practice.speed = face.selectedIndex ? 50 : 30
    else practice.side = face.selectedIndex === 2 ? -1 : 1
    practice.offset = +offset.value
    apply()
  })
  render()
  update('使用真实前视帧，不带调试标记')
}
