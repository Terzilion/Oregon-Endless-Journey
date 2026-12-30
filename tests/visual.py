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


def drive(page, frames, shot):
    def trip():
        return page.evaluate("""() => {
            window.dispatchEvent(new PageTransitionEvent("pagehide"))
            return JSON.parse(localStorage.getItem('oregon.journey.v1')).trip
        }""")

    keyboard = page.keyboard

    def command(line):
        keyboard.press('Backquote')
        page.locator('#command input').fill(line)
        keyboard.press('Enter')
        assert page.locator('#command').is_hidden(), line

    frames(2)
    start = trip()
    assert not start['auto'] and start['s'] == 0 and start['rpm'] > 0
    keyboard.down('w')
    keyboard.down('a')
    frames(6)
    keyboard.up('a')
    keyboard.up('w')
    moved = trip()
    print('Manual drive', moved['s'], moved['v'], moved['offset'])
    assert moved['v'] > 0 and moved['offset'] < 0 and not moved['auto']
    keyboard.press('c')
    frames(2)
    assert trip()['auto']
    keyboard.down('s')
    frames(3)
    braking = trip()
    keyboard.up('s')
    assert not braking['auto']
    keyboard.press('p')
    frames(6)
    assert trip()['parked'] and trip()['v'] == 0
    keyboard.press('p')
    keyboard.press('t')
    frames(3)
    shot('chase')
    keyboard.press('f')
    frames(2)
    page.mouse.move(160, 90)
    page.mouse.down(button='right')
    page.wait_for_timeout(400)
    print('Pointer lock', page.evaluate('document.pointerLockElement?.id'))
    keyboard.press('Tab')
    page.mouse.up(button='right')
    assert page.evaluate('!document.pointerLockElement')
    keyboard.press('Escape')
    keyboard.press('f')
    page.wait_for_function('document.querySelector("#debug").innerText.includes("6 chunks")')
    parked_station = trip()['s']
    command('/goto 1')
    page.wait_for_function('document.querySelector("#debug").innerText.includes("7 chunks")')
    command('/bookmark 2')
    bookmarks = page.evaluate('JSON.parse(localStorage.getItem("oregon.journey.v1")).settings.bookmarks')
    assert bookmarks[1]['s'] == bookmarks[0]['s'] == 9216
    keyboard.press('f')
    page.wait_for_function('document.querySelector("#debug").innerText.includes("6 chunks")')
    assert trip()['s'] == parked_station
    print('Returned from 9216 m to', parked_station)
    keyboard.press('t')
    frames(3)
    assert not trip()['auto']
    keyboard.press('Backquote')
    keyboard.type('wasdctp')
    frames(1)
    assert page.locator('#command input').input_value().endswith('wasdctp')
    keyboard.press('Escape')
    assert not trip()['auto'] and not trip()['parked']
    shot('return')
    keyboard.press('Tab')
    page.locator('#mirrors').evaluate('(m) => m.click()')
    keyboard.press('Escape')
    command('/time 23')
    command('/weather heavy-rain')
    frames(4)
    assert trip()['time'] == 23 and trip()['forecast'] == 2
    shot('night-cab')
    command('/reset')
    assert trip()['time'] == 16 and trip()['forecast'] == 1
    print('Drive, braking, park, chase, Freecam and console passed')


def capture(browser, html, output, controls=False):
    state = saved_state()
    if controls:
        # Resume a legacy cruise save. The driver must have control immediately.
        state['trip']['auto'] = True
        state['trip'].pop('rpm')
        state['settings']['bookmarks'] = [dict(seed=1970, s=9216, x=0, y=225, yaw=0, pitch=-.8, fov=64)]
        state['settings']['quality'].update(reflections=0, scale=.6)
    size = (400, 225) if controls else (800, 450)
    page = browser.new_page(viewport=dict(width=size[0], height=size[1]))
    page.set_default_timeout(120000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.add_init_script('localStorage.setItem("oregon.journey.v1", JSON.stringify('
                         + json.dumps(state) + '))')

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

    assert not errors, errors
    if controls:
        drive(page, frames, shot)
        assert not errors, errors
        return

    frames(5)
    ms, heap, debug = frames(10)
    print(f'{ms:.1f} ms, {1000/ms:.3f} FPS, JS heap {heap} bytes')
    print(debug)
    shot('cab')
    page.keyboard.press('f')
    frames(2)
    shot('free')
    assert errors == [], errors


def scene_checks(browser, output):
    # This mode runs the actual modules via the Vite development server.
    # Standalone tests above have no server or external resource dependencies.
    page = browser.new_page(viewport=dict(width=800, height=450))
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.route('**/sample.html', lambda route: route.fulfill(
        body='<body style="margin:0"><canvas></canvas></body>', content_type='text/html'))
    page.goto('http://127.0.0.1:5173/sample.html')
    source = Path(__file__).with_name('scenes.js').read_text()
    draw = page.evaluate_handle('() => (' + source + ')()')
    # Seed, station, lateral offset/orbit, height/pitch, yaw, pitch, hour, weather, optional preset.
    jobs = [
        ('wagon', [1970, 0, 2.52, .144, 0, None, 13, 5]),
        ('wetcar', [1970, 0, .53, .144, 0, None, 16, 2]),
        ('dark', [1970, 0, 2.52, .144, 0, None, 23, 2]),
        ('coffeeshop', [1970, 267, 7, 1.66, -.65, -.06, 11, 5]),
        ('fuel', [1970, 896, 8, 1.47, -.74, -.08, 17, 5]),
        ('house', [1970, 874, -10, 2, 1.3, -.094, 12, 5]),
        ('bridge', [1970, 1526, 6, .45, -1.7, -.066, 12, 5]),
        ('above', [1970, 1506, 4, 16, -.58, -.52, 12, 5]),
        ('lake', [1970, 2207, -6, 3, 1.56, -.11, 14, 5]),
        ('picnic', [1970, 2196, 9, 2, -.92, -.13, 13, 5]),
        ('hill', [23, 4050, 0, .24, 0, None, 14, 5, 1]),
        ('rebase', [1, 9216, 0, .24, 0, None, 19, 1, 2]),
        ('ultra', [1970, 905, 0, .24, 0, None, 20, 2, 3]),
        ('range', [1970, 275, 0, .24, 0, None, 15, 5, 4]),
        ('low', [1970, 0, 0, .24, 0, None, 14, 5, 0]),
    ]
    print('scene [seed, station, chunks, origin, calls, geometries, heap MiB, WebGL error]')
    for name, args in jobs:
        if name == 'hill':
            page.set_viewport_size(dict(width=400, height=225))
        result = draw.evaluate('(draw, args) => draw(...args)', args)
        print(name, result, flush=True)
        assert not errors, errors
        assert result[-1] == 0
        if name == 'range':
            assert result[2] == 40
        page.screenshot(path=output / (name + '.png'))
    assert not errors, errors


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--html', type=Path, default=Path('Oregon.html'))
    parser.add_argument('--out', type=Path, default=Path('dist/visual'))
    parser.add_argument('--mesa', action='store_true', help='Use ANGLE with EGL instead of Vulkan SwiftShader')
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument('--scenes', action='store_true', help='Check procedural sites via Vite on port 5173')
    modes.add_argument('--drive', action='store_true', help='Exercise keyboard and camera controls')
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        renderer = (['--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=gl-egl']
                    if args.mesa else ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
        browser = pw.chromium.launch(executable_path=shutil.which('chromium'), args=renderer + [
            '--enable-precise-memory-info', '--disable-dev-shm-usage'
        ])
        if args.scenes:
            scene_checks(browser, args.out)
        else:
            capture(browser, args.html.resolve(), args.out, args.drive)
        browser.close()
