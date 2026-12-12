import { Simulation } from './sim'
export class AudioBus {
  ctx?: AudioContext
  nodes: OscillatorNode[] = []
  motor?: GainNode
  volume?: GainNode
  on = true
  activate() {
    if (!this.on) return
    if (!this.ctx) {
      const a = (this.ctx = new AudioContext()),
        gain = (this.motor = a.createGain()),
        vol = (this.volume = a.createGain())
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
  update(s: Simulation, active: boolean) {
    if (!this.ctx) return
    this.volume!.gain.value = this.on ? 1 : 0
    const v = Math.abs(s.p.speed),
      t = this.ctx.currentTime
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
