import { cameraDefaults, cameraSettings, type Bookmark } from './freecam'
import { newTrip, type Trip } from './drive'
import { volumes } from './audio'
export const presets = [
  {
    range: 3,
    density: 0.45,
    reflections: 0,
    shadows: 0,
    scale: 0.7,
    detail: 0,
    adaptive: true,
    mirrors: false,
  },
  {
    range: 4,
    density: 0.73,
    reflections: 1,
    shadows: 1,
    scale: 0.88,
    detail: 1,
    adaptive: true,
    mirrors: true,
  },
  { range: 5, density: 0.93, reflections: 2, shadows: 2, scale: 1, detail: 2, adaptive: true, mirrors: true },
  {
    range: 9,
    density: 1.26,
    reflections: 3,
    shadows: 3,
    scale: 1.2,
    detail: 3,
    adaptive: true,
    mirrors: true,
  },
]
export function defaults() {
  return {
    quality: { ...presets[2] },
    camera: cameraDefaults(),
    bookmarks: [] as (Bookmark | null)[],
    levels: { ...volumes },
    mute: false,
    debug: false,
    fog: true,
    dynamic: true,
    rate: 12,
    cabin: true,
    fov: 64,
  }
}
export type Settings = ReturnType<typeof defaults>
type State = { trip: Trip; settings: Settings; stamp: number }
const key = 'oregon.journey.v1'
let db: IDBDatabase | undefined
export async function restore(): Promise<State> {
  let state = { trip: newTrip(), settings: defaults(), stamp: 0 }
  try {
    const fast = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (fast?.stamp) state = fast
  } catch {}
  try {
    const saved = await new Promise<State>((resolve, reject) => {
      const req = indexedDB.open(key, 1)
      req.onupgradeneeded = () => req.result.createObjectStore('travel')
      req.onerror = () => reject(req.error)
      req.onblocked = reject
      req.onsuccess = () => {
        db = req.result
        const rd = db.transaction('travel').objectStore('travel').get('last')
        rd.onerror = reject
        rd.onsuccess = () => resolve(rd.result)
      }
    })
    if (saved?.stamp > state.stamp) state = saved
  } catch {}
  const fallback = defaults()
  state.settings = {
    ...fallback,
    ...state.settings,
    camera: cameraSettings(state.settings.camera),
    bookmarks: Array.isArray(state.settings.bookmarks) ? state.settings.bookmarks.slice(0, 5) : [],
    quality: { ...fallback.quality, ...state.settings.quality },
    levels: { ...fallback.levels, ...state.settings.levels },
  }
  return state
}
export function save(trip: Trip, settings: Settings) {
  const row: State = { trip, settings, stamp: Date.now() }
  let ok = false
  try {
    localStorage.setItem(key, JSON.stringify(row))
    ok = true
  } catch {}
  if (db)
    try {
      const tx = db.transaction('travel', 'readwrite')
      tx.objectStore('travel').put(row, 'last')
      tx.onabort = () => {
        if (!ok) console.warn('Storage unavailable')
      }
      return true
    } catch {}
  return ok
}
