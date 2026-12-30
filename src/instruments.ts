import type { Drive } from './drive'
import type { Sound } from './audio'
import { clockText } from './drive'
import * as T from 'three'
import { layer } from './windshield'

type G = CanvasRenderingContext2D
type Paint = string | CanvasGradient | CanvasPattern
const tau = 2 * Math.PI
function linear(g: G, x: number, y: number, dx: number, dy: number, ...colors: string[]) {
  const p = g.createLinearGradient(x, y, x + dx, y + dy)
  colors.forEach((s, i) => p.addColorStop(i / (colors.length - 1), s))
  return p
}
function rect(g: G, x: number, y: number, w: number, h: number, r: number, c: Paint) {
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  g.fillStyle = c
  g.fill()
}
function ring(g: G, x: number, y: number, r: number, c: Paint, width = 0) {
  g.beginPath()
  g.arc(x, y, r, 0, tau)
  if (width) {
    g.strokeStyle = c
    g.lineWidth = width
    g.stroke()
  } else {
    g.fillStyle = c
    g.fill()
  }
}
function txt(g: G, x: number, y: number, s: string, size: number, c = '#ffce89', face = 'monospace') {
  g.font = size + 'px ' + face
  g.fillStyle = c
  g.textAlign = 'center'
  g.fillText(s, x, y, 232)
}

function dial(g: G, x: number, rpm: boolean) {
  g.save()
  g.translate(x, 812)
  ring(g, 0, 0, 101, '#040505')
  ring(
    g,
    0,
    0,
    98,
    linear(g, -85, -80, 148, 166, '#202324', '#797d7a', '#262728', '#171412', '#a5977c', '#443d37')
  )
  ring(g, 0, 0, 95, '#080808')
  const face = g.createRadialGradient(0, 24, 5, 0, 0, 93)
  face.addColorStop(0, '#24221f')
  face.addColorStop(0.7, '#171817')
  face.addColorStop(0.92, '#28211b')
  face.addColorStop(1, '#080808')
  ring(g, 0, 0, 93, face)
  const max = rpm ? 8 : 12
  for (let i = 0; i <= max * 5; i++) {
    const a = -2.25 + (i / (max * 5)) * 4.5
    const major = i % 5 === 0,
      c = rpm && i >= 32 ? '#f0623d' : major ? '#ffdbac' : '#bc9566'
    g.save()
    g.rotate(a)
    rect(g, major ? -1.35 : -0.5, -87, major ? 2.7 : 1, major ? 10 : 4.6, 0.5, c)
    g.translate(0, -62)
    g.rotate(-a)
    if (major) txt(g, 0, 5, String(rpm ? i / 5 : i * 2), rpm ? 17 : 15, c, 'Arial')
    g.restore()
  }
  txt(g, 0, 29, rpm ? '× 1000 RPM' : 'MPH', 10, '#d4ae80', 'Arial')
  rect(g, -34, 39, 68, 19, 3, '#4d433a')
  rect(g, -33, 39, 66, 18, 2, '#0f0d09')
  // Reflected sky across the curved lens.
  g.beginPath()
  g.arc(0, 0, 91, 0, tau)
  g.clip()
  g.fillStyle = linear(g, -90, -70, 147, 98, '#a4ced422', '#96bfc50b', '#d9f4f50e')
  g.fill(new Path2D('M-96 4 Q-19 -46 96 -20 L96 -94 L-96 -94Z'))
  ring(g, 0, 2, 91, '#d3ecf318', 2)
  g.restore()
}
const hand = new Path2D('M -0.8 -82 L -3.1 18 L 3.1 18 L 0.8 -82Z')
function needle(g: G, x: number, t: number) {
  g.save()
  g.translate(x, 812)
  g.rotate(-2.25 + 4.5 * t)
  g.shadowColor = '#f3471d'
  g.shadowBlur = 4
  g.fillStyle = '#ff7138'
  g.fill(hand)
  g.shadowBlur = 0
  g.fillStyle = '#ffcc8a'
  g.fillRect(-0.9, -80, 0.9, 69)
  ring(g, 0, 0, 10, '#100f0e')
  ring(g, 0, 0, 8, '#45403a')
  ring(g, 0, 0, 7, '#1d1b19')
  g.restore()
}

// Backlit faces only. The bezels, recess, buttons and wheel are separate geometry.
export function screen(g: G) {
  const texture = new T.CanvasTexture(g.canvas)
  // Upload canvas pixels as RGBA8 so the browser can use its GPU copy path.
  // These unlit surfaces target the sRGB canvas directly, never a linear probe.
  texture.generateMipmaps = false
  texture.minFilter = T.LinearFilter
  const mat = new T.MeshBasicMaterial({ map: texture })
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <colorspace_fragment>', '')
  }
  return mat
}
export class Instruments {
  private dialFace = layer(1024, 420)
  private meters = layer(1024, 420)
  private tuner = layer(768, 188)
  cluster = screen(this.meters)
  stereo = screen(this.tuner)
  private stamp = ''
  private last = ''
  constructor() {
    const g = this.dialFace
    g.fillStyle = '#090c0c'
    g.fillRect(0, 0, 1024, 420)
    g.scale(2, 2)
    g.translate(-360, -707)
    dial(g, 480, true)
    dial(g, 752, false)
    rect(g, 565, 722, 102, 116, 8, '#080908')
    rect(g, 575, 766, 82, 61, 4, '#1d211c')
  }
  update(drive: Drive, sound: Sound) {
    const p = drive.p
    const mph = Math.round(p.v * 2.23694)
    const stamp = [
      mph,
      Math.round(p.v * 4),
      Math.round(p.rpm / 25),
      drive.gear,
      Math.round(p.fuel),
      p.parked,
      p.auto,
      p.lights,
      (p.distance / 1609.344).toFixed(1),
      p.cruise,
    ].join('/')
    if (this.stamp !== stamp) {
      this.stamp = stamp
      const g = this.meters
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.drawImage(this.dialFace.canvas, 0, 0)
      g.scale(2, 2)
      g.translate(-360, -707)
      needle(g, 752, mph / 120)
      needle(g, 480, p.rpm / 8000)
      g.shadowColor = '#ff9817aa'
      g.shadowBlur = 4
      txt(g, 616, 796, String(mph), 32)
      txt(
        g,
        616,
        816,
        p.parked ? 'P' : p.auto ? 'AUTO ' + p.cruise : 'D' + drive.gear,
        13,
        p.auto ? '#bbdcad' : '#ffce89'
      )
      txt(g, 638, 744, Math.round(p.fuel) + '%', 13)
      txt(g, 480, 861, (p.distance / 1609.344).toFixed(1) + ' MI', 11)
      txt(g, 752, 861, Math.round(p.v * 3.6) + ' KM/H', 11)
      if (p.lights) {
        g.strokeStyle = '#a1f2c5'
        g.lineWidth = 2.3
        g.stroke(
          new Path2D(
            'M591 731 Q576 739 591 745 Q595 739 591 731Z M596 734l10 -2 M596 739l10 -2 M596 744l10 -2'
          )
        )
      }
      for (let i = 0; i < 10; i++)
        rect(
          g,
          581 + i * 7,
          751,
          5,
          8,
          1,
          i < p.fuel / 10 ? (p.fuel < 15 ? '#f25b38' : '#dcab68') : '#392d20'
        )
      g.shadowBlur = 0
      this.cluster.map!.needsUpdate = true
    }

    const ticker = sound.playing ? Math.floor(sound.radio.currentTime * 6) : 0
    const label = sound.playing ? sound.title : 'RADIO OFF'
    const time = clockText(p.time)
    const line = sound.playing && !drive.canTurn && !drive.turning ? label : drive.nav
    const title = time + line + label + ticker + sound.source
    if (this.last === title) return
    this.last = title
    const g = this.tuner
    g.fillStyle = linear(g, 0, 0, 0, 188, '#1a1209', '#36240f', '#190f08')
    g.fillRect(0, 0, 768, 188)
    g.shadowBlur = 9
    g.shadowColor = '#ff972879'
    g.fillStyle = '#ffcb74'
    g.font = 'bold 45px monospace'
    g.fillText(sound.playing ? (sound.local ? 'AUX' : 'FM  91.7') : label, 22, 57, 317)
    g.textAlign = 'right'
    g.fillText(time, 741, 57)
    g.textAlign = 'left'
    g.fillStyle = '#ffcd843c'
    g.fillRect(20, 77, 728, 2)
    g.font = 'bold 39px monospace'
    g.fillStyle = '#ffd492'
    g.fillText(line.toUpperCase(), 22, 141, 710)
    if (sound.playing)
      for (let j = 0; j < 12; j++) {
        const n = 1 + Math.floor((Math.sin(ticker * 0.8 + j * 4) + 1) * 2.3)
        for (let i = 0; i < n; i++) g.fillRect(322 + j * 12, 56 - i * 8, 8, 6)
      }
    g.shadowBlur = 0
    g.fillStyle = '#180b0940'
    for (let i = 0; i < 188; i += 4) g.fillRect(0, i, 768, 1)
    this.stereo.map!.needsUpdate = true
  }
}
