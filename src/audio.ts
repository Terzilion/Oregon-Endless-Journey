import type { Trip } from './drive'
import timberline from './art/timberline.mp3'
import lowTide from './art/low-tide.mp3'

const station = [
  { name: 'Timberline', src: timberline },
  { name: 'Low Tide', src: lowTide },
]
export const volumes = {
  Master: 72,
  Engine: 48,
  Tires: 54,
  Roof: 62,
  Glass: 48,
  Wipers: 41,
  Wind: 40,
  Forest: 64,
  Radio: 70,
}
type Channel = keyof typeof volumes
export class Sound {
  ctx?: AudioContext
  bus?: GainNode
  filter?: BiquadFilterNode
  gains = new Map<Channel, GainNode>()
  engine: OscillatorNode[] = []
  songs: File[] = []
  local = false
  get playlist() {
    return this.local ? this.songs : station
  }
  get title() {
    return this.playlist[this.index]?.name ?? ''
  }
  get source() {
    return this.local ? 'Local files' : 'Cascadia FM'
  }
  index = 0
  radio = new Audio()
  url = ''
  playing = false
  error = ''
  private revision = 0
  lastBird = 0
  start() {
    if (this.ctx) {
      void this.ctx.resume()
      return
    }
    const c = (this.ctx = new AudioContext()),
      master = (this.bus = c.createGain())
    master.gain.value = 0
    master.connect(c.destination)
    const filter = (this.filter = c.createBiquadFilter())
    filter.type = 'lowpass'
    filter.frequency.value = 2650
    filter.Q.value = 0.3
    filter.connect(master)
    const buffer = c.createBuffer(2, Math.floor(c.sampleRate * 5.13), c.sampleRate)
    for (let i = 0; i < 2; i++) {
      const data = buffer.getChannelData(i)
      for (let j = 0; j < data.length; j++) data[j] = Math.random() * 2 - 1
    }
    const gain = (key: Channel, inside = false) => {
      const g = c.createGain()
      g.gain.value = 0
      g.connect(inside ? master : filter)
      this.gains.set(key, g)
      return g
    }
    const noise = (key: Channel, hz: number, q: number, inside = false) => {
      const src = c.createBufferSource(),
        bp = c.createBiquadFilter()
      src.buffer = buffer
      src.loop = true
      bp.type = 'bandpass'
      bp.frequency.value = hz
      bp.Q.value = q
      src.connect(bp)
      bp.connect(gain(key, inside))
      src.start(0, Math.random() * 4)
    }
    noise('Tires', 826, 0.41)
    noise('Roof', 391, 0.82)
    noise('Glass', 3230, 0.56, true)
    noise('Wipers', 527, 1.9, true)
    noise('Wind', 144, 0.61)
    noise('Forest', 1700, 0.48)
    const motor = gain('Engine', true)
    for (let i = 1; i <= 5; i++) {
      const o = c.createOscillator(),
        v = c.createGain()
      o.type = 'sine'
      v.gain.value = 0.29 / i
      o.connect(v)
      v.connect(motor)
      o.start()
      this.engine.push(o)
    }
    c.createMediaElementSource(this.radio).connect(gain('Radio', true))
    this.radio.onended = () => this.skip()
    this.radio.onerror = () => {
      this.playing = false
      this.error = 'Could not play this track'
    }
  }
  skip(step = 1) {
    const n = this.playlist.length
    if (n) this.play((this.index + n + step) % n)
  }
  play(index: number) {
    this.start()
    if (!this.playlist[index]) return
    if (this.url.startsWith('blob:')) URL.revokeObjectURL(this.url)
    this.index = index
    this.radio.src = this.url = this.local ? URL.createObjectURL(this.songs[index]) : station[index].src
    this.toggle(true)
  }
  toggle(on = !this.playing) {
    if (!this.url) {
      if (on) this.play(0)
      return
    }
    this.start()
    const current = ++this.revision
    this.error = ''
    this.playing = on
    if (on)
      void this.radio.play().catch(() => {
        if (current === this.revision) {
          this.error = 'Could not play this track'
          this.playing = false
        }
      })
    else this.radio.pause()
  }
  update(p: Trip, phase: number, levels: typeof volumes, running: boolean, mute: boolean, flash: boolean) {
    const c = this.ctx
    if (!c) return
    const t = c.currentTime
    this.bus!.gain.setTargetAtTime(mute ? 0 : levels.Master * 0.009, t, 0.07)
    const set = (key: Channel, x: number) =>
      this.gains
        .get(key)!
        .gain.setTargetAtTime(
          x *
            levels[key] *
            0.01 *
            (running || key === 'Radio' ? 1 : key === 'Roof' || key === 'Glass' ? 0.45 : 0),
          t,
          0.07
        )
    const speed = Math.abs(p.v),
      mph = speed / 29,
      stop = Math.max(0, 1 - speed * 0.2),
      rain = p.rain
    this.engine.forEach((v, i) =>
      v.frequency.setTargetAtTime((37 + mph * 71 + Math.sin(speed * 0.96) * 6) * (i + 1), t, 0.12)
    )
    set('Engine', 0.26 + mph * 0.18)
    set('Tires', (0.12 + p.wet * 0.23) * mph)
    set('Roof', rain * (0.23 + Math.sin(t * 1.6) * 0.035))
    set('Glass', rain * 0.074)
    set('Wipers', 0.29 * Math.abs(Math.sin(phase)) ** 0.45)
    set('Wind', 0.09 + 0.18 * mph + 0.05 * Math.sin(t * 0.6))
    set('Forest', stop * (0.049 + 0.025 * Math.sin(t * 0.8)))
    set('Radio', 1)
    if (running && stop > 0.5 && p.time > 6 && p.time < 20 && t > this.lastBird && rain < 0.6) {
      this.lastBird = t + 4 + Math.random() * 8
      for (let i = 0; i < 3; i++) {
        const o = c.createOscillator(),
          g = c.createGain(),
          a = t + i * 0.18
        o.frequency.setValueAtTime(1890 + Math.random() * 880, a)
        o.frequency.exponentialRampToValueAtTime(1392, a + 0.14)
        g.gain.setValueAtTime(0.001, a)
        g.gain.linearRampToValueAtTime(0.28, a + 0.02)
        g.gain.exponentialRampToValueAtTime(0.001, a + 0.14)
        o.connect(g)
        g.connect(this.gains.get('Forest')!)
        o.start(a)
        o.stop(a + 0.16)
      }
    }
    if (flash)
      for (let i = 0; i < 6; i++) {
        const o = c.createOscillator(),
          g = c.createGain(),
          a = t + 1.4 + Math.random() * 0.42
        o.frequency.value = 37 + Math.random() * 39
        g.gain.setValueAtTime(0.001, a)
        g.gain.linearRampToValueAtTime(0.5, a + 0.17)
        g.gain.exponentialRampToValueAtTime(0.001, a + 3)
        o.connect(g)
        g.connect(this.gains.get('Roof')!)
        o.start(a)
        o.stop(a + 3)
      }
  }
}
