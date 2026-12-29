const lines = {
  continue: 'M8 4 20 12 8 20Z',
  pause: 'M8 5v14M16 5v14',
  next: 'M5 5l11 7-11 7ZM19 5v14',
  previous: 'M19 5 8 12l11 7ZM5 5v14',
  new: 'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18M9 15l1-5 5-1-1 5Z',
  settings:
    'M9 5V3h6v2l2 1 2-1 3 5-2 1v2l2 1-3 5-2-1-2 1v2H9v-2l-2-1-2 1-3-5 2-1v-2l-2-1 3-5 2 1Zm6 7a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
  graphics: 'M4 4h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V6q0-2 2-2M9 21h6m-3 0v-3',
  audio: 'M3 10v4m4-8v12M12 3v18m5-15v12m4-9v6',
  arrow: 'M3 12h17m-6-6 6 6-6 6',
  back: 'M21 12H4m6-6-6 6 6 6',
  sound: 'M3 9h4l5-4v14l-5-4H3Zm13 0q3 3 0 6m3-9q5 6 0 12',
  mute: 'M3 9h4l5-4v14l-5-4H3Zm13 0 6 6m0-6-6 6',
  full: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  exit: 'M9 3v6H3m18 0h-6V3m0 18v-6h6M3 15h6v6',
  weather: 'M6 15a4.5 4.5 0 0 1-.2-9A6.2 6.2 0 0 1 17.7 8a3.6 3.6 0 1 1 .3 7Zm2 3-1 2m6-2-1 2m6-2-1 2',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4',
  clock: 'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18 M12 7v5l3 2',
  close: 'M5 5l14 14m0-14L5 19',
  fuel: 'M3 21h12m-10 0V4h9v17M6 10h7m1 3c7 0 0 6 5 6s0-12 0-12l-2-2',
  coffee: 'M3 9h14v5a7 6 0 0 1-14 0Zm14 1h2a3 3 0 0 1-1 6h-1M7 6q2-1 0-4m6 4q2-1 0-4',
  rest: 'M4 21h16M9 21V3h4a5 5 0 0 1 0 10H9',
  ford: 'M12 3 2 20h20ZM12 10v4m0 3v.1',
}
export type Icon = keyof typeof lines
export function icon(name: Icon) {
  return (
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    lines[name] +
    '"/></svg>'
  )
}
export const crest = `<svg class="crest" width="216" height="64" viewBox="0 0 216 64" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
<defs><g id="fir" stroke-width=".75" fill="currentColor">
<path d="M0 0l-2 8 1.5-1-3 6 2-1-4 6 3.4-1.5-4.4 6 4-1.5-5.3 7 6.8-2.8v5h2v-5l6.5 3-5.2-7.5L6 22l-4.4-6 3.7 1.7L1 11l2.2 1L.5 6 2 7Z"/></g></defs>
<circle cx="109" cy="33" r="26" stroke-dasharray="81 84" transform="rotate(181 109 33)" opacity=".55"/>
<path stroke-width="1.4" d="M20 53l24-5 10 1 18-12 7 2 9-9 5 1 14-17 8 10 6 3 7 9 7-5 22 15 9-2 29 9M65 49l14-10 5 3 9-11 5-2 9-15-5 15 6-3 10 10-3-8 9 7 5 6 6-10 2 7 9 8"/>
<path d="M66 54l15-6 13-9 8-10-4 10-7 6 14-8 6 1 10 8 7-2 11 7 21 3M41 56l35-2 21-7 8-1 12 3 21 4 27 3M70 58h69" opacity=".8"/>
<use href="#fir" transform="translate(52 25) scale(1.02)"/><use href="#fir" transform="translate(41 35) scale(.66)"/><use href="#fir" transform="translate(62 38) scale(.61)"/><use href="#fir" transform="translate(162 22) scale(1.13)"/><use href="#fir" transform="translate(175 34) scale(.74)"/><use href="#fir" transform="translate(151 36) scale(.69)"/>
<path d="M71 21q4 0 5 3 1-4 5-4m-19-4q3 0 4 2 1-3 4-3m68 0q3 0 4 2 1-3 4-3"/>
</svg>`
