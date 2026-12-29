import { hints, parse, type Command } from './commands'

export function commandPrompt(run: (cmd: Command, value: number) => void) {
  const form = document.createElement('form')
  form.id = 'command'
  form.hidden = true
  form.innerHTML =
    '<output aria-live="polite"></output><input aria-label="Command" maxlength="80" spellcheck="false" autocomplete="off">'
  document.body.append(form)
  const input = form.querySelector('input')!,
    output = form.querySelector('output')!
  const history: string[] = []
  let index = 0,
    draft = ''
  function show(text: string) {
    input.value = text
    output.textContent = hints(text).text
  }
  input.oninput = () => {
    if (input.value === '//') input.value = '/'
    output.textContent = hints(input.value).text
  }
  input.onblur = () => {
    if (!form.hidden && document.hasFocus()) input.focus()
  }
  function close() {
    form.hidden = true
    input.blur()
  }
  form.onsubmit = (e) => {
    e.preventDefault()
    try {
      const { name, n } = parse(input.value)
      if (name === 'help') {
        show('/')
        return
      }
      run(name, n)
      history.push(input.value.trim())
      if (history.length > 64) history.shift()
      close()
    } catch (error) {
      if (!(error instanceof Error)) throw error
      output.textContent = error.message
    }
  }
  return {
    get active() {
      return !form.hidden
    },
    close,
    open() {
      form.hidden = false
      index = history.length
      draft = '/'
      show(draft)
      input.focus()
    },
    key(e: KeyboardEvent) {
      if (e.code === 'Escape' || e.code === 'Backquote') close()
      else if (e.code === 'Tab') {
        const { choices } = hints(input.value)
        if (choices.length) show(choices[0] + (choices[0].includes(' ') ? '' : ' '))
      } else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
        if (index === history.length) draft = input.value
        index = Math.max(0, Math.min(history.length, index + (e.code === 'ArrowUp' ? -1 : 1)))
        show(history[index] ?? draft)
      } else return
      e.preventDefault()
    },
  }
}
