import { Simulation } from './sim'
export class AudioBus {
  ctx?: AudioContext
  nodes: OscillatorNode[] = []
  motor?: GainNode
  volume?: GainNode
  on = true
  private air?: GainNode
  private slip?: GainNode
  private lastImpact = -2
  private flying = false
  activate() {
    if (!this.on) return
    if (!this.ctx) {
      const a = (this.ctx = new AudioContext()),
        gain = (this.motor = a.createGain()),
        vol = (this.volume = a.createGain())
      const noise = a.createBuffer(1, a.sampleRate * 3, a.sampleRate)
      const data = noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      const ambient = (hz: number) => {
        const source = a.createBufferSource(),
          filter = a.createBiquadFilter(),
          out = a.createGain()
        source.buffer = noise
        source.loop = true
        filter.type = 'bandpass'
        filter.frequency.value = hz
        filter.Q.value = 0.7
        out.gain.value = 0
        source.connect(filter).connect(out).connect(vol)
        source.start()
        return out
      }
      this.air = ambient(380)
      this.slip = ambient(2350)
      gain.gain.value = 0
      gain.connect(vol)
      vol.connect(a.destination)
      for (const mult of [1, 2.002, 4.02, 9]) {
        const osc = a.createOscillator(),
          g = a.createGain()
        osc.type = mult === 1 ? 'triangle' : 'sine'
        osc.frequency.value = 47 * mult
        g.gain.value = 0.62 / mult
        osc.connect(g)
        g.connect(gain)
        osc.start()
        this.nodes.push(osc)
      }
    }
    this.ctx.resume()
  }
  cue(frequency = 770, duration = 0.07, level = 0.035) {
    if (!this.on || !this.ctx) return
    const a = this.ctx,
      t = a.currentTime,
      o = a.createOscillator(),
      g = a.createGain()
    o.frequency.setValueAtTime(frequency, t)
    o.frequency.exponentialRampToValueAtTime(0.68 * frequency, t + duration)
    g.gain.setValueAtTime(level, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    o.connect(g).connect(this.volume!)
    o.start()
    o.stop(t + duration)
  }
  update(s: Simulation, active: boolean, showroom = false) {
    if (!this.ctx) return
    this.volume!.gain.value = this.on ? 1 : 0
    const v = Math.abs(s.p.speed),
      t = this.ctx.currentTime
    this.air!.gain.setTargetAtTime(showroom ? 0.026 : active ? 0.009 + v * 0.003 : 0, t, 0.25)
    this.slip!.gain.setTargetAtTime(
      active && s.p.air === 0 && v > 2
        ? Math.min(0.09, Math.abs(s.slip) * 0.11 + (s.p.acc < -8 ? 0.03 : 0))
        : 0,
      t,
      0.055,
    )
    if (active && ((this.flying && !s.p.air) || (s.lastCrash > 0 && this.lastImpact !== s.lastCrash)))
      this.cue(108, 0.27, 0.12)
    this.lastImpact = s.lastCrash
    this.flying = !!s.p.air
    this.nodes.forEach((o, i) =>
      o.frequency.setTargetAtTime((44 + v * 6.2) * [1, 2.005, 4.02, 9][i], t, 0.064),
    )
    this.motor!.gain.setTargetAtTime(active ? 0.037 + v * 0.006 : 0, t, 0.078)
  }
  burst() {
    const a = this.ctx
    if (!a || !this.on) return
    const t = a.currentTime
    const clip = a.createBuffer(1, Math.round(a.sampleRate * 1.45), a.sampleRate)
    const samples = clip.getChannelData(0)
    for (let i = 0; i < samples.length; i++)
      samples[i] = (Math.random() * 2 - 1) * Math.exp((-4.7 * i) / samples.length)
    const noise = a.createBufferSource(),
      filter = a.createBiquadFilter(),
      gain = a.createGain()
    noise.buffer = clip
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(3400, t)
    filter.frequency.exponentialRampToValueAtTime(160, t + 1.25)
    gain.gain.value = 0.56
    noise.connect(filter).connect(gain).connect(this.volume!)
    noise.start(t)
    const low = a.createOscillator(),
      volume = a.createGain()
    low.frequency.setValueAtTime(125, t)
    low.frequency.exponentialRampToValueAtTime(30, t + 0.42)
    volume.gain.setValueAtTime(0.24, t)
    volume.gain.exponentialRampToValueAtTime(0.001, t + 0.85)
    low.connect(volume).connect(this.volume!)
    low.start(t)
    low.stop(t + 0.9)
  }
  tone(good = true) {
    const a = this.ctx
    if (!a || !this.on) return
    for (let i = 0; i < 3; i++) {
      const o = a.createOscillator(),
        g = a.createGain(),
        t = a.currentTime + i * 0.085
      o.frequency.value = (good ? [523, 659, 988] : [238, 189, 143])[i]
      o.connect(g)
      g.connect(a.destination)
      g.gain.setValueAtTime(0.001, t)
      g.gain.exponentialRampToValueAtTime(0.064, t + 0.014)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28)
      o.start(t)
      o.stop(t + 0.3)
    }
  }
}
