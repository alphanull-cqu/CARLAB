import './studio.css'
import { EditorView, basicSetup } from 'codemirror'
import { EditorState, Compartment, StateEffect, StateField, RangeSet } from '@codemirror/state'
import { keymap, placeholder, lineNumbers, gutterLineClass, GutterMarker } from '@codemirror/view'
import { indentUnit } from '@codemirror/language'
import { indentWithTab } from '@codemirror/commands'
import { python } from '@codemirror/lang-python'
import { oneDark } from '@codemirror/theme-one-dark'
import type { CompletionContext, Completion } from '@codemirror/autocomplete'
import { tasks, rad } from './track'
import { api, library, devices, instructions, access, criteria, reflection, variants } from './programs'
import { $, show, str, button as b, num, ctx, note } from './hud'
import { save, fmt, download, Tick } from './report'
import type { Inputs, Picture } from './python'
export const pref = (i: number) => 'lab2.draft.' + i
const el = (id: string) => $<HTMLInputElement>(id)
const select = (id: string) => $<HTMLSelectElement>(id)
const lock = new Compartment()
const toggle = StateEffect.define<number>()
const marker = new (class extends GutterMarker {
  elementClass = 'break-here'
})()
const breaks = StateField.define<number>({
  create: () => 0,
  update(n, tr) {
    if (tr.docChanged) return 0
    for (const e of tr.effects) if (e.is(toggle)) n = e.value === n ? 0 : e.value
    return n
  },
  provide: (f) => gutterLineClass.from(f, (n) => (n ? RangeSet.of(marker.range(n - 1)) : RangeSet.empty)),
})
export const tracing = () => el('traceEnabled').checked
export const breakpoint = () => {
  const pos = editor.state.field(breaks)
  return pos ? editor.state.doc.lineAt(pos - 1).number : 0
}
const numbers = lineNumbers({
  domEventHandlers: {
    mousedown(view, line, e) {
      e.preventDefault()
      if (!tracing() && el('traceEnabled').disabled) {
        note('停止后启用执行跟踪，即可设置断点')
        return true
      }
      el('traceEnabled').checked = true
      view.dispatch({ effects: toggle.of(line.from + 1) })
      const n = breakpoint()
      note(n ? '第 ' + n + ' 行已设断点 · 命中后在本周期末暂停' : '已取消断点')
      return true
    },
  },
})
let stage = -1,
  ended = false
export type Capture = { input: Inputs; photos: Record<string, Uint8Array>; images: Picture[]; tick?: Tick }
function completion(c: CompletionContext) {
  const m = c.matchBefore(/[\w.]+/)
  if (!m && !c.explicit) return null
  const attr = m?.text.includes('.')
  const options: Completion[] = []
  for (const [, sig, info, , device] of api) {
    if (device && !devices[stage]?.includes(device)) continue
    if (attr !== undefined && attr !== sig.startsWith('car.')) continue
    for (const part of sig.split(' · ')) {
      const label = part.split(/[ (]/)[0].replace('car.', '')
      options.push({
        label,
        type: part.includes('(') ? 'function' : 'property',
        detail: part.slice(part.indexOf(label) + label.length),
        info,
      })
    }
  }
  return { from: attr ? c.pos - m!.text.split('.').at(-1)!.length : (m?.from ?? c.pos), options }
}
const stateFor = (doc: string) =>
  EditorState.create({
    doc,
    extensions: [
      basicSetup,
      breaks,
      numbers,
      python(),
      oneDark,
      indentUnit.of('    '),
      keymap.of([indentWithTab]),
      EditorView.lineWrapping,
      EditorState.languageData.of(() => [{ autocomplete: completion }]),
      lock.of(EditorState.readOnly.of(false)),
      placeholder('在此编写完整的 Python 程序，或点击上方「插入骨架」'),
      EditorView.updateListener.of((u) => {
        if (u.docChanged && stage >= 0) {
          save(pref(stage), u.state.doc.toString())
          el('saved').textContent = '已保存'
        }
      }),
    ],
  })
export let editor: EditorView
export const getText = () => editor.state.doc.toString()
export function setText(s: string) {
  editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: s } })
}
export function jump(n: number) {
  if (!Number.isInteger(n) || n < 1 || n > editor.state.doc.lines) return
  const l = editor.state.doc.line(n)
  editor.dispatch({ selection: { anchor: l.from, head: l.to }, scrollIntoView: true })
}
export const variant = () => select('variant')
const tabNames = ['监视', '原始数据', '曲线', '帧记录']
let tab = 0,
  cursor = -1,
  latest: Capture,
  pinned: Capture | undefined,
  source = 'front',
  output = '',
  chart = '',
  history: Tick[] = [],
  bytes = 0
const cache = new Map<number, Capture>()
function mem(x: Capture) {
  return [...Object.values(x.photos), ...x.images.map((q) => q.data)].reduce((a, b) => a + b.byteLength, 0)
}
export function log(msg: string, error = false) {
  const c = $('console')
  c.textContent = (c.textContent + '\n' + msg).trimStart().slice(-12000)
  c.classList.toggle('err', error)
  c.scrollTop = c.scrollHeight
}
export function mount() {
  $('bench').innerHTML = `<header class="bar labhead">
 <b class="logo"><i class="bars"></i>CARLAB</b><strong id="assignment"></strong>
 <select id="variant" aria-label="任务工况"></select>
 <div id="challengeClock" hidden role="timer" aria-label="键盘驾驶剩余时间" title="进入任务后计时 20 分钟。编辑、暂停、重跑和复位均计时。"><span>剩余</span><b id="countdown">20:00</b></div>
 <button id="jlSwap" data-act="jlSwap" hidden>换牌重试</button><button data-act="jlHome" id="playButton" hidden>赛道与总榜</button><button data-act="jlLens" id="labButton" hidden>读牌实验室</button><span class="space"></span><span id="pyState" class="dot">加载 Python</span>
 ${b('versions', '版本') + b('manual', '接口手册') + b('records', '实训报告') + b('map', '任务') + b('exit', '退出')}
 </header>
 <div id="livebar" class="bar"><span id="focusFlag"></span><span class="space"></span>${b('camera', '视角') + b('expand', '放大')}</div>
 <div id="roadbar" class="bar"><span id="roadState"></span><span class="space"></span><b id="speedValue"></b></div>
 <section class="instrument interactive">
 <div class="bar tabbar">${tabNames.map((n, i) => b('tab:' + i, n)).join('')}<span class="space"></span>${b('freeze', '冻结') + b('snapshot', '导出帧')}</div>
 <div id="monitor"><div id="panes"><article id="imagePane">
 <figure><figcaption><select id="source" aria-label="原始相机"></select><span id="pictureStamp"></span></figcaption><canvas id="raw"></canvas><span id="noRaw">等待相机帧</span></figure>
 <figure><figcaption><select id="output" aria-label="学生图像"></select><span id="shape"></span></figcaption><canvas id="processed"></canvas><span id="noOutput">show_image(name, image)</span></figure>
 </article><article id="keyPane"></article></div>
 <div id="signals" class="strip"></div></div>
 <div id="readout" class="scroll"></div>
 <div id="curve"><div class="bar"><select id="series"></select><span id="value"></span></div><canvas width="800" height="230" id="chart"></canvas></div>
 <pre id="trace" class="scroll"></pre>
 <div class="bar timeline"><span id="stamp"></span>${b('prev', '‹')}<input id="seek" type="range" min="0" max="0" value="0" aria-label="回查采样帧">${b('next', '›')}<input id="goto" placeholder="#帧 / 秒s" aria-label="输入帧号或时间加s，回车查询" title="输入 35 或 1.75s，回车定位"></div>
 </section>
 <section class="workspace interactive">
 <div class="bar briefhead"><b id="mode"></b><strong id="mission"></strong><span class="space"></span>${'<button data-act="cup" hidden id="cupJoin">加入比赛</button>' + b('focusEditor', '专注编辑') + b('brief', '收起任务')}</div>
 <div id="brief"></div>
 <div class="bar filebar"><strong><em>Py</em> main.py</strong><small id="saved">自动保存</small><span class="space"></span><label title="记录执行行与局部变量。点击行号可切换断点，命中后在控制周期末暂停。"><input type="checkbox" id="traceEnabled" checked> 执行跟踪</label>${b('starter', '插入骨架') + b('importPy', '打开') + b('exportPy', '另存 .py')}</div>
 <div id="editor"></div>
 <div class="bar runbar">${b('run', '▶　运行', 'primary') + b('pause', '暂停') + b('step', '单步') + b('stop', '■ 停止') + b('reset', '复位')}<span class="space"></span><small id="runStatus"></small></div>
 <div class="bar consolehead"><b>终端</b><small id="lineInfo"></small><span class="space"></span>${b('jump', '定位代码') + b('clear', '清空')}</div>
 <pre id="console"></pre></section>
 <section class="manual interactive" id="handbook" hidden><div class="bar"><strong>接口手册</strong><input id="searchApi" class="space" placeholder="查找接口、参数或单位">${b('manual', '返回实景')}</div><div class="scroll" id="entries"></div></section>`
  $('editor').title = ''
  editor = new EditorView({ parent: $('editor'), state: stateFor('') })
  el('searchApi').oninput = manual
  el('seek').oninput = () => locate(+el('seek').value)
  el('goto').onkeydown = (e) => {
    if (e.key === 'Enter') {
      const s = el('goto').value.trim().replace(/^#/, '')
      const n = s.endsWith('s') ? Math.round(parseFloat(s) * 20) : Number(s)
      if (!Number.isInteger(n) || !history[n]) return note('请填写已有帧号，或在秒数后加 s')
      locate(n)
    }
  }
  select('source').onchange = () => {
    source = select('source').value
    render()
  }
  select('output').onchange = () => {
    output = select('output').value
    render()
  }
  select('series').onchange = () => {
    chart = select('series').value
    render()
  }
}
export function manual() {
  const query = el('searchApi').value.trim().toLowerCase()
  $('entries').innerHTML =
    `<p>可用输入　${access(stage)}。灰色条目在本任务中未授权，调用受限设备会触发 PermissionError。片段仅演示单项接口，需自行导入并定义变量。</p>` +
    api
      .filter((a) => a.join(' ').toLowerCase().includes(query))
      .map(
        ([cat, sig, help, example, d]) =>
          `<div class="${d && !devices[stage].includes(d) ? 'locked' : ''}"><small>${cat}${d && !devices[stage].includes(d) ? ' · 未开放' : ''}</small><b>${str(sig)}</b><p>${str(help)}</p><code>${str(example)}</code></div>`,
      )
      .join('') +
    '<p>' +
    library +
    '</p><p>点击行号设置或取消断点。执行跟踪在「帧记录」列出本周期经过的行号和周期末局部变量。命中后在该周期结束时暂停，再次点击行号取消。仿真场景聚焦时可按 F10 单步。</p><p>Ctrl + Space 补全　Ctrl + F 搜索　Ctrl + Enter 运行　Esc 暂停。运行时锁定本版源码，停止后可编辑。切换任务自动恢复本机草稿。</p><h3>复盘问题</h3><p>' +
    reflection[stage] +
    '</p>'
}
export function setup(i: number, trial: boolean, version: number, doc: string) {
  stage = i
  show('cupJoin', i === 9)
  show('jlSwap', i === 10 && trial)
  show('playButton', i === 10)
  show('labButton', i === 10 && trial)
  document.body.classList.toggle('jlmode', i === 10)
  source = 'front'
  output = chart = ''
  $('assignment').textContent = num(stage) + '　' + tasks[i]
  variant().innerHTML = variants[i].map((x, j) => `<option value="${j}">${x}</option>`).join('')
  variant().value = String(version)
  if (i === 10) variant().options[0].textContent = trial ? '单圈练习' : '正式三圈'
  variant().disabled = !trial
  $('mode').textContent = trial ? '自由练习' : '正式计时'
  $('mission').textContent = tasks[i]
  $('brief').innerHTML =
    `<div>${instructions[i]}</div><div><b>输入</b>${access(i)}</div><div><b>通过</b>${criteria[i]}</div>`
  show('brief', true)
  $('brief').previousElementSibling!.querySelector('[data-act=brief]')!.textContent = '收起任务'
  $('console').textContent = ''
  log('main.py  ·  Ctrl + Enter 运行  /  Ctrl + Space 补全  /  点击行号设置断点')
  el('searchApi').value = ''
  manual()
  show('handbook', false)
  select('source').innerHTML =
    '<option value="front">前视原图</option>' +
    (devices[i].includes('rear') ? '<option value="rear">后视原图</option>' : '')
  show('imagePane', devices[i].includes('front'))
  show('keyPane', !devices[i].includes('front'))
  editor.setState(stateFor(doc))
  editor.requestMeasure()
  editor.dom.querySelector('.cm-lineNumbers')?.setAttribute('title', '点击行号设置或取消周期断点')
  $('saved').textContent = doc ? '已恢复' : '自动保存'
  tab = 0
}
export function clearTrace(ticks: Tick[]) {
  history = ticks
  cache.clear()
  bytes = 0
  cursor = -1
  pinned = undefined
  line = 0
  output = ''
  chart = ''
  el('goto').value = ''
  $('freeze').textContent = '冻结'
  $('lineInfo').textContent = ''
}
export function previewName() {
  return source
}
export function record(c: Capture) {
  latest = c
  if (c.tick) {
    cache.set(c.input.frame, c)
    bytes += mem(c)
    while (bytes > 80 * 1024 * 1024 || cache.size > 900) {
      const k = cache.keys().next().value!
      bytes -= mem(cache.get(k)!)
      cache.delete(k)
    }
  }
  if (cursor < 0) render()
}
function locate(n: number) {
  if (!history.length) return
  cursor = Math.max(0, Math.min(n, history.length - 1))
  const t = history[cursor]
  pinned = cache.get(cursor) ?? { input: t.input, tick: t, images: [], photos: {} }
  $('freeze').textContent = '回到实时'
  render()
}
export function focusEditor(on: boolean) {
  document.body.classList.toggle('coding', on)
  $('focusEditor').textContent = on ? '恢复分栏' : '专注编辑'
  editor.requestMeasure()
  if (on) {
    show('handbook', false)
    editor.focus()
  }
}
function readings(x: Inputs) {
  const title = (txt: string) => '<b class="groupTitle">' + str(txt) + '</b>'
  const value = (name: string, val: string, unit = '') =>
    '<div><small>' + str(name) + '</small><strong>' + str(val) + '</strong><i>' + str(unit) + '</i></div>'
  let html =
    value('speed', fmt(x.speed, 3), 'm/s') +
    value('steering', fmt(x.steering, 4), 'rad') +
    value('time', fmt(x.time), 's')
  if (x.keys)
    html +=
      title('键盘 · ' + (x.focused ? '场景聚焦' : '未聚焦')) + value('keys', x.keys.join(' / ') || '—')
  if (x.cameras.length) html += title('图像采样 · ' + x.cameras.join(' / ') + ' · uint8 BGR · #' + x.frame)
  if (x.ultra) {
    html += title('超声波 · 无回波为 None')
    for (const [k, v] of Object.entries(x.ultra))
      html += value(k, v === null ? 'None' : fmt(v, 3), v === null ? '' : 'm')
  }
  if (x.radar) {
    html += title('前向雷达 · ' + x.radar.length + ' 个回波')
    x.radar.forEach((r, i) => {
      html +=
        value(i + '  distance', fmt(r.distance), 'm') +
        value('bearing', fmt(r.bearing, 3), 'rad') +
        value('rate', fmt(r.rate, 2), 'm/s')
    })
  }
  if (x.odom) {
    html += title('里程计 · 起步坐标系')
    for (const [k, v] of Object.entries(x.odom)) html += value(k, fmt(v, 3), k === 'yaw' ? 'rad' : 'm')
  }
  if (x.dynamics) {
    html += title('车身动力学')
    const units: Record<string, string> = {
      yaw_rate: 'rad/s',
      slip: 'rad',
      acc: 'm/s²',
      lateral: 'm/s²',
      height: 'm',
      pitch: 'rad',
    }
    for (const [k, v] of Object.entries(x.dynamics))
      if (!['speed', 'steering'].includes(k))
        html += value(k, typeof v === 'boolean' ? (v ? 'True' : 'False') : fmt(v, 3), units[k])
  }
  if ($('readout').innerHTML !== html) $('readout').innerHTML = html
}
let line = 0
export function mark(n: number, err = false) {
  line = n
  $('lineInfo').textContent = n ? (err ? '出错行 ' : '指令行 ') + n : ''
  if (err) jump(n)
}
export function controls(mode: string) {
  ended = mode === 'stopped' || mode === 'done'
  if (ended && history.length && cursor < 0) $('stamp').textContent = '末帧 ' + $('stamp').textContent
  const running = mode === 'running',
    paused = mode === 'paused',
    starting = mode === 'starting',
    busy = running || paused || starting
  editor.dispatch({ effects: lock.reconfigure(EditorState.readOnly.of(busy)) })
  for (const k of ['starter', 'importPy', 'run']) el(k).disabled = busy
  el('pause').disabled = (!running && !paused) || (stage === 10 && el('mode').textContent === '正式计时')
  el('pause').textContent = paused ? '继续' : '暂停'
  el('step').disabled = running || starting || (stage === 10 && el('mode').textContent === '正式计时')
  el('stop').disabled = !busy
  variant().disabled = busy || el('mode').textContent === '正式计时'
  el('traceEnabled').disabled = busy || (stage === 10 && el('mode').textContent === '正式计时')
  el('traceEnabled').closest('label')!.hidden = stage === 10 && el('mode').textContent === '正式计时'
  $('runStatus').textContent =
    (
      {
        starting: '加载程序',
        running: '运行中',
        paused: '已暂停',
        ready: '待运行',
        done: '已结束',
        stopped: '已停止',
      } as Record<string, string>
    )[mode] || ''
}
export function studioAction(k: string, n: number) {
  if (k === 'focusEditor') focusEditor(!document.body.classList.contains('coding'))
  if (k === 'manual') {
    focusEditor(false)
    show('handbook', $('handbook').hidden)
    if (!$('handbook').hidden) el('searchApi').focus()
  }
  if (k === 'brief') {
    show('brief', $('brief').hidden)
    $('brief').previousElementSibling!.querySelector('[data-act=brief]')!.textContent = $('brief').hidden
      ? '展开任务'
      : '收起任务'
  }
  if (k === 'tab') {
    tab = n
    render()
  }
  if (k === 'freeze') {
    if (cursor >= 0) {
      cursor = -1
      pinned = undefined
      $('freeze').textContent = '冻结'
      render()
    } else if (history.length) locate(history.length - 1)
    else {
      pinned = latest
      cursor = 0
      $('freeze').textContent = '回到实时'
      render()
    }
  }
  if (k === 'prev' || k === 'next')
    locate((cursor < 0 ? history.length - 1 : cursor) + (k === 'next' ? 1 : -1))
  if (k === 'jump') {
    if (line) jump(line)
    else note('这帧没有指令行')
  }
  if (k === 'clear') $('console').textContent = ''
  if (k === 'snapshot') {
    const c = pinned || latest
    download('frame-' + c.input.frame + '.json', {
      input: c.input,
      result: c.tick,
      images: [
        ...Object.entries(c.photos).map(([name, data]) => ({
          name,
          w: 224,
          h: 126,
          data: [...data],
          format: 'RGBA',
        })),
        ...c.images.map((x) => ({
          ...x,
          data: [...x.data],
          format: x.data.length === x.w * x.h ? 'GRAY' : x.data.length === x.w * x.h * 4 ? 'BGRA' : 'BGR',
        })),
      ],
    })
  }
}

const converted = new WeakMap<CanvasRenderingContext2D, ImageData>()
export function paint(c: CanvasRenderingContext2D, data: Uint8Array, w = 224, h = 126, raw = true) {
  if (c.canvas.width !== w || c.canvas.height !== h) {
    c.canvas.width = w
    c.canvas.height = h
  }
  if (raw && data.buffer instanceof ArrayBuffer && data.byteLength === w * h * 4) {
    c.putImageData(
      new ImageData(new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength), w, h),
      0,
      0,
    )
    return
  }
  let img = converted.get(c)
  if (!img || img.width !== w || img.height !== h) {
    img = c.createImageData(w, h)
    converted.set(c, img)
  }
  if (raw) img.data.set(data)
  else {
    const channels = data.length / (w * h)
    for (let i = 0, k = 0; i < data.length; i += channels, k += 4) {
      img.data[k] = channels === 1 ? data[i] : data[i + 2]
      img.data[k + 1] = channels === 1 ? data[i] : data[i + 1]
      img.data[k + 2] = data[i]
      img.data[k + 3] = channels === 4 ? data[i + 3] : 255
    }
  }
  c.putImageData(img, 0, 0)
}
const dump = (data: any) => JSON.stringify(data, (_k, v) => (typeof v === 'number' ? +v.toFixed(6) : v), 2)
function options(id: string, names: string[], current: string, empty: string) {
  const s = select(id),
    a = names.includes(current) ? current : names[0] || ''
  if (s.dataset.list !== JSON.stringify(names)) {
    s.replaceChildren(...(names.length ? names : ['']).map((x) => new Option(x || empty, x)))
    s.dataset.list = JSON.stringify(names)
  }
  if (s.value !== a) s.value = a
  return a
}
function drawPlot(frame: number) {
  const samples = history.slice(Math.max(0, frame - 199), frame + 1)
  const all = Array.from(new Set(samples.flatMap((t) => Object.keys(t.plots))))
  chart = options('series', all, chart, '等待 plot(name, value)')
  const y = samples.map((t) => t.plots[chart])
  const valid = y.filter(Number.isFinite)
  const c = ctx('chart')
  c.clearRect(0, 0, 800, 230)
  $('value').textContent = Number.isFinite(y.at(-1)) ? fmt(y.at(-1)!, 4) : '—'
  if (!valid.length) return
  const low = Math.min(...valid),
    high = Math.max(...valid)
  c.font = '17px Consolas'
  c.fillStyle = '#adbfca'
  c.strokeStyle = '#2c404f'
  for (let i = 0; i < 5; i++) {
    const y0 = 18 + i * 45
    c.fillText(fmt(high + ((low - high) * i) / 4, 3), 2, y0 + 6)
    c.fillRect(84, y0, 700, 0.35)
  }
  c.fillText('#' + samples[0].input.frame, 84, 224)
  c.fillText('#' + frame, 721, 224)
  c.strokeStyle = '#52f5cc'
  c.lineWidth = 3
  c.beginPath()
  let gap = true
  y.forEach((v, i) => {
    if (!Number.isFinite(v)) {
      gap = true
      return
    }
    const x = 84 + (i / Math.max(1, y.length - 1)) * 700,
      j = high === low ? 108 : 18 + ((high - v) / (high - low)) * 180
    if (gap) {
      c.moveTo(x, j)
      c.lineTo(x + 1, j)
    } else c.lineTo(x, j)
    gap = false
  })
  c.stroke()
}
function render() {
  const sample = pinned || latest
  if (!sample) return
  const { input: x, tick: t, photos, images } = sample
  const old = pinned && !cache.has(x.frame) && !!t
  const a = t?.cmd
  const n = x.frame
  const y = t?.vehicle
  const steer = a ? fmt(a.steer * rad, 3) : '—'
  const keys = x.keys ?? []
  el('seek').max = String(Math.max(0, history.length - 1))
  el('seek').value = String(n)
  $('stamp').textContent = (pinned ? '冻结 ' : ended ? '末帧 ' : '') + '#' + n + ' · ' + fmt(x.time) + ' s'
  $('stamp').classList.toggle('orange', !!pinned)
  if (t) mark(t.lines[0] || 0)
  const ids = ['monitor', 'readout', 'curve', 'trace']
  ids.forEach((id, i) => {
    show(id, i === tab)
    $('tab:' + i).classList.toggle('active', i === tab)
  })
  if (tab === 1) {
    readings(x)
    return
  }
  if (tab === 2) {
    drawPlot(n)
    return
  }
  if (tab === 3) {
    $('trace').textContent = t
      ? `#${n}   t = ${fmt(x.time)} s   →   ${fmt(t.t)} s
本轮读取    ${t.reads.join(' · ') || '无'}
执行行      ${t.executed.join(' → ') || '未启用跟踪'}
调用栈      ${t.lines.map((v) => 'main.py / ' + v).join(' ← ') || '无指令'}
输入        ${fmt(x.speed)} m/s   ${fmt(x.steering, 3)} rad
下发        ${t.sent ? fmt(a!.v) + ' m/s   ' + steer + ' rad   ' + (a!.brake ? '制动' : a!.hand ? '手刹' : '驱动') : '无指令 · 零速零舵'}
响应        ${fmt(y!.speed)} m/s   ${fmt(y!.steer, 3)} rad
局部变量    ${dump(t.variables)}
数值        ${dump(t.plots)}
日志        ${t.log.join('\n') || '无'}

${dump(x)}`
      : '等待第一帧控制记录'
    return
  }
  if (devices[stage].includes('front')) {
    const raw = photos[source]
    show('raw', !!raw)
    show('noRaw', !raw)
    $('noRaw').textContent = old ? '该帧图像已释放' : '该帧未打开此相机'
    if (raw) paint(ctx('raw'), raw)
    $('pictureStamp').textContent = raw ? (t && !x.cameras.includes(source) ? '仅预览' : '224 × 126') : ''
    output = options(
      'output',
      images.map((x) => x.name),
      output,
      '程序输出',
    )
    const image = images.find((x) => x.name === output)
    show('processed', !!image)
    show('noOutput', !image)
    $('noOutput').textContent = old ? '该帧图像已释放' : 'show_image(name, image)'
    if (image) paint(ctx('processed'), image.data, image.w, image.h, false)
    $('shape').textContent = image ? image.w + ' × ' + image.h : ''
  } else {
    const rows =
      stage === 0
        ? [
            [
              '按键采样',
              keys.length ? keys.join(' + ') : '未按下',
              x.focused ? '场景已聚焦' : '点击场景采集按键',
            ],
            [
              '程序读取',
              t?.reads
                .filter((r) => r.startsWith('key:'))
                .map((r) => r.slice(4))
                .join(' · ') || '—',
              'key_pressed',
            ],
            [
              '执行状态',
              a?.brake ? '制动' : a?.hand ? '手刹' : t?.sent ? '驱动' : '无指令',
              t?.lines.length ? 'main.py  /  ' + t.lines[0] : '等待程序写入',
            ],
          ]
        : [
            ['雷达目标', String(x.radar?.length ?? 0), '回波数'],
            ['方位 rad', x.radar?.map((d) => fmt(d.bearing, 3)).join(' · ') || '—', '右正左负'],
            ['净距 m', x.radar?.map((d) => fmt(d.distance)).join(' · ') || '—', '可在原始数据查阅速度'],
          ]
    $('keyPane').innerHTML = rows
      .map(
        ([label, value, hint]) =>
          `<div><small>${label}</small><b>${str(value)}</b><small>${str(hint)}</small></div>`,
      )
      .join('')
  }
  const values = [
    ['目标 m/s', t?.sent ? fmt(a!.v) : '—'],
    ['实际 m/s', fmt(y?.speed ?? x.speed)],
    ['目标 rad', t?.sent ? steer : '—'],
    ['实际 rad', fmt(y?.steer ?? x.steering, 3)],
  ]
  $('signals').innerHTML = values.map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('')
}
