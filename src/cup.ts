import type { Tick } from './report'
import { active, digest, read, save } from './vault'
import { $, button as b, modal, note, str } from './hud'
import { type PortSim } from './circuit'
import { type Packet, encodeFrame, teacherHost, cupVersion } from './protocol'
type Receipt = { number: number; room: string; ok: boolean; steps: number; message: string }
export function lobby() {
  modal(
    '嘉陵杯　<small>加入教师房间</small>',
    '<div class="stack"><p>将锁定当前 main.py 并等待教师统一发车。中途退出视为退赛，比赛不接受键盘和断点控制。</p>' +
      '<label>教师电脑地址　<input id="host" maxlength="64" placeholder="局域网 IP 或 IP:端口" value="' +
      str(read('host', '')) +
      '"></label>' +
      '<label>六位房间号　　<input id="invite" inputmode="numeric" maxlength="6"></label>' +
      '<small>仅用于可信机房局域网。主机会接收姓名、学号、程序指纹、控制指令和比赛状态，不传输源码或摄像头图像。</small><div class="row">' +
      b('join', '锁定程序并就绪', 'primary') +
      b('close', '返回编辑') +
      '</div></div>',
    true,
  )
}
export function address() {
  const host = $<HTMLInputElement>('host').value.trim(),
    room = $<HTMLInputElement>('invite').value.trim()
  const dest = teacherHost(host)
  if (!dest || !/^\d{6}$/.test(room)) throw Error('请填写教师局域网 IP 与六位房间号')
  save('host', host)
  return { room, url: 'ws://' + dest + '/cup' }
}
export class RaceConnection {
  private socket?: WebSocket
  private binary = false
  private timer = 0
  private wake = 0
  private start = 0
  private ticket = ''
  private off = 0
  private lastSeen = 0
  private bestLatency = Infinity
  private pending: Packet[] = []
  private commands: Packet['commands'] = []
  private n = 0
  private resolve?: () => void
  private hash = ''
  private failed = false
  private ready = false
  private closed = false
  private started = false
  private index = 0
  private standing = ''
  private lost = 0
  private label = $('cupStatus')
  receipt?: Receipt
  constructor(
    private config: ReturnType<typeof address>,
    private abort: (reason: string) => void,
  ) {}
  async waitForGrid(program: string) {
    this.hash = await digest(program)
    if (this.closed) return
    return new Promise<void>((ok) => {
      this.resolve = ok
      this.connect()
      this.timer = window.setInterval(() => {
        if (this.closed) return
        if (this.lost && Date.now() - this.lost > 29000) {
          this.fail('主机连接中断')
          return
        }
        if (Date.now() - this.lastSeen > 6000 && this.socket && this.socket.readyState < 2) {
          this.socket.close()
          return
        }
        if (this.socket?.readyState === 1) {
          this.send({ kind: 'ping', t: Date.now() })
          if (this.start && !this.started) this.schedule()
        }
      }, 700)
    })
  }
  private send(data: Packet | { kind: 'ping' | 'join' | 'leave'; [k: string]: unknown }) {
    if (this.socket?.readyState === 1)
      this.socket.send(this.binary && data.kind === 'frame' ? encodeFrame(data) : JSON.stringify(data))
  }
  private say(message: string) {
    this.label.hidden = false
    this.label.textContent = message
  }
  private schedule() {
    if (this.started || !this.ready || this.closed || this.lost) return
    const left = this.start - (Date.now() + this.off)
    this.say('#' + this.index + '　发车倒计时　' + Math.max(0, Math.ceil(left / 1000)))
    clearTimeout(this.wake)
    this.wake = window.setTimeout(
      () => {
        if (this.closed || this.started || this.lost) return
        this.started = true
        this.say('发车　/　' + this.standing)
        this.resolve?.()
      },
      Math.max(0, left),
    )
  }
  private connect() {
    if (this.closed) return
    this.lastSeen = Date.now()
    const ws = (this.socket = new WebSocket(this.config.url))
    this.say(this.ticket ? '连接中断，正在补传…' : '连接教师主机…')
    ws.onopen = () => {
      if (this.closed || ws !== this.socket) return
      this.lastSeen = Date.now()
      this.send({ kind: 'ping', t: this.lastSeen })
      this.send({
        kind: 'join',
        room: this.config.room,
        version: cupVersion,
        name: active!.name,
        no: active!.no,
        hash: this.hash,
        ticket: this.ticket,
        passed: read<number[]>('progress', []).length,
      })
    }
    ws.onmessage = (e) => {
      if (this.closed || ws !== this.socket) return
      this.lastSeen = Date.now()
      const m = JSON.parse(e.data)
      if (m.kind === 'pong') {
        const latency = Date.now() - m.t
        if (latency < this.bestLatency) {
          this.off = m.server - m.t - latency / 2
          this.bestLatency = latency
        }
      }
      if (m.kind === 'rejected') this.fail(m.message)
      if (m.kind === 'ready') {
        this.binary = m.wire === 1
        this.ticket = m.ticket
        this.ready = true
        this.index = m.number
        this.lost = 0
        this.pending = this.pending.filter((k) => k.n >= m.n)
        this.pending.forEach((k) => this.send(k))
        this.say(
          this.started ? '连接已恢复　/　正在同步排名' : '#' + this.index + '　程序已锁定　/　等待统一发车',
        )
        if (m.start) {
          this.start = m.start
          this.schedule()
        }
      }
      if (m.kind === 'start') {
        this.start = m.start
        this.schedule()
      }
      if (m.kind === 'rank') {
        this.standing =
          'P' +
          m.rank +
          ' / ' +
          m.count +
          '　' +
          m.top
            .slice(0, 3)
            .map((r: [number, string, number]) => '#' + r[0] + ' ' + r[1] + ' L' + r[2])
            .join('　')
        if (this.started) this.say(this.standing)
      }
      if (m.kind === 'ack') this.pending = this.pending.filter((p) => p.n >= m.n)
      if (m.kind === 'receipt') {
        this.receipt = m
        this.close(false)
        this.abort(m.message)
        note('主机复核　/　' + m.message, 5500)
      }
    }
    ws.onclose = () => {
      if (this.closed || ws !== this.socket) return
      this.ready = false
      if (!this.ticket) {
        this.fail('教师主机不可用，请核对地址和局域网连接')
        return
      }
      this.lost ||= Date.now()
      this.say('等待重连　/　已在本机暂存指令')
      setTimeout(() => this.connect(), 900)
    }
  }
  step(t: Tick, sim: PortSim) {
    if (!this.started || this.closed) return
    this.commands.push([
      t.cmd.v,
      t.cmd.steer,
      t.cmd.brake,
      t.cmd.hand,
      t.reads.includes('front') && t.input.cameras.includes('front'),
      t.reads.includes('radar'),
    ])
    if (this.commands.length < 2 && !sim.status) return
    const packet: Packet = {
      kind: 'frame',
      n: this.n++,
      steps: sim.steps,
      x: sim.p.x,
      z: sim.p.z,
      commands: this.commands,
      hash: this.hash,
    }
    this.pending.push(packet)
    this.commands = []
    if (this.ready) this.send(packet)
  }
  private fail(reason: string) {
    if (this.failed) return
    this.failed = true
    this.close(true)
    this.abort(reason)
  }
  close(notify = true) {
    if (this.closed) return
    this.closed = true
    if (notify) this.send({ kind: 'leave' })
    this.socket?.close()
    clearInterval(this.timer)
    clearTimeout(this.wake)
    this.label.hidden = true
    this.resolve?.()
  }
}
