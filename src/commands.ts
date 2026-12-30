import { weatherNames } from './drive.ts'

const weather = weatherNames.map((name) => name.toLowerCase().replaceAll(' ', '-'))
const toggle = ['on', 'off']
const slots = ['1', '2', '3', '4', '5']
const commands = {
  help: [],
  weather,
  time: ['0–23.99 hours'],
  fog: toggle,
  speed: ['15–68 mph'],
  freeze: toggle,
  hud: toggle,
  photo: toggle,
  bookmark: slots,
  goto: slots,
  orbit: ['off', '2–100 m'],
  lightning: [],
  reset: [],
}
export type Command = keyof typeof commands
const names = Object.keys(commands) as Command[]
function usage(name: Command) {
  const values = commands[name]
  return '/' + name + (values.length ? ' ' + values.join(' | ') : '')
}
export function hints(line: string) {
  const q = line.trimStart().toLowerCase()
  const name = names.find((n) => q.startsWith('/' + n + ' '))
  if (name) {
    const choices = commands[name]
      .filter((v) => !v.includes('–'))
      .map((v) => '/' + name + ' ' + v)
      .filter((v) => v.startsWith(q))
    return { text: usage(name), choices }
  }
  const choices = names.map((n) => '/' + n).filter((v) => v.startsWith(q))
  return { text: choices.join('  ') || 'Unknown command · /help', choices }
}
export function parse(line: string) {
  const [word, value, ...extra] = line.trim().toLowerCase().split(/\s+/)
  const name = names.find((n) => '/' + n === word)
  if (!name) throw Error('Unknown command · /help')
  const invalid = () => {
    throw Error(usage(name))
  }
  if (extra.length) invalid()
  let n = 0
  if (name === 'time' || name === 'speed' || name === 'orbit') {
    if (name === 'orbit' && value === 'off') return { name, n }
    n = Number(value)
    if (!/^\d+(\.\d+)?$/.test(value) || !Number.isFinite(n)) invalid()
    if (name === 'time' ? n >= 24 : name === 'speed' ? n < 15 || n > 68 : n < 2 || n > 100) invalid()
  } else if (commands[name].length) {
    const index = (commands[name] as string[]).indexOf(value)
    if (index < 0) invalid()
    n = name === 'hud' || name === 'fog' || name === 'freeze' || name === 'photo' ? 1 - index : index
  } else if (value !== undefined) invalid()
  return { name, n }
}
