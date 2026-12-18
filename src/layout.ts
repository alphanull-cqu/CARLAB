import { type Layout, cones } from './track'
import { range } from './sim'
import { $, button as btn, ctx, drawLayout, modal, str } from './hud'
import { download, pickFile, importError } from './report'
let draft: Layout,
  brush = '1',
  history: Layout[] = []
function builder() {
  modal(
    '滨江操控场　/　挑战编辑器',
    '<div class="stack"><div class="row wrap"><input id="trackName" maxlength="30" type="text" value="' +
      str(draft.name) +
      '">' +
      ['起点', '检查点', '终点', '锥桶', '横围挡', '竖围挡']
        .map((label, i) => btn('brush:' + i, label, brush === String(i) ? 'live' : ''))
        .join('') +
      btn('undo', '撤销') +
      '</div><canvas id="layout" class="maparea" width="860" height="396"></canvas><small>点击布置。S 是起点，F 是终点。黄色为跳台，青色为着地区。检查点依次插在终点之前。</small><div class="row wrap">' +
      btn('blank', '清空障碍与检查点') +
      btn('importLayout', '导入') +
      btn('exportLayout', '导出') +
      btn('saveLayout', '保存') +
      btn('race', '保存并开始', 'primary') +
      '</div><p id="why"></p></div>',
  )
  const c = ctx('layout')
  drawLayout(c, draft)
  $<HTMLInputElement>('trackName').oninput = (e) => (draft.name = (e.target as HTMLInputElement).value)
  c.canvas.onclick = (e) => {
    const r = c.canvas.getBoundingClientRect(),
      x = Math.round(((e.clientX - r.left) / r.width) * 143.33 - 68),
      z = Math.round(((e.clientY - r.top) / r.height) * 66 + 91)
    if (x < -63 || x > 71 || z < 96 || z > 152) return
    history.push(structuredClone(draft))
    if (brush === '0') draft.points[0] = { x, z }
    else if (brush === '2') draft.points[draft.points.length - 1] = { x, z }
    else if (+brush >= 3)
      draft.items.push({
        x,
        z,
        kind: brush === '3' ? 'cone' : 'barrier',
        yaw: brush === '5' ? Math.PI / 2 : 0,
        w: brush === '3' ? 0.62 : 5.4,
        l: brush === '3' ? 0.62 : 0.85,
      })
    else draft.points.splice(-1, 0, { x, z })
    drawLayout(c, draft)
  }
}
export function validLayout(a: Layout) {
  if (
    !a ||
    !Array.isArray(a.points) ||
    a.points.length < 2 ||
    a.points.length > 50 ||
    !Array.isArray(a.items) ||
    a.items.length > 100 ||
    typeof a.name !== 'string'
  )
    throw Error('布局须有 2 到 50 个导航点，最多 100 个障碍')
  for (const p of [...a.points, ...a.items])
    if (!(
      Number.isFinite(p.x) &&
      Number.isFinite(p.z) &&
      p.x >= -63 &&
      p.x <= 71 &&
      p.z >= 96 &&
      p.z <= 152
    ))
      throw Error('坐标超出操控场')
  for (const p of a.points)
    if (cones.some((b) => range(b, p) < 2.55) || (p.x > 10 && p.x < 25 && Math.abs(p.z - 140) < 5))
      throw Error('导航点须避开固定锥桶和跳台')
  for (const b of a.items)
    if (
      !['cone', 'barrier'].includes(b.kind) ||
      ![b.w, b.l, b.yaw].every(Number.isFinite) ||
      b.w < 0.4 ||
      b.w > 7 ||
      b.l < 0.4 ||
      b.l > 1 ||
      a.points.some((p) => range(b, p) < b.w / 2 + 2.35)
    )
      throw Error('障碍尺寸异常或遮挡检查点')
  for (let i = 1; i < a.points.length; i++)
    if (range(a.points[i - 1], a.points[i]) < 5) throw Error('相邻检查点至少间隔 5 m')
  return a
}
export function editLayout(
  action: string,
  key: string,
  custom: Layout,
  commit: (value: Layout, race: boolean) => void,
) {
  if (action === 'builder') {
    history = []
    brush = '1'
    draft = structuredClone(custom)
    builder()
  }
  if (action === 'brush') {
    brush = key
    builder()
  }
  if (action === 'undo') {
    draft = history.pop() ?? draft
    builder()
  }
  if (action === 'blank') {
    history.push(structuredClone(draft))
    draft.items = []
    draft.points = [draft.points[0], draft.points.at(-1)!]
    builder()
  }
  if (action === 'importLayout')
    pickFile((val) => {
      history.push(structuredClone(draft))
      draft = validLayout(val)
      builder()
    }, importError)
  if (['exportLayout', 'saveLayout', 'race'].includes(action)) {
    try {
      validLayout(draft)
    } catch (e) {
      importError(String(e))
      return
    }
    if (action === 'exportLayout') download('滨江挑战.json', draft)
    else {
      $('why').textContent = '已保存'
      commit(structuredClone(draft), action === 'race')
    }
  }
}
