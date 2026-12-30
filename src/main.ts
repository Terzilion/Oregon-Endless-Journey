import './style.css'
import { World } from './world'
import { Drive, clockText, forecastStep, labels, newTrip, weatherNames } from './drive'
import { Cabin } from './cabin'
import { commandPrompt } from './prompt'
import { cameraDefaults, limits } from './freecam'
import { lighting, lightning } from './lighting'
import { Sound } from './audio'
import { restore, save, presets } from './save'
import { icon, crest, type Icon } from './icons'
import { cafes, stations } from './stops'
import { L, mod } from './route'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const pages = ['Continue Journey', 'New Journey', 'Settings', 'Graphics', 'Audio']
const tabs = [2, 3, 4, 5]
const metresPerChunk = L * 0.94
const icons: Icon[] = ['continue', 'new', 'settings', 'graphics', 'audio']
const click = (id: string, fn: () => void) => ($(id).onclick = fn)
document.body.insertAdjacentHTML(
  'beforeend',
  `
<div id="menu">
  <canvas id="rain"></canvas>
  <div id="home">
    <div id="mark">${crest}<h1>OREGON</h1><div class="subtitle">ENDLESS JOURNEY</div></div>
    <nav>
      <button id="nav0">${icon('continue')}<span>Continue Journey<small id="resume"></small></span>${icon('arrow')}</button>
      <button id="nav1">${icon('new')}New Journey</button>
      ${pages
        .slice(2)
        .map((title, i) => '<button id="nav' + (i + 2) + '">' + icon(icons[i + 2]) + title + '</button>')
        .join('')}
    </nav>
  </div>
  <section id="panel" hidden></section>
  <aside id="station">
    <button id="stationPlay" aria-label="Play radio">${icon('continue')}</button>
    <button id="stationInfo"><small id="stationName">91.7 &nbsp; CASCADIA FM</small><span id="stationTitle">Timberline</span></button>
    <div id="signal" aria-hidden="true">${'<i></i>'.repeat(7)}</div>
    <button id="stationNext" aria-label="Next track">${icon('next')}</button>
  </aside>
  <footer>
    <div id="status"></div>
    <button id="sound" title="Toggle sound" aria-label="Toggle sound"></button><i></i>
    <button id="full" title="Fullscreen" aria-label="Fullscreen">${icon('full')}</button>
  </footer>
</div>
<div id="tools" hidden>
  <button id="radioKey" title="Toggle radio (R)">${icon('audio')}<span>Radio</span><kbd>R</kbd></button>
  <button id="liveKey" title="Live settings (Tab)">${icon('settings')}<span>Settings</span><kbd>Tab</kbd></button>
</div>
<div id="dialog" hidden><div id="card" role="dialog" aria-modal="true"></div></div>
<pre id="debug" hidden></pre><div id="loading" hidden>Opening the road…</div>
<div id="hint" hidden></div><div id="toast" role="status" hidden></div>`
)
let toastTimer = 0
function toast(s: string, ms = 2450) {
  clearTimeout(toastTimer)
  $('toast').hidden = false
  $('toast').textContent = s
  toastTimer = window.setTimeout(() => ($('toast').hidden = true), ms)
}
const rain = $<HTMLCanvasElement>('rain').getContext('2d')!
const drops = Array.from({ length: 390 }, () => [Math.random(), Math.random(), Math.random()])
function curtain(t: number, strength: number) {
  const w = innerWidth,
    h = innerHeight
  if (rain.canvas.width !== w || rain.canvas.height !== h) {
    rain.canvas.width = w
    rain.canvas.height = h
  }
  rain.clearRect(0, 0, w, h)
  rain.lineWidth = 0.85
  for (const [x, y, a] of drops) {
    if (a > strength * 1.32) continue
    const u = mod(x - t * 0.00004, 1) * w,
      v = mod(y + t * 0.00065 * (1 + a), 1) * h
    rain.strokeStyle = 'rgba(236,245,251,' + (0.055 + a * 0.1) + ')'
    rain.beginPath()
    rain.moveTo(u, v)
    rain.lineTo(u - 1.6, v + 11 + 9 * a)
    rain.stroke()
  }
}
function option(id: string, label: string, names: string[], i: number) {
  return `<label class="row">${label}<select id="${id}">${names.map((s, k) => '<option ' + (k === i ? 'selected' : '') + ' value="' + k + '">' + s + '</option>').join('')}</select></label>`
}
function check(id: string, label: string, b: boolean) {
  return (
    '<label class="row">' +
    label +
    '<input type="checkbox" id="' +
    id +
    '" ' +
    (b ? 'checked' : '') +
    '></label>'
  )
}
function slider(id: string, label: string, min: number, max: number, n: number, suffix: string) {
  return `<label class="row slide">${label}<output id="${id}Out">${n}${suffix}</output><input id="${id}" type="range" min="${min}" max="${max}" value="${n}"></label>`
}
const value = (id: string) => +$<HTMLInputElement>(id).value
const change = (id: string, fn: (v: number) => void) => ($(id).onchange = () => fn(value(id)))
const button = (id: string, label: string) => '<button id="' + id + '" class="action">' + label + '</button>'
const timeNames = Array.from({ length: 24 }, (_, i) => clockText(i))

async function boot() {
  const { trip, settings: cfg } = await restore()
  trip.auto = false
  const sound = new Sound()
  let car = new Drive(trip),
    world: World | undefined,
    cab: Cabin | undefined
  let screen = 0,
    mode: 'menu' | 'game' | 'service' = 'menu',
    last = 0,
    savedAt = 0,
    track = '',
    loaded = false
  let frames = 0,
    total = 0,
    first = true,
    manualSave = false
  let frozen = false,
    photo = false,
    hud = true,
    slot = 0
  const overrides = new Map<string, () => void>()
  function remember(key: string, undo: () => void) {
    if (!overrides.has(key)) overrides.set(key, undo)
  }
  function setView() {
    document.body.classList.toggle('no-hud', photo || !hud || (!!world?.fly && cfg.camera.hideHUD))
    if (!world) return
    world.fov = world.fly ? cfg.camera.fov : cfg.fov
    world.resize()
  }
  function bookmark(index: number, restore: boolean) {
    if (!world) return
    const seed = car.p.seed
    const point = cfg.bookmarks[index]
    if (restore) {
      if (
        !point ||
        point.seed !== seed ||
        ![point.x, point.y, point.s, point.yaw, point.pitch, point.fov].every(Number.isFinite) ||
        point.fov < 25 ||
        point.fov > 110 ||
        Math.abs(point.s) > Number.MAX_SAFE_INTEGER / 4
      )
        throw Error('No camera saved for this seed in slot ' + (index + 1))
      const { x, y, s, yaw, pitch } = point
      world.fly = { x, y, s, yaw, pitch }
      cfg.camera.fov = point.fov
      world.flight.stop()
      setView()
    } else {
      const cam = world.camera
      const pose = world.fly ?? {
        x: cam.position.x,
        y: cam.position.y,
        s: world.origin - cam.position.z,
        yaw: cam.rotation.y,
        pitch: cam.rotation.x,
      }
      cfg.bookmarks[index] = { ...pose, seed, fov: cam.fov }
    }
    slot = index
    persist()
    toast('Camera ' + (index + 1) + (restore ? ' restored' : ' saved'))
  }
  function resetView() {
    frozen = photo = false
    hud = true
    if (world) {
      world.flight.stop()
      world.chase = false
      world.fly = null
    }
    cab?.center()
    setView()
  }
  const prompt = commandPrompt((name, n) => {
    if (!world) return
    const p = car.p
    switch (name) {
      case 'weather': {
        const { forecast, weatherTimer } = p
        remember(name, () => Object.assign(p, { forecast, weatherTimer }))
        p.forecast = n
        p.weatherTimer = 156
        break
      }
      case 'time': {
        const time = p.time
        remember(name, () => (p.time = time))
        p.time = n
        break
      }
      case 'speed': {
        const speed = p.cruise
        remember(name, () => (p.cruise = speed))
        p.cruise = n
        break
      }
      case 'fog': {
        const fog = cfg.fog
        remember(name, () => (cfg.fog = fog))
        cfg.fog = !!n
        break
      }
      case 'freeze':
        frozen = !!n
        break
      case 'hud':
        hud = !!n
        break
      case 'photo':
        photo = !!n
        break
      case 'bookmark':
        return bookmark(n, false)
      case 'goto': {
        const fov = cfg.camera.fov
        bookmark(n, true)
        remember(name, () => (cfg.camera.fov = fov))
        return
      }
      case 'orbit':
        if (n && !world.fly) world.toggleFly()
        world.flight.circle(n)
        break
      case 'lightning':
        lightning()
        break
      case 'reset':
        for (const undo of overrides.values()) undo()
        overrides.clear()
        lightning(false)
        resetView()
        break
    }
    setView()
    persist()
    toast('/' + name + ' · OK', 1000)
  })
  function persist() {
    if (!save(car.p, cfg) && !manualSave) {
      toast('Browser storage unavailable. This drive is temporary.')
      manualSave = true
    }
  }
  function status() {
    $('sound').innerHTML = icon(cfg.mute ? 'mute' : 'sound')
    const p = car.p
    $('resume').textContent =
      (p.distance / 1609.344).toFixed(1) +
      ' mi  ·  ' +
      labels[car.next.kind] +
      ' in ' +
      Math.max(0, Math.round(car.next.d - p.s)) +
      ' m'
    $('status').innerHTML =
      '<span>' +
      icon('clock') +
      clockText(p.time) +
      '</span><i></i><span>' +
      icon(p.forecast === 5 ? 'sun' : 'weather') +
      weatherNames[p.forecast] +
      '</span>'
  }
  let toolsTimer = 0
  function showTools() {
    if (mode !== 'game' || screen !== 0 || prompt.active) return
    $('tools').hidden = false
    $('tools').classList.add('visible')
    clearTimeout(toolsTimer)
    toolsTimer = window.setTimeout(() => $('tools').classList.remove('visible'), 3500)
  }
  function closeLive() {
    screen = 0
    setView()
    $('menu').hidden = $('panel').hidden = true
    $('menu').classList.remove('live')
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    persist()
    showTools()
  }
  function home() {
    releaseLook()
    prompt.close()
    resetView()
    $('tools').hidden = true
    $('menu').classList.remove('live')
    mode = 'menu'
    screen = 0
    car.keys.clear()
    $('menu').hidden = $('home').hidden = false
    $('hint').hidden = $('loading').hidden = $('debug').hidden = $('dialog').hidden = $('panel').hidden = true
    $('toast').hidden = true
    status()
    persist()
  }
  function applyGraphics() {
    if (!world) return
    world.configure(car.route, cfg.quality)
    setView()
  }
  function start() {
    sound.start()
    try {
      if (!world) {
        cab = new Cabin()
        world = new World($('world'), car.route, cfg.quality)
      }
      applyGraphics()
      if (first) cab!.reset(car.p.rain)
    } catch (error) {
      console.error(error)
      toast('WebGL2 is unavailable. Enable hardware acceleration.', 6500)
      return
    }
    mode = 'game'
    screen = 0
    loaded = false
    car.keys.clear()
    $('menu').hidden = true
    $('loading').hidden = false
    $('dialog').hidden = true
    showTools()
    last = performance.now()
    frames = total = 0
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }
  function openPanel(id: number) {
    releaseLook()
    sound.start()
    const live = mode === 'game'
    const scroll = screen === id ? $('panel').scrollTop : 0
    $('menu').classList.toggle('live', live)
    $('menu').hidden = false
    $('tools').hidden = true
    $('toast').hidden = true
    car.keys.clear()
    screen = id
    $('home').hidden = true
    const panel = $('panel')
    panel.hidden = false
    const p = car.p
    const head = live
      ? '<header><strong>On the road</strong><button id="back" aria-label="Close settings">Esc ' +
        icon('close') +
        '</button></header>' +
        '<div class="tabs">' +
        tabs
          .map(
            (i) =>
              '<button id="tab' +
              i +
              '" aria-pressed="' +
              (i === id) +
              '">' +
              (pages[i] ?? 'Freecam') +
              '</button>'
          )
          .join('') +
        '</div>'
      : '<button class="back" id="back">' + icon('back') + 'Main menu</button><h2>' + pages[id] + '</h2>'
    function updateGraphics() {
      if (live) applyGraphics()
      openPanel(id)
    }
    function bindSlider(key: string, suffix: string, apply: (v: number) => void) {
      $(key).oninput = () => {
        const n = value(key)
        $(key + 'Out').textContent = n + suffix
        apply(n)
        if (live && id === 3) applyGraphics()
        else if (live && key === 'fov') setView()
        if (id === 3) {
          const field = $<HTMLSelectElement>('preset')
          if (field.length === 4) field.add(new Option('Custom', '4'))
          field.value = '4'
        }
      }
    }
    if (id === 1) {
      panel.innerHTML =
        head +
        `<label class="row">World seed<input id="seed" type="number" min="0" max="4294967295" value="${crypto.getRandomValues(new Uint32Array(1))[0]}"></label>` +
        option('startTime', 'Departure', timeNames, 17) +
        option('sky', 'Weather', weatherNames, 1) +
        '<p>Starting a new journey replaces your current drive. Settings and audio levels are kept.</p>' +
        button('begin', 'Start Journey')
      click('begin', () => {
        const n = value('seed')
        if (!Number.isInteger(n) || n < 0 || n > 4294967295 || !$<HTMLInputElement>('seed').value) {
          toast('Choose a seed from 0 to 4294967295')
          return
        }
        const next = newTrip(n, value('startTime'), value('sky'))
        overrides.clear()
        car = new Drive(next)
        first = true
        start()
        persist()
      })
    } else if (id === 2) {
      const rates = [0, 1, 6, 12, 30, 60]
      panel.innerHTML =
        head +
        option('clock', 'Time of day', timeNames, Math.floor(p.time)) +
        option(
          'rate',
          'Time speed',
          rates.map((v) => (v ? v + '×' : 'Frozen')),
          rates.indexOf(cfg.rate)
        ) +
        option('sky', 'Weather', weatherNames, p.forecast) +
        check('dynamic', 'Weather changes', cfg.dynamic) +
        check('cockpit', 'Show cockpit', cfg.cabin) +
        slider('fov', 'Field of view', 48, 88, cfg.fov, '°') +
        check('metrics', 'Diagnostics', cfg.debug) +
        '<p>Drag to look around · X to center<br>W / S &nbsp; Accelerate / brake · A / D &nbsp; Steer<br>Space &nbsp; Hard brake · P &nbsp; Park / leave<br>C &nbsp; Auto drive · − / + &nbsp; Cruise speed<br>E &nbsp; Take a stop · F &nbsp; Freecam · T &nbsp; Chase view<br>V &nbsp; Wipers · H &nbsp; Headlights · G &nbsp; Fog<br>R &nbsp; Radio · N &nbsp; Next track<br>Tab &nbsp; Live settings · F3 &nbsp; Diagnostics</p><p>World seed &nbsp; ' +
        p.seed +
        '</p>'
      bindSlider('fov', '°', (v) => (cfg.fov = v))
      change('clock', (v) => (p.time = v))
      change('rate', (v) => (cfg.rate = rates[v]))
      change('sky', (v) => {
        p.forecast = v
        const weather = newTrip(p.seed, p.time, v)
        p.fog = weather.fog
        p.cloud = weather.cloud
        p.rain = weather.rain
        cab?.reset(p.rain, false)
        p.weatherTimer = 156
      })
      change('dynamic', () => (cfg.dynamic = !cfg.dynamic))
      change('cockpit', () => (cfg.cabin = !cfg.cabin))
      change('metrics', () => (cfg.debug = !cfg.debug))
    } else if (id === 3) {
      const q = cfg.quality,
        idx = presets.findIndex((v) => JSON.stringify(q) === JSON.stringify(v))
      const names = ['Off', 'Low', 'Medium', 'High']
      const dens = presets.map((p) => p.density)
      const density = dens.reduce(
        (best, n, i) => (Math.abs(n - q.density) < Math.abs(dens[best] - q.density) ? i : best),
        0
      )
      panel.innerHTML =
        head +
        option(
          'preset',
          'Preset',
          ['Low', 'Medium', 'High', 'Ultra', ...(idx < 0 ? ['Custom'] : [])],
          idx < 0 ? 4 : idx
        ) +
        slider('range', 'Draw distance', 400, 5000, Math.round(q.range * metresPerChunk), ' m') +
        slider('scale', 'Render scale', 55, 150, Math.round(q.scale * 100), '%') +
        check('adaptive', 'Adaptive resolution', q.adaptive) +
        option('detail', 'Surface detail', ['Low', 'Medium', 'High', 'Ultra'], q.detail) +
        option('shadow', 'Shadows', names, q.shadows) +
        option('reflect', 'Reflections', names, q.reflections) +
        option('trees', 'Vegetation', ['Sparse', 'Medium', 'Dense', 'At maximum'], density) +
        check('mirrors', 'Live mirrors', q.mirrors) +
        check('fog', 'Fog (G)', cfg.fog !== false) +
        check('metrics', 'Diagnostics', cfg.debug) +
        '<p>' +
        (live ? 'Changes appear on the road immediately.' : 'Press Tab during a drive for a live preview.') +
        ' Long draw distances increase memory use.</p>'
      change('preset', (v) => {
        if (v < 4) {
          cfg.quality = { ...presets[v] }
          updateGraphics()
        }
      })
      change('metrics', () => (cfg.debug = !cfg.debug))
      change('fog', () => (cfg.fog = cfg.fog === false))
      bindSlider('range', ' m', (v) => (q.range = v / metresPerChunk))
      bindSlider('scale', '%', (v) => (q.scale = v / 100))
      change('detail', (v) => {
        q.detail = v
        updateGraphics()
      })
      change('adaptive', () => {
        q.adaptive = !q.adaptive
        updateGraphics()
      })
      change('mirrors', () => {
        q.mirrors = !q.mirrors
        updateGraphics()
      })
      change('shadow', (v) => {
        q.shadows = v
        updateGraphics()
      })
      change('reflect', (v) => {
        q.reflections = v
        updateGraphics()
      })
      change('trees', (v) => {
        q.density = dens[v]
        updateGraphics()
      })
    } else if (id === 5) {
      const c = cfg.camera
      const controls = [
        ['speed', 'Speed', ' m/s'],
        ['boost', 'Shift acceleration', '×'],
        ['sensitivityX', 'Sensitivity X', '%'],
        ['sensitivityY', 'Sensitivity Y', '%'],
        ['smoothing', 'Look smoothing', ' ms'],
        ['fov', 'Field of view', '°'],
      ] as const
      panel.innerHTML =
        head +
        controls
          .map(([key, title, unit]) => slider(key, title, limits[key][0], limits[key][1], c[key], unit))
          .join('') +
        option('plane', 'Flight direction', ['Look', 'Horizon'], +c.level) +
        check('invert', 'Invert Y', c.invert) +
        check('hideHUD', 'Hide HUD in Freecam', c.hideHUD) +
        option(
          'slot',
          'Camera point',
          Array.from({ length: 5 }, (_, i) => {
            const pt = cfg.bookmarks[i]
            return i + 1 + ' · ' + (pt ? 'Seed ' + pt.seed + ' / ' + Math.round(pt.s) + ' m' : 'Empty')
          }),
          slot
        ) +
        button('store', 'Save point') +
        button('recall', 'Restore point') +
        button('defaults', 'Reset Freecam settings') +
        '<p>F · Toggle Freecam / return to car<br>WASD · Fly &nbsp; Q/E · Down/up &nbsp; Shift · Boost<br>Right mouse · Look &nbsp; Wheel · Speed<br>Backquote · Commands</p>'
      $<HTMLInputElement>('speed').step = '0.1'
      $<HTMLInputElement>('speed').value = String(c.speed)
      for (const [key, , unit] of controls) bindSlider(key, unit, (v) => (c[key] = v))
      change('plane', (v) => (c.level = !!v))
      change('invert', () => (c.invert = !c.invert))
      change('hideHUD', () => {
        c.hideHUD = !c.hideHUD
        setView()
      })
      change('slot', (v) => (slot = v))
      click('store', () => {
        bookmark(slot, false)
        openPanel(id)
      })
      click('recall', () => {
        try {
          bookmark(slot, true)
          closeLive()
        } catch (e) {
          $('recall').textContent = (e as Error).message
        }
      })
      click('defaults', () => {
        cfg.camera = cameraDefaults()
        world?.flight.stop()
        setView()
        openPanel(id)
      })
    } else {
      const keys = Object.keys(cfg.levels) as (keyof typeof cfg.levels)[]
      panel.innerHTML =
        head +
        '<div id="deck"><small id="source"></small><div id="track"></div><div id="player"></div></div>' +
        check('muted', 'Mute all', cfg.mute) +
        keys
          .map(
            (key) =>
              '<label class="row">' +
              key +
              '<input type="range" min="0" max="100" id="vol' +
              key +
              '" value="' +
              cfg.levels[key] +
              '"></label>'
          )
          .join('') +
        '<input type="file" id="file" accept="audio/*" multiple hidden>' +
        button('choose', 'Load local audio')
      change('muted', () => {
        cfg.mute = !cfg.mute
        status()
      })
      for (const k of keys)
        $('vol' + k).oninput = () => {
          cfg.levels[k] = value('vol' + k)
          cfg.mute = false
          $<HTMLInputElement>('muted').checked = false
          status()
        }
      click('choose', () => $('file').click())
      $('file').onchange = () => {
        const files = Array.from($<HTMLInputElement>('file').files ?? [])
        if (files.length) {
          sound.songs = files
          sound.local = true
          sound.play(0)
          track = ''
        }
      }
      track = '-'
    }
    if (live) for (const i of tabs) click('tab' + i, () => openPanel(i))
    click('back', live ? closeLive : home)
    panel.scrollTop = scroll
  }
  function service() {
    if (screen) closeLive()
    $('tools').hidden = true
    const f = car.service!
    mode = 'service'
    car.keys.clear()
    $('hint').hidden = true
    $('toast').hidden = true
    $('dialog').hidden = false
    const coffee = f.kind === 'coffee',
      gas = f.kind === 'fuel'
    const list = coffee ? ['Drip coffee', 'Maple latte', 'Cappuccino'] : gas ? ['Fill tank'] : []
    $('card').innerHTML =
      icon(f.kind) +
      '<h2>' +
      (coffee ? cafes[f.brand] : gas ? stations[f.brand] : 'Lake overlook') +
      '</h2><p>' +
      (coffee
        ? 'Choose a drink for the road.'
        : gas
          ? 'Fuel remaining · ' + Math.round(car.p.fuel) + '%'
          : 'Parked by the water. Stay as long as you like.') +
      '</p>' +
      list.map((name, i) => '<button class="drink" id="pick' + i + '">' + name + '</button>').join('') +
      '<button id="leave">Back to the road ' +
      icon('arrow') +
      '</button>'
    list.forEach((v, i) =>
      click('pick' + i, () => {
        if (coffee) car.p.cup = v
        else car.p.fuel = 100
        leave()
        toast(coffee ? v + '   •   Enjoy the drive' : 'Tank full')
      })
    )
    click('leave', leave)
    persist()
  }
  function leave() {
    $('dialog').hidden = true
    car.depart()
    mode = 'game'
    showTools()
    persist()
  }
  for (const [i] of pages.entries()) click('nav' + i, () => (i ? openPanel(i) : start()))
  click('full', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      toast('Use F11 for fullscreen')
    }
  })
  document.onfullscreenchange = () =>
    ($('full').innerHTML = icon(document.fullscreenElement ? 'exit' : 'full'))
  click('sound', () => {
    cfg.mute = !cfg.mute
    sound.start()
    status()
    persist()
  })
  function radio(step = 0) {
    if (step) sound.skip(step)
    else sound.toggle()
    if (mode === 'game' && !screen)
      toast(sound.playing ? sound.source + '   ·   ' + sound.title : 'Radio off')
  }
  click('stationPlay', () => radio())
  click('stationNext', () => radio(1))
  click('stationInfo', () => openPanel(4))
  click('radioKey', () => radio())
  click('liveKey', () => openPanel(3))
  function refreshRadio() {
    const key = [screen, sound.source, sound.title, sound.playing, sound.error, sound.index].join('/')
    if (track === key) return
    track = key
    $('stationName').textContent = sound.local ? 'LOCAL FILES' : '91.7   CASCADIA FM'
    $('stationTitle').textContent = sound.error || sound.title
    $('station').classList.toggle('playing', sound.playing)
    $('stationPlay').innerHTML = icon(sound.playing ? 'pause' : 'continue')
    $('stationPlay').setAttribute('aria-label', sound.playing ? 'Pause radio' : 'Play radio')
    $('radioKey').classList.toggle('playing', sound.playing)
    if (screen !== 4) return
    $('source').textContent = sound.source
    $('track').textContent = sound.error || sound.title
    $('player').innerHTML =
      '<button id="prev" title="Previous track" aria-label="Previous track">' +
      icon('previous') +
      '</button>' +
      button('play', sound.playing ? 'Pause radio' : 'Play radio') +
      '<button id="next" title="Next track" aria-label="Next track">' +
      icon('next') +
      '</button>' +
      (sound.songs.length ? button('switch', sound.local ? 'Tune to Cascadia FM' : 'Play local files') : '')
    click('prev', () => radio(-1))
    click('play', () => radio())
    click('next', () => radio(1))
    if (sound.songs.length)
      click('switch', () => {
        sound.local = !sound.local
        sound.play(0)
      })
  }
  addEventListener('keydown', (e) => {
    if (prompt.active) {
      prompt.key(e)
      return
    }
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return
    if (mode === 'game' && loaded && !screen && e.code === 'Backquote') {
      e.preventDefault()
      car.keys.clear()
      releaseLook()
      $('tools').hidden = true
      prompt.open()
      return
    }
    if (mode === 'game' && (e.code === 'Tab' || (screen && e.code === 'Escape'))) {
      e.preventDefault()
      if (screen) closeLive()
      else openPanel(3)
      return
    }
    if (e.code === 'Escape') {
      e.preventDefault()
      if (mode === 'service') {
        leave()
        return
      }
      if (mode === 'menu' && !screen && world) start()
      else home()
      return
    }
    if (mode === 'menu') {
      if (!screen && (e.code === 'ArrowUp' || e.code === 'ArrowDown')) {
        const at = pages.findIndex((_, i) => document.activeElement === $('nav' + i))
        $('nav' + mod((at < 0 ? -1 : at) + (e.code === 'ArrowUp' ? -1 : 1), pages.length)).focus()
        e.preventDefault()
      } else if (!screen && e.code === 'Enter' && document.activeElement === document.body) start()
      else if (!screen && e.code === 'KeyR') radio()
      return
    }
    if (mode === 'service' || screen) return
    const code = e.code
    if (['F3', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) e.preventDefault()
    if (code === 'F3') {
      cfg.debug = !cfg.debug
      return
    }
    if (code === 'KeyR' || code === 'KeyN') {
      radio(code === 'KeyN' ? 1 : 0)
      return
    }
    if (code === 'KeyT' && world && !world.fly) {
      releaseLook()
      world.chase = !world.chase
      setView()
      world.chaseYaw = 0
      world.chasePitch = 0.22
      cab?.center()
      toast(world.chase ? 'Chase camera · Drag to orbit · X to center' : 'Driver camera')
      return
    }
    if (code === 'KeyX') {
      if (world) {
        world.chaseYaw = 0
        world.chasePitch = 0.22
      }
      cab?.center()
      return
    }
    if (code === 'KeyG') {
      cfg.fog = cfg.fog === false
      toast(cfg.fog ? 'Fog on' : 'Fog off')
      return
    }
    if (code === 'KeyF' && loaded && world) {
      releaseLook()
      car.keys.clear()
      world.toggleFly()
      setView()
      cab?.center()
      toast(
        world.fly
          ? 'Freecam • WASD • Q/E ↓↑ • RMB Look • Wheel Speed • Shift Boost • F Exit'
          : 'Driving camera'
      )
      return
    }
    if (world?.fly) {
      car.keys.add(code)
      return
    }
    advanceDrive(performance.now())
    car.input(code)
    const p = car.p
    if (code === 'KeyE' && !car.service) {
      if (car.turning) toast('Taking the next turn')
      else toast('Use E when the approach prompt appears')
    }
    if (code === 'KeyC') toast(p.auto ? 'Auto drive   •   ' + p.cruise + ' mph' : 'Manual drive')
    if (code === 'KeyV') toast('Wipers   •   ' + (p.wipers ? 'Auto' : 'Off'))
    if (code === 'KeyH') toast('Headlights   •   ' + (p.lights ? 'On' : 'Off'))
    if (code === 'KeyP') toast(p.parked ? 'Parking   •   P to resume' : 'Returning to the road')
  })
  addEventListener('keyup', (e) => {
    if (car.keys.has(e.code)) advanceDrive(performance.now())
    car.keys.delete(e.code)
  })
  addEventListener('blur', () => {
    physicsTime = performance.now()
    car.keys.clear()
  })
  addEventListener('pagehide', persist)
  document.onvisibilitychange = () => {
    if (document.hidden && mode === 'game') home()
  }
  const glass = $('cab')
  let dragged = 0,
    rightHeld = false,
    captured: number | undefined
  // Intercept the native menu before a captured pointer reaches any HUD controls.
  addEventListener(
    'contextmenu',
    (e) => {
      if (mode !== 'menu') e.preventDefault()
    },
    { capture: true }
  )
  glass.addEventListener(
    'wheel',
    (e) => {
      if (!world?.fly || screen || prompt.active || e.ctrlKey || !e.deltaY) return
      e.preventDefault()
      cfg.camera.speed = Math.max(
        0.5,
        Math.min(170, Math.round(cfg.camera.speed * 10 * Math.pow(1.3, -Math.sign(e.deltaY))) / 10)
      )
      toast('Freecam   ·   ' + cfg.camera.speed.toFixed(1) + ' m/s', 850)
    },
    { passive: false }
  )
  glass.onpointerdown = (e) => {
    if (prompt.active || screen) return
    if (e.button !== 0 && e.button !== 2) return
    rightHeld = e.button === 2
    dragged = 0
    captured = e.pointerId
    glass.setPointerCapture(captured)
    if (world?.fly && e.button === 2 && glass.requestPointerLock) {
      try {
        glass.requestPointerLock()?.catch(() => {})
      } catch {
        /* Pointer capture remains available. */
      }
    }
  }
  const releaseLook = () => {
    rightHeld = false
    if (captured !== undefined && glass.hasPointerCapture(captured)) glass.releasePointerCapture(captured)
    captured = undefined
    if (document.pointerLockElement === glass) document.exitPointerLock()
  }
  addEventListener('blur', releaseLook)
  glass.onpointercancel = releaseLook
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement || !world?.fly || screen || prompt.active || !rightHeld) releaseLook()
  })
  addEventListener('pointerup', releaseLook)
  addEventListener('mouseup', releaseLook)
  glass.onpointerup = (e) => {
    if (
      prompt.active ||
      screen ||
      e.button !== 0 ||
      !cab ||
      world?.fly ||
      world?.chase ||
      dragged > 5 ||
      !cfg.cabin
    )
      return
    const hit = cab.stereoAt(e.clientX, e.clientY)
    if (hit) radio(hit === 'next' ? 1 : 0)
  }
  glass.ondblclick = (e) => {
    if (world?.chase) {
      world.chaseYaw = 0
      world.chasePitch = 0.22
    } else if (!cab?.stereoAt(e.clientX, e.clientY)) cab?.center()
  }
  glass.onpointermove = (e) => {
    if (prompt.active || screen) return
    if (!glass.hasPointerCapture(e.pointerId) && document.pointerLockElement !== glass) {
      showTools()
      glass.style.cursor =
        !world?.fly && !world?.chase && cab?.stereoAt(e.clientX, e.clientY) ? 'pointer' : 'grab'
      return
    }
    dragged += Math.abs(e.movementX) + Math.abs(e.movementY)
    if (world?.fly) {
      world.flight.look(e.movementX, e.movementY, cfg.camera)
      return
    }
    if (world?.chase) {
      world.chaseYaw -= e.movementX * 0.006
      world.chasePitch = Math.max(0.015, Math.min(1.15, world.chasePitch + e.movementY * 0.006))
    } else cab?.drag(e.movementX, e.movementY)
  }
  status()
  // Advance to input edges too, so a press and release between two slow
  // renders is integrated exactly once. Discard long background pauses.
  let uiTime = 0,
    physicsTime = 0
  function advanceDrive(now: number) {
    const elapsed = Math.max(0, Math.min(0.25, (now - physicsTime) / 1000))
    physicsTime = Math.max(physicsTime, now)
    if (loaded && mode === 'game' && !world?.fly && !frozen && !photo && !prompt.active && !car.service)
      car.update(elapsed, cfg)
  }
  function loop(now: number) {
    const raw = (now - last) / 1000,
      dt = Math.min(0.25, Math.max(0, raw))
    last = now
    const p = car.p
    refreshRadio()
    if (mode === 'menu') {
      if (now - uiTime > 41) {
        curtain(now, p.rain > 0.01 ? p.rain : 0)
        uiTime = now
      }
      if (now === uiTime) sound.update(p, 0, cfg.levels, false, cfg.mute, false)
    } else if (world && cab && world.stream(world.fly?.s ?? p.s)) {
      if (!loaded) {
        physicsTime = now
        loaded = true
        $('loading').hidden = true
        if (first) {
          toast('WASD   Drive   ·   C   Cruise   ·   T   Camera   ·   Tab   Settings', 3700)
          first = false
        }
      }
      const sim = frozen || photo || prompt.active ? 0 : dt
      if (sim && (world.fly || mode !== 'game')) forecastStep(p, sim, cfg.dynamic, cfg.rate)
      advanceDrive(now)
      if (mode === 'game') {
        if (world.fly) {
          if (!screen && !prompt.active) world.flight.move(world.fly, car.keys, dt, cfg.camera)
        }
        if (car.service) service()
      }
      const { day, thunder } = lighting(car, world.origin, sim, cfg.fog !== false, world.fly?.s)
      world.render(
        p.s,
        p.u,
        car.heading,
        car.bank,
        cab.orient(prompt.active ? 0 : dt, cfg.cabin, car),
        raw,
        car
      )
      cab.paint(world, car, sound, sim, day, cfg.cabin && !world.chase, cfg.quality.mirrors)
      sound.update(p, cab.phase, cfg.levels, true, cfg.mute, thunder)
      const f = car.next,
        delta = Math.round(f.d - p.s)
      const warning = car.closed && f.kind === 'ford' && delta < 265 && delta > 32
      const hint = warning
        ? 'High water   •   ' + (car.turning ? 'Following detour' : 'Bypass ahead')
        : car.canTurn && f.kind !== 'ford'
          ? 'E   ·   ' + labels[f.kind] + '   /   ' + delta + ' m'
          : ''
      $('hint').hidden = !hint || mode !== 'game' || !!world.fly || !!screen
      if (hint && $('hint').textContent !== hint) $('hint').textContent = hint
      frames++
      total += raw
      $('debug').hidden = !cfg.debug
      if (total > 0.55) {
        const info = world.renderer.info.render
        if (cfg.debug)
          $('debug').textContent =
            (frames / total).toFixed(1) +
            ' FPS  /  ' +
            ((1000 * total) / frames).toFixed(1) +
            ' ms\n' +
            world.active.size +
            ' chunks  /  ' +
            info.calls +
            ' calls\n' +
            info.triangles.toLocaleString('en-US') +
            ' triangles\n' +
            world.renderer.info.memory.geometries +
            ' meshes  /  ' +
            world.renderer.info.memory.textures +
            ' textures\n' +
            Math.round(world.factor * world.q.scale * 100) +
            '% scale  /  ' +
            p.s.toFixed(0) +
            ' m\n' +
            (world.fly ? 'Freecam' : p.auto ? 'Cruise' : p.parked ? 'Parked' : 'Manual') +
            '  /  ' +
            Math.round(p.v * 2.23694) +
            ' mph  /  ' +
            weatherNames[p.forecast] +
            '  /  water ' +
            Math.round(p.pool * 100) +
            '%'
        frames = total = 0
      }
      if (now - savedAt > 5000) {
        persist()
        savedAt = now
      }
    }
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
}
void boot().catch((err) => {
  console.error(err)
  toast('Unable to open the saved journey')
})
