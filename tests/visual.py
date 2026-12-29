"""Optional WebGL smoke test. Run from repo root with Python Playwright and Chromium."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess

from playwright.sync_api import sync_playwright


def saved_state():
    trip = json.loads(subprocess.check_output([
        'node', '--input-type=module', '-e',
        "import {newTrip} from './src/drive.ts'; console.log(JSON.stringify(newTrip(1970,16,1)))"
    ]))
    trip['auto'] = False
    quality = dict(range=3, density=.45, reflections=2, shadows=0, scale=1,
                   detail=2, adaptive=False, mirrors=False)
    return dict(trip=trip, settings=dict(mute=True, rate=0, dynamic=False,
                                       debug=True, quality=quality), stamp=1)


def capture(browser, html, output):
    page = browser.new_page(viewport=dict(width=800, height=450))
    page.set_default_timeout(120000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.add_init_script('localStorage.setItem("oregon.journey.v1", JSON.stringify('
                         + json.dumps(saved_state()) + '))')

    # Only the standalone document is supplied. No server or external assets.
    def offline(route):
        if route.request.resource_type == 'document':
            route.fulfill(path=html, content_type='text/html')
        else:
            route.abort()

    page.route('**/*', offline)
    page.goto('http://localhost/Oregon.html')
    page.click('#nav0')
    page.wait_for_function('document.querySelector("#debug").innerText.includes("6 chunks")')
    print(page.evaluate("""() => {
      const gl = document.querySelector('#world').getContext('webgl2')
      return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
    }"""))

    def frames(count):
        return page.evaluate("""async n => {
          const samples = []
          for (let i=0; i<=n; i++){
            await new Promise(requestAnimationFrame)
            samples.push(performance.now())
          }
          return [(samples[n]-samples[0])/n, performance.memory.usedJSHeapSize,
                  document.querySelector('#debug').innerText]
        }""", count)

    def shot(name):
        page.screenshot(path=output / (name + '.png'),
                        style='#tools,#toast,#debug,#hint {display:none!important}')
        assert page.evaluate("document.querySelector('#world').getContext('webgl2').getError()") == 0

    frames(5)
    ms, heap, debug = frames(10)
    print(f'{ms:.1f} ms, {1000/ms:.3f} FPS, JS heap {heap} bytes')
    print(debug)
    shot('cab')
    page.keyboard.press('f')
    frames(2)
    shot('free')
    assert errors == [], errors


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--html', type=Path, default=Path('Oregon.html'))
    parser.add_argument('--out', type=Path, default=Path('dist/visual'))
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which('chromium'), args=[
            '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
            '--enable-precise-memory-info', '--disable-dev-shm-usage'
        ])
        capture(browser, args.html.resolve(), args.out)
        browser.close()
