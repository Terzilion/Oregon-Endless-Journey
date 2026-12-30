import * as T from 'three'
import { random } from './route'

export const cafes = ['TIMBER CUP', 'ALDER & FIR', 'MOSS COFFEE']
export const stations = ['SHELL MESA', 'SHELL CASCADE', 'SHELL CAMAS']
const ink = '#161e1c',
  cream = '#fff1cf'
const colors = ['#184133', '#642e20', '#4a3926', '#094943', '#872818', '#102f45']

export const atlasRows = 10
// A single mipmapped atlas for every district. Tile 31 is reserved for plain lights.
export function signAtlas() {
  const c = document.createElement('canvas')
  c.width = 1536
  c.height = atlasRows * 192
  const g = c.getContext('2d')!,
    rand = random(315)
  const tile = (id: number, bg: string) => {
    g.setTransform(1, 0, 0, 1, (id % 4) * 384, Math.floor(id / 4) * 192)
    g.fillStyle = bg
    g.fillRect(0, 0, 384, 192)
    g.textBaseline = 'middle'
    g.textAlign = 'center'
    g.lineWidth = 3
  }
  function text(s: string, y: number, size: number, color = cream, x = 192, w = 344, font = 'bold Arial') {
    g.fillStyle = color
    const n = font.lastIndexOf(' ')
    g.font = font.slice(0, n) + ' ' + size + 'px ' + font.slice(n + 1)
    g.fillText(s, x, y, w)
  }
  function rim(col: string) {
    g.strokeStyle = col
    g.beginPath()
    g.roundRect(11, 10, 362, 172, 12)
    g.stroke()
  }
  function rect(x: number, y: number, w: number, h: number, color: string) {
    g.fillStyle = color
    g.fillRect(x, y, w, h)
  }
  function glow(x: number, y: number, radius: number) {
    const grad = g.createRadialGradient(x, y, 0, x, y, radius)
    grad.addColorStop(0, '#fff3ba')
    grad.addColorStop(0.13, '#ffbe6dab')
    grad.addColorStop(1, '#e9711900')
    g.fillStyle = grad
    g.fillRect(
      Math.max(0, x - radius),
      Math.max(0, y - radius),
      Math.min(384, x + radius) - Math.max(0, x - radius),
      Math.min(192, y + radius) - Math.max(0, y - radius)
    )
  }
  for (const [j, name] of [...cafes, ...stations].entries()) {
    const gas = j > 2
    tile(j, colors[j])
    const gold = gas ? '#ffb933' : '#d7ae71'
    if (gas) {
      for (let k = 0; k < 3; k++) {
        const col = [gold, '#e6662a', '#b62f22'][k]
        rect(0, 14 + k * 8, 384, 8, col)
        rect(0, 154 + k * 8, 384, 8, col)
      }
    } else {
      rim(gold)
      g.strokeStyle = gold
      g.stroke(new Path2D('M72 48H145L164 29L178 41L199 21L228 48H312 M186 32L196 38L200 32L210 39'))
    }
    text(name, gas ? 90 : 94, 64, cream, 192, 336, gas ? 'italic bold Arial' : 'bold Georgia')
    text(
      gas ? 'F U E L    &    M A R K E T' : 'D R I V E   T H R U    •    E S P R E S S O',
      gas ? 133 : 151,
      18,
      gold
    )
  }
  const directions = [...cafes, ...stations, 'CREEK RD', 'CREEK RD', 'LAKE ACCESS']
  for (const [j, name] of directions.entries()) {
    tile(j + 6, j < 6 ? '#0e465d' : '#644327')
    rim('#e3ebe2')
    const line = j < 3 ? 'DRIVE THRU' : j < 6 ? 'GAS   •   FOOD' : j === 6 ? 'NEXT LEFT' : 'NEXT RIGHT'
    text(name, 67, 45, '#ecf1dc')
    text(line, 134, 31, '#ecf1dc', 167, 229)
    g.save()
    if (j === 6) {
      g.translate(622, 0)
      g.scale(-1, 1)
    }
    g.fill(new Path2D('M287 151L315 123H299V113H332V146H322V130L294 158Z'))
    g.restore()
  }
  tile(15, '#deddd1')
  rim(ink)
  text('ROAD CLOSED', 63, 47, ink)
  text('HIGH WATER', 133, 34, '#7b2719')
  tile(16, '#deded2')
  rim(ink)
  g.scale(2.5, 1)
  text('SPEED', 38, 30, ink, 77, 117)
  text('LIMIT', 68, 30, ink, 77, 117)
  text('55', 133, 93, ink, 77, 114)
  for (const j of [17, 18]) {
    tile(j, '#edb034')
    g.scale(2, 1)
    g.strokeStyle = ink
    g.strokeRect(9, 9, 174, 174)
    g.translate(96, 96)
    g.rotate(Math.PI / 4)
    if (j === 17) g.scale(-1, 1)
    g.fillStyle = ink
    g.fill(new Path2D('M-36 75V6 Q-36 -39 7 -39H18V-60L64 -30L18 0V-21H9Q-18 -21 -18 6V75Z'))
  }
  // Lit back walls behind mullions, louvers, ledges and lamps in the geometry.
  for (const j of [19, 20, 21]) {
    tile(j, '#472f21')
    const gradient = g.createLinearGradient(0, 0, 0, 192)
    gradient.addColorStop(0, '#583826')
    gradient.addColorStop(0.39, j === 19 ? '#ecd6ae' : '#e6964e')
    gradient.addColorStop(1, '#38241b')
    g.fillStyle = gradient
    g.fillRect(0, 0, 384, 192)
    if (j !== 21) {
      for (let row = 0; row < 3; row++) {
        const y = 93 + 39 * row
        rect(0, y, 384, 7, '#3c291a')
        for (let x = 6; x < 384; x += 16) {
          const h = rand() * 18 + 10
          rect(x, y - h, 12, h, ['#7a3d25', '#b27343', '#39261d', '#503a2a'][Math.floor(rand() * 4)])
          rect(x, y - h * 0.6, 12, h * 0.32, '#ffecb96b')
        }
      }
    } else {
      for (let x = 0; x < 384; x += 11) rect(x, 0, 5, 192, '#6d341d3b')
      rect(95, 116, 90, 76, '#573423')
      rect(292, 92, 12, 100, '#55311a')
      rect(270, 75, 58, 31, '#ffcc78')
    }
    for (const x of j === 21 ? [299] : [71, 286]) {
      const y = j === 21 ? 85 : 46
      glow(x, y, 126)
      if (j !== 21) {
        rect(x, 0, 3, y - 14, '#261c14')
        rect(x - 20, y - 15, 40, 16, '#4d3021')
        rect(x - 14, y, 28, 4, '#fff9d1')
      }
    }
    rect(0, 151, 384, 41, '#2b211b')
    if (j === 20) {
      rect(42, 114, 100, 37, '#2d221c')
      rect(44, 115, 96, 5, '#a37756')
      for (let i = 0; i < 6; i++) rect(48 + i * 15, 106, 12, 8, '#cfb99a')
    }
    for (let i = 0; i < 100; i++) rect(rand() * 382, 0, 0.5 + rand(), rand() * 174, '#d6e5f028')
    rect(0, 0, 384, 192, j === 21 ? '#0f171f56' : '#1f343a32')
  }
  tile(22, '#20211e')
  rim('#daba85')
  g.scale(2.4, 1)
  text('ESPRESSO', 37, 20, cream, 80, 129, 'bold Georgia')
  for (const [i, row] of ['Drip coffee', 'Maple latte', 'Cappuccino'].entries()) {
    text(row, 72 + 26 * i, 16, cream, 80, 117, 'italic Georgia')
  }
  text('PICK UP   →', 164, 11, '#f2b976', 80, 118)
  tile(23, '#171715')
  g.shadowColor = '#ff4816'
  g.shadowBlur = 18
  text('OPEN', 104, 119, '#ff7749')
  text('OPEN', 104, 119, '#ffbb92')
  g.shadowBlur = 0
  tile(24, '#172020')
  rect(23, 16, 200, 101, '#aac2ac')
  text('SALE       $  0.00', 43, 23, ink, 123, 184, 'bold monospace')
  text('GALLONS    0.000', 90, 21, ink, 123, 184, 'bold monospace')
  text('INSERT CARD', 55, 17, '#becfb1', 308, 110)
  rect(258, 81, 98, 11, '#0b0c0e')
  for (let i = 0; i < 12; i++) rect(32 + (i % 6) * 22, 132 + Math.floor(i / 6) * 22, 17, 16, '#babfbf')
  text('UNLEADED', 154, 19, '#ece7d4', 277, 136)
  tile(25, '#1c2123')
  for (const [i, f] of ['REGULAR', 'PLUS', 'PREMIUM'].entries()) {
    text(f, 43 + i * 54, 29, cream, 104, 149)
    text(['87', '89', '91'][i], 41 + i * 54, 46, '#ff9e59', 291, 135, 'bold monospace')
  }
  for (let j = 0; j < 3; j++) {
    tile(26 + j, '#202b30')
    g.scale(2, 1)
    text(String(j + 1), 103, 158, cream, 96, 146)
  }
  tile(29, '#28362c')
  text('PICK UP', 79, 74)
  text('W I N D O W', 140, 27, '#e9bc85')
  tile(30, '#1b3733')
  text('MINI MART', 87, 65)
  text('O P E N    D A I L Y', 147, 24)
  // Distinct silhouettes on the canopy, including at a grazing angle.
  for (const [i, name] of stations.entries()) {
    tile(32 + i, ink)
    g.clearRect(0, 0, 384, 192)
    g.save()
    g.scale(1, 2.72)
    g.beginPath()
    g.roundRect(9, 3, 366, 64, 30)
    g.fillStyle = '#fff3d4'
    g.fill()
    g.beginPath()
    g.roundRect(12, 6, 360, 58, 28)
    g.fillStyle = colors[3 + i]
    g.fill()
    g.beginPath()
    g.arc(51, 35, 23, 0, Math.PI * 2)
    g.fillStyle = '#ffb72e'
    g.fill()
    g.clip()
    rect(28, 32, 46, 26, '#ec5523')
    for (let y = 33; y < 57; y += 6) rect(28, y, 46, 2, colors[3 + i])
    g.restore()
    g.save()
    g.scale(1, 2.72)
    text(name, 37, 46, cream, 216, 259, 'italic 900 Arial')
    g.restore()
  }
  for (let i = 0; i < 3; i++) {
    tile(35 + i, ['#ffb835', '#e86e24', '#357870'][i])
    text(['87', '89', '91'][i], 75, 118, i === 2 ? cream : ink)
    text(['REGULAR', 'PLUS', 'PREMIUM'][i], 154, 32, i === 2 ? cream : ink)
  }
  tile(38, '#ece6cf')
  g.scale(1, 2.5)
  text('❄   I C E   ❄', 43, 61, '#17588e', 192, 324, 'italic bold Arial')
  tile(31, '#ffffff')
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}
