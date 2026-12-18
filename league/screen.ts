import { display } from './board'
let rendered: string | null = null
async function update() {
  const sync = document.getElementById('sync')!
  try {
    const result = await fetch('./board', { signal: AbortSignal.timeout(4500) })
    if (!result.ok) throw Error()
    const tag = result.headers.get('etag')
    if (!tag || tag !== rendered) {
      display(document.querySelector('main')!, await result.json())
      rendered = tag
    } else await result.body?.cancel()
    sync.textContent = '● ' + new Date().toLocaleTimeString() + '　/　10 秒刷新'
  } catch {
    sync.textContent = '连接中断 · 正在重试'
  }
  setTimeout(update, 10000)
}
void update()
