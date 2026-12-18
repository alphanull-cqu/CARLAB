import { teacherHost } from './protocol'
import { $, button as b, str, modal, note } from './hud'
import { active, getReport, read, save, entries, gzip, owner } from './vault'
import { type Entry, type Best, results, stamp } from './race'
import { subjects, standing, type Grade } from './grades'

type Job = { stage: number; attempt: string; uids: string[]; steps: number; error?: string }
type Account = {
  id: string
  host: string
  code: string
  name: string
  ticket: string
  seat: string
  student: string
  no: string
  auto: boolean
  queue: Job[]
  receipts: { attempt: string; id: number; stage: number; steps: number }[]
}
type Book = { current: string; accounts: Account[] }
type Status = () => { stage: number; mode: string }
const mine = (e: Entry) => e.studentNo === active?.no && e.student === active?.name
const input = (id: string) => $<HTMLInputElement>(id).value.trim()
const val = (n?: number | null) => (n ? stamp(n) : '—')
function destination() {
  const [addr, pin] = input('classHost').split('#'),
    code = pin || input('classCode')
  const host = teacherHost(addr)
  if (!host || !/^\d{6}$/.test(code))
    throw Error('填写教师电脑的 IPv4 地址和六位班级码，也可以直接粘贴邀请')
  return { host, code }
}
export class SchoolLink {
  private book: Book = { current: '', accounts: [] }
  private account?: Account
  private best: (Best | undefined)[] = results([])
  private rows: Grade[] = []
  private ws?: WebSocket
  private online = false
  private retry = 0
  private timer = 0
  private last = 0
  private uploading?: Job
  private started = 0
  private message = ''
  private held?: Best
  private tab = -1
  constructor(private status: Status) {
    window.addEventListener('online', () => {
      if (this.account && !this.online) this.connect(this.account)
    })
  }
  init(list: Entry[]) {
    this.disconnect()
    this.held = undefined
    this.message = ''
    this.rows = []
    this.book = read<Book>('classLink', { current: '', accounts: [] })
    this.account = this.book.accounts.find((a) => a.id === this.book.current && this.matches(a))
    this.best = results(list.filter(mine))
    if (this.account) this.connect(this.account)
    else this.paint()
  }
  private matches(a: Account) {
    return active?.name === a.student && active.no === a.no
  }
  private persist() {
    if (active) save('classLink', this.book)
  }
  private disconnect() {
    clearTimeout(this.retry)
    clearInterval(this.timer)
    this.ws?.close()
    this.ws = undefined
    this.online = false
    this.uploading = undefined
  }
  private connect(dest: { host: string; code: string }, transfer = '') {
    const { name, no } = active!
    const known = this.book.accounts.find(
      (a) => this.matches(a) && a.code === dest.code && (a.host === dest.host || a === this.account),
    )
    this.disconnect()
    const ws = (this.ws = new WebSocket('ws://' + dest.host + '/class-link'))
    this.last = Date.now()
    let retry = true,
      reason = ''
    this.message = '正在连接教师主机…'
    this.paint()
    ws.onopen = () =>
      ws.send(
        JSON.stringify({
          kind: 'join',
          code: dest.code,
          name,
          no,
          id: known?.id,
          ticket: known?.ticket,
          transfer,
        }),
      )
    ws.onclose = () => {
      if (this.ws !== ws) return
      this.disconnect()
      this.message = reason || '未连接，请检查主机和地址' + (this.account ? '。稍后自动重连' : '')
      this.paint()
      if (retry && this.account)
        this.retry = window.setTimeout(
          () => this.account && this.connect(this.account),
          5000 + Math.random() * 1500,
        )
    }
    const push = () => {
      if (!this.online || ws.readyState !== 1) return
      ws.send(
        JSON.stringify({ kind: 'status', ...this.status(), passed: this.best.filter(Boolean).length }),
      )
    }
    this.timer = window.setInterval(() => {
      if (Date.now() - this.last > 15000 || (this.uploading && Date.now() - this.started > 60000))
        ws.close()
      else push()
    }, 3000)
    ws.onmessage = ({ data }) => {
      if (ws !== this.ws || name !== active?.name || no !== active?.no) return
      this.last = Date.now()
      let msg
      try {
        msg = JSON.parse(data)
        if (!msg || typeof msg.kind !== 'string') throw Error()
      } catch {
        reason = '教师主机响应异常，请核对地址'
        retry = false
        ws.close()
        return
      }
      if (msg.kind === 'denied') {
        reason = String(msg.message)
        retry = !!msg.retry
        return
      }
      if (msg.kind === 'joined' && !this.online) {
        if (
          !/^[0-9a-f-]{36}$/.test(msg.id) ||
          typeof msg.ticket !== 'string' ||
          !msg.ticket ||
          typeof msg.seat !== 'string' ||
          !msg.seat ||
          typeof msg.name !== 'string' ||
          (known && msg.id !== known.id)
        )
          return ws.close()
        const a: Account = known ?? {
          auto: false,
          queue: [],
          receipts: [],
          student: name,
          no,
          id: msg.id,
          host: dest.host,
          code: dest.code,
          seat: msg.seat,
          name: msg.name,
          ticket: msg.ticket,
        }
        if (!known) this.book.accounts.push(a)
        Object.assign(a, { host: dest.host, name: msg.name, ticket: msg.ticket, seat: msg.seat })
        this.book.current = a.id
        this.account = a
        this.online = true
        this.message = ''
        this.persist()
        if ($('classJoin')?.isConnected && !$('overlay').hidden) {
          if (this.held) this.add(this.held)
          this.held = undefined
          this.panel()
        }
        this.paint()
        push()
        void this.pump()
        return
      }
      if (!this.account || !this.online) return
      if (msg.kind === 'board') {
        if (
          !Array.isArray(msg.rows) ||
          msg.rows.some((r: Grade) => !Array.isArray(r?.times) || typeof r?.name !== 'string')
        )
          return
        this.rows = msg.rows
        this.paint()
        return
      }
      const job = this.uploading
      if (!job) return
      if (msg.kind === 'wait') {
        this.uploading = undefined
        this.retry = window.setTimeout(() => void this.pump(), 500 + Math.random() * 1500)
        return
      }
      if (msg.kind === 'invalid') job.error = String(msg.message)
      else if (
        msg.kind === 'receipt' &&
        msg.attempt === job.attempt &&
        msg.stage === job.stage &&
        msg.steps === job.steps
      ) {
        this.account.queue = this.account.queue.filter((j) => j !== job)
        this.account.receipts.unshift(msg)
        if (!this.account.queue.length) {
          this.message = ''
          note('教师已收件　·　' + subjects[job.stage] + '　' + stamp(job.steps))
        }
      } else return
      this.nextUpload()
    }
  }
  private nextUpload() {
    this.uploading = undefined
    this.persist()
    this.paint()
    void this.pump()
  }
  private async pump() {
    const a = this.account,
      ws = this.ws
    if (!a || !this.online || !ws || ws.readyState !== 1 || this.uploading || !this.matches(a)) return
    const job = a.queue.find((j) => !j.error)
    if (!job) return
    this.uploading = job
    this.started = Date.now()
    try {
      // Encode each report separately so large pairs never require a second,
      // complete copy of both traces in the JS heap.
      const scope = owner(),
        parts: BlobPart[] = ['[']
      for (const uid of job.uids) {
        const r = await getReport(uid, scope)
        if (r.attempt !== job.attempt || r.student !== a.student || r.studentNo !== a.no)
          throw Error('报告身份或编号不匹配')
        if (parts.length > 1) parts.push(',')
        parts.push(new Blob([JSON.stringify(r)]))
      }
      parts.push(']')
      const blob = new Blob(parts)
      if (blob.size > 96 * 1024 * 1024) throw Error('超过单次上限，请导出 JSON 交给教师')
      const payload = await gzip(blob)
      if (payload.size > 24 * 1024 * 1024) throw Error('压缩后过大，请导出 JSON')
      if (ws === this.ws && ws.readyState === 1 && this.uploading === job && this.matches(a))
        ws.send(payload)
    } catch (e) {
      if (ws !== this.ws) return
      job.error = String((e as Error).message)
      this.nextUpload()
    }
  }
  private add(result: Best) {
    const a = this.account,
      attempt = result.runs[0].attempt!
    if (!a || !this.matches(a) || !result.runs.every(mine) || a.receipts.some((x) => x.attempt === attempt))
      return false
    const existing = a.queue.find((x) => x.attempt === attempt)
    if (existing) {
      if (!existing.error) return false
      delete existing.error
    } else
      a.queue.push({
        stage: result.stage,
        steps: result.steps,
        attempt,
        uids: result.runs.map((r) => r.uid!),
      })
    this.persist()
    this.paint()
    void this.pump()
    return true
  }
  onPass(attempt: string, records: Entry[]) {
    const list = records.filter(mine)
    const pass = results(list.filter((e) => e.attempt === attempt)).find(Boolean)
    if (!pass) return
    const old = this.best[pass.stage]
    this.best = results(list)
    if (this.account?.auto && (!old || old.steps > pass.steps)) this.add(pass)
  }
  result(attempt: string, stage: number) {
    return (
      '<div class="row wrap classResult" id="classResult" data-run="' +
      str(attempt) +
      '">' +
      b('campusSend:' + attempt, '提交成绩', 'live') +
      b('campusRank:' + stage, '查看排行榜') +
      '<small id="classAck"></small></div>'
    )
  }
  private mark(attempt: string, brief = false) {
    const a = this.account
    if (!a) return '首次提交需加入班级'
    const ack = a.receipts.find((x) => x.attempt === attempt)
    const job = a.queue.find((x) => x.attempt === attempt)
    return ack
      ? '教师已收件 · #' + ack.id
      : job?.error ||
          (job ? (this.online ? '正在提交…' : '待补交 · 联网后自动发送') : brief ? '未提交' : a.name)
  }
  paint() {
    const a = this.account
    const nav = $('classBtn')
    if (nav) {
      nav.dataset.state = this.online ? 'on' : a ? 'off' : ''
      nav.title = (a?.name || '加入班级') + (a?.queue.length ? ' · ' + a.queue.length + ' 份待处理' : '')
    }
    if ($('classHint')) $('classHint').textContent = this.message
    const result = $('classResult')
    if (result) {
      const attempt = result.dataset.run!
      $('classAck').textContent = this.mark(attempt)
      const button = result.querySelector('button')!
      button.disabled =
        !!a?.receipts.some((r) => r.attempt === attempt) ||
        !!a?.queue.some((x) => x.attempt === attempt && !x.error)
      button.textContent = button.disabled
        ? a?.receipts.some((r) => r.attempt === attempt)
          ? '已提交'
          : this.online
            ? '提交中'
            : '已排队'
        : '提交成绩'
    }
    if (!a) return
    if ($('classReport')) {
      const pending = a.queue.filter((j) => !j.error)
      const done = this.rows.find((r) => r.seat === a.seat)?.times.filter(Boolean).length ?? 0
      $('classReport').innerHTML =
        '<div class="row spread"><strong class="' +
        (this.online ? 'cyan' : 'orange') +
        '">' +
        (this.online ? '● 已连接' : '○ 离线') +
        '</strong><span>教师已收 ' +
        done +
        ' / 6 项　·　待提交 ' +
        pending.length +
        ' 份</span></div>' +
        this.best
          .map(
            (r, i) =>
              '<div class="resultLine"><span>' +
              subjects[i] +
              '</span><b class="mono">' +
              val(r?.steps) +
              '</b><span>' +
              (r ? str(this.mark(r.runs[0].attempt!, true)) : '未通过') +
              '</span></div>',
          )
          .join('') +
        a.queue
          .filter((j) => j.error)
          .map((j) => '<p class="orange">' + subjects[j.stage] + '　' + str(j.error) + '</p>')
          .join('')
    }
    if ($('classRows')) {
      const list = standing(this.rows, this.tab).filter((x) => x.rank)
      $('classRows').innerHTML =
        list
          .map(
            ({ row: r, score, rank }) =>
              '<tr class="' +
              (r.seat === a.seat ? 'mine' : '') +
              '"><td class="orange"># ' +
              rank +
              '</td><td>' +
              str(r.name) +
              ' <small>' +
              str(r.no) +
              '</small></td>' +
              r.times
                .map(
                  (t, i) => '<td class="mono ' + (i === this.tab ? 'cyan' : '') + '">' + val(t) + '</td>',
                )
                .join('') +
              '<td class="cyan mono">' +
              val(score) +
              '</td></tr>',
          )
          .join('') ||
        '<tr><td colspan="9" class="empty">暂无有效成绩　·　' +
          (this.tab === -1 ? '交齐六项后进入总榜' : '提交正式成绩后上榜') +
          '</td></tr>'
    }
  }
  private join(edit = false) {
    const a = this.account
    this.message = ''
    modal(
      '加入班级　<small>山地试验园</small>',
      '<div id="classJoin" class="stack"><div class="row spread"><b>' +
        str(active!.name) +
        '</b><small>' +
        str(active!.no) +
        '</small></div>' +
        '<label>教师电脑 IPv4　·　可直接粘贴整条邀请</label><input id="classHost" maxlength="90" placeholder="例如 192.168.1.20" value="' +
        str(a?.host || '') +
        '">' +
        '<label>六位班级码</label><input id="classCode" maxlength="6" inputmode="numeric" placeholder="由教师提供" value="' +
        str(a?.code || '') +
        '">' +
        '<details><summary>换电脑或重新绑定</summary><p>向老师索取一次性换机码。</p><input id="classTransfer" inputmode="numeric" maxlength="6" placeholder="首次加入无需填写"></details>' +
        '<small>仅连接可信课堂主机。加入后共享姓名、学号、当前任务和本地通过项数。同学可看姓名和脱敏学号。提交成绩附带本次源码、轨迹、传感器记录与关键帧，仅教师可查。</small>' +
        (this.held ? '<b class="cyan">加入后提交本次' + subjects[this.held.stage] + '成绩</b>' : '') +
        '<div class="row">' +
        b('campusJoin', edit ? '重新连接' : this.held ? '加入并提交' : '加入班级', 'primary') +
        b(edit ? 'campus' : 'close', '取消') +
        '</div><small id="classHint" class="orange" role="status"></small></div>',
      true,
    )
    $('classHost').oninput = () => {
      const parts = input('classHost').split('#')
      if (parts.length === 2 && /^\d{6}$/.test(parts[1])) {
        $<HTMLInputElement>('classHost').value = parts[0]
        $<HTMLInputElement>('classCode').value = parts[1]
      }
    }
    $('classJoin').onkeydown = (e) => {
      if (e.key === 'Enter') $('classJoin').querySelector('button')!.click()
    }
  }
  private panel() {
    const a = this.account
    if (!a) return this.join()
    modal(
      '我的班级　<small>' + str(a.name) + '</small>',
      '<div class="stack"><div class="row spread"><b>' +
        str(a.student) +
        '　' +
        str(a.no) +
        '</b><small>' +
        str(a.host) +
        '</small></div>' +
        '<small id="classHint" class="orange" role="status"></small><div class="card" id="classReport"></div>' +
        '<div class="row wrap">' +
        b('campusAll', '一键提交已有最佳', 'primary') +
        b('campusRank:-1', '班级排行榜', 'live') +
        '</div>' +
        '<label class="classAuto"><input type="checkbox" id="classAuto" ' +
        (a.auto ? 'checked' : '') +
        '>刷新个人最佳时自动提交</label>' +
        '<small>只提交正式有效成绩和对应的源码、轨迹、传感器记录与关键帧。掉线时保留待交记录，再次连接本班时自动补交。</small>' +
        '<div class="row wrap">' +
        b('campusEdit', '修改地址 / 换机') +
        b('campusLeave', '切换班级') +
        b('close', '返回') +
        '</div></div>',
      true,
    )
    $<HTMLInputElement>('classAuto').onchange = () => {
      a.auto = $<HTMLInputElement>('classAuto').checked
      this.persist()
    }
    this.paint()
  }
  private leaderboard(i: number) {
    if (!this.account) return this.join()
    this.tab = i
    if (this.online) this.message = ''
    modal(
      '班级排行榜　<small>' + str(this.account.name) + '</small>',
      '<div class="stack"><div class="row wrap">' +
        ['六项综合', ...subjects]
          .map((name, j) => b('campusRank:' + (j - 1), name, i === j - 1 ? 'primary' : ''))
          .join('') +
        '</div><small class="orange" id="classHint"></small><table><thead><tr><th>名次</th><th>选手</th>' +
        subjects.map((name) => '<th>' + name + '</th>').join('') +
        '<th>计榜用时</th></tr></thead><tbody id="classRows"></tbody></table><small>按教师主机复核的有效用时排名。同分并列，六项齐全后计综合成绩。</small><div class="row">' +
        b('campus', '我的班级') +
        b('board:' + i, '本机计时榜') +
        '</div></div>',
    )
    this.paint()
  }
  async handle(action: string, key: string) {
    if (action === 'campusJoin') {
      try {
        const dest = destination()
        if (this.account && this.account.code !== dest.code)
          throw Error('要加入其他班级，请先选择「切换班级」')
        this.connect(dest, input('classTransfer'))
      } catch (e) {
        $('classHint').textContent = (e as Error).message
      }
      return
    }
    this.held = undefined
    if (action === 'campus') {
      if (this.online) this.message = ''
      return this.panel()
    }
    if (action === 'campusEdit') return this.join(true)
    if (action === 'campusRank') return this.leaderboard(Number(key))
    if (action === 'campusLeave') {
      if (!confirm('断开当前班级？待交记录保留在原班，重新加入原班后才会发送。')) return
      this.disconnect()
      this.book.current = ''
      this.persist()
      this.account = undefined
      this.rows = []
      this.paint()
      this.join()
    }
    if (action === 'campusSend') {
      const result = results((await entries()).filter((r) => mine(r) && r.attempt === key)).find(Boolean)
      if (!result) throw Error('当前身份没有这次挑战的完整有效记录')
      if (!this.account) {
        this.held = result
        return this.join()
      }
      this.add(result)
      if (!$('classResult')) this.panel()
    }
    if (action === 'campusAll' && this.account) {
      const count = this.best.filter((r) => r && this.add(r)).length
      this.message = count
        ? this.online
          ? '正在提交，等待教师主机回执'
          : '已保存，连接恢复后自动补交'
        : this.best.some(Boolean)
          ? '没有新的待交成绩'
          : '暂无可提交的正式成绩'
      this.paint()
    }
  }
}
