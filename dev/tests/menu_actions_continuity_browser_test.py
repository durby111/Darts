"""DEV guest scoring: all menu styles use the same safe cancel and recovery."""
import functools
import os
import shutil
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


ROOT = Path(__file__).resolve().parents[2]
STYLES = ('current', 'astra62', 'fable52', 'neon', 'neon-revamp')
with ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT))) as server:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_port}'
    executable = os.environ.get('BLAKE_CHROMIUM') or shutil.which('chromium')
    with sync_playwright() as pw, pw.chromium.launch(executable_path=executable, args=['--no-sandbox']) as browser:
        for width, height, touch in [(360, 800, True), (1366, 900, False)]:
            for style in STYLES:
                ctx = browser.new_context(viewport={'width':width,'height':height}, is_mobile=touch, has_touch=touch, service_workers='block')
                ctx.route('**/*', lambda route: route.continue_() if route.request.url.startswith(origin + '/') else route.abort())
                ctx.add_init_script(f"""if (!sessionStorage.getItem('menu-actions-test')) {{
                    sessionStorage.setItem('menu-actions-test', '1');
                    localStorage.setItem('blakeout_dev_menu_style_v1', '{style}');
                    localStorage.setItem('blakeout_active_game', 'prod-sentinel');
                }}""")
                page = ctx.new_page()
                page.goto(origin + '/dev/')

                def press(selector):
                    target = page.locator(selector)
                    target.tap() if touch else target.click()

                press('#gameTypeGrid [data-game-value="301"]')
                press('#startGameBtn')
                press('[data-digit="6"]')
                press('[data-digit="0"]')
                press('#x01EnterBtn')
                expect(page.locator('#homeScore')).to_have_text('241')
                press('#menuBtn')
                press('#gameMenuExitBtn')
                dialog = page.get_by_role('dialog', name='Cancel this game?')
                expect(dialog).to_be_visible()
                dialog.get_by_role('button', name='Keep Playing', exact=True).click()
                expect(page.locator('#gameScreen')).to_be_visible()
                expect(page.locator('#homeScore')).to_have_text('241')
                page.reload()
                expect(page.locator('#resumeGameBtn')).to_be_visible()
                press('#resumeGameBtn')
                expect(page.locator('#homeScore')).to_have_text('241')
                press('#menuBtn')
                press('#gameMenuExitBtn')
                dialog.get_by_role('button', name='Cancel Game', exact=True).click()
                expect(page.locator('#setupScreen')).to_be_visible()
                expect(page.locator('#resumeGameBtn')).to_be_hidden()
                page.reload()
                expect(page.locator('#resumeGameBtn')).to_be_hidden()
                assert page.evaluate("localStorage.getItem('blakeout_active_game')") == 'prod-sentinel'
                print(f'PASS {width} {style}: decline + reload keeps 241; confirm + reload cannot resume', flush=True)
                ctx.close()
