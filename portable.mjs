import { readFileSync as read, writeFileSync as write } from 'node:fs'
let html = read('dist/index.html', 'utf8')
const asset = (url) => read('dist/' + url, 'utf8')
html = html.replace(
  /<link rel="stylesheet"[^>]+href="([^"]+)"[^>]*>/g,
  (_, url) => '<style>' + asset(url) + '</style>'
)
html = html.replace(
  /<script type="module"[^>]+src="([^"]+)"[^>]*><\/script>/g,
  (_, url) => '<script type="module">' + asset(url).replace(/<\/script/gi, '<\\/script') + '</script>'
)
const notices = ['THREE-LICENSE.txt', 'src/art/manrope-LICENSE.txt', 'src/art/cormorant-garamond-LICENSE.txt']
html = html.replace(
  '</body>',
  () =>
    '<section hidden id="licenses"><pre>' +
    notices
      .map((f) => read(f, 'utf8'))
      .join('\n\n')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;') +
    '</pre></section></body>'
)
write('Oregon.html', html)
