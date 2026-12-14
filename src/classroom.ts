import { Report, validReport, storeReport } from './report'
import { teacher } from './vault'
export type Assignment = { course: string; stage: number; variant: number }
type Link = { peer: RTCPeerConnection; channel?: RTCDataChannel; student: boolean; name: string; no?: string }
type Invite = { room: string; sdp: RTCSessionDescriptionInit }
type Packet =
  | { kind: 'profile'; name: string; no?: string }
  | { kind: 'task'; job: Assignment }
  | { kind: 'report'; report: Report }
  | { kind: 'receipt'; id: number }
export class Classroom {
  links = new Map<string, Link>()
  job: Assignment | null = null
  notice = '尚未连接'
  out = ''
  constructor(public update: () => void) {}
  say(message: string) {
    this.notice = message
    this.update()
  }
  get online() {
    return [...this.links.values()].filter((l) => l.channel?.readyState === 'open')
  }
  create(room: string, student: boolean, username: string, no = '') {
    const peer = new RTCPeerConnection({ iceServers: [] })
    const entry: Link = { peer, student, name: student ? '教师' : '待配对' }
    this.links.set(room, entry)
    peer.onconnectionstatechange = () => {
      if (['closed', 'failed', 'disconnected'].includes(peer.connectionState))
        this.say('有成员离开，核对在线人数或重新配对。')
    }
    const init = (channel: RTCDataChannel) => {
      entry.channel = channel
      let incoming = ''
      channel.onopen = () => {
        this.say('已建立点对点连接')
        if (student) this.send(entry, { kind: 'profile', name: username, no })
      }
      channel.onclose = () => this.update()
      channel.onmessage = async ({ data }) => {
        if (typeof data !== 'string' || incoming.length > 48000000) {
          channel.close()
          return
        }
        if (data !== 'END') {
          incoming += data
          return
        }
        try {
          const msg = JSON.parse(incoming) as Packet
          incoming = ''
          if (!student && msg.kind === 'profile') {
            entry.no = String(msg.no || '').slice(0, 40)
            entry.name = String(msg.name).slice(0, 36)
            this.say(entry.name + ' 已加入')
          }
          if (student && msg.kind === 'task') {
            const a = msg.job
            if (
              !Number.isInteger(a.stage) ||
              a.stage < 0 ||
              a.stage > 5 ||
              !(a.stage === 1 ? [0, 1, 2] : [0, 1]).includes(a.variant)
            )
              throw Error()
            this.job = { course: String(a.course).slice(0, 48), stage: a.stage, variant: a.variant }
            this.say('已收到作业 · 返回班级面板查看')
          }
          if (!student && msg.kind === 'report') {
            const r = validReport(msg.report)
            r.source = '课堂直连'
            if (entry.no && r.studentNo !== entry.no) throw Error('学号不一致')
            r.student = entry.name
            await storeReport(r, teacher())
            this.send(entry, { kind: 'receipt', id: r.id })
            this.say('已收到 ' + entry.name + ' 的报告，可在班级成绩页复核')
          }
          if (student && msg.kind === 'receipt') this.say('教师已接收本次报告')
        } catch {
          incoming = ''
          this.say('收到无法解析的课堂数据')
        }
      }
    }
    if (student) peer.ondatachannel = (e) => init(e.channel)
    else init(peer.createDataChannel('carlab'))
    return entry
  }
  async local(peer: RTCPeerConnection, room: string) {
    await peer.setLocalDescription()
    if (peer.iceGatheringState !== 'complete')
      await new Promise<void>((r) => {
        peer.onicegatheringstatechange = () => {
          if (peer.iceGatheringState === 'complete') r()
        }
        setTimeout(r, 3000)
      })
    this.out = btoa(JSON.stringify({ room, sdp: peer.localDescription }))
    this.say('配对信息已生成，请复制给对方')
    return this.out
  }
  async invite() {
    const room = crypto.randomUUID(),
      entry = this.create(room, false, '')
    return this.local(entry.peer, room)
  }
  async pair(input: string, username: string, no = '') {
    const data = JSON.parse(atob(input.trim())) as Invite
    if (!data.room || typeof data.room !== 'string' || !data.sdp) throw Error('配对码无效')
    if (data.sdp.type === 'offer') {
      const link = this.create(data.room, true, username, no)
      await link.peer.setRemoteDescription(data.sdp)
      return this.local(link.peer, data.room)
    }
    const link = this.links.get(data.room)
    if (!link || link.student || data.sdp.type !== 'answer') throw Error('请使用对应邀请的应答码')
    await link.peer.setRemoteDescription(data.sdp)
    this.out = ''
    this.say('应答已载入，正在连接…')
  }
  send(entry: Link, msg: Packet) {
    const channel = entry.channel
    if (channel?.readyState !== 'open') throw Error('成员不在线')
    const data = JSON.stringify(msg)
    for (let i = 0; i < data.length; i += 4000) {
      let end = i + 4000
      if (data.charCodeAt(end - 1) >= 0xd800 && data.charCodeAt(end - 1) <= 0xdbff) end--
      channel.send(data.slice(i, end))
      i = end - 4000
    }
    channel.send('END')
  }
  broadcast(job: Assignment) {
    const group = this.online.filter((l) => !l.student)
    group.forEach((l) => this.send(l, { kind: 'task', job }))
    this.say('已向 ' + group.length + ' 位学生发送班级作业')
  }
  submit(report: Report) {
    const l = this.online.find((l) => l.student)
    if (!l) throw Error('请先配对教师')
    this.send(l, { kind: 'report', report })
    this.say('已提交，等待接收确认')
  }
  close() {
    for (const l of this.links.values()) l.peer.close()
    this.links.clear()
    this.job = null
    this.out = ''
    this.say('已断开全部连接')
  }
}
