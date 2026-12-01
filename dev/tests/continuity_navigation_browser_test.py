"""Synthetic DEV browser continuity smoke; no accounts or external writes."""
import functools
import os
import shutil
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[2]
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*_): pass

with ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(ROOT))) as srv:
    threading.Thread(target=srv.serve_forever,daemon=True).start()
    origin=f'http://127.0.0.1:{srv.server_port}'
    with sync_playwright() as pw, pw.chromium.launch(executable_path=os.getenv('BLAKE_CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox']) as browser:
        for width,height,touch in [(390,844,True),(1366,900,False)]:
            ctx=browser.new_context(viewport={'width':width,'height':height},has_touch=touch,is_mobile=touch,service_workers='block')
            ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
            page=ctx.new_page()
            page.goto(origin+'/dev/')
            home=page.locator('.dev-app-nav:not(.dev-game-nav)')
            expect(home.get_by_role('link',name='Tournaments')).to_have_attribute('href',origin+'/dev/local/brackets/')
            expect(home.get_by_role('link',name='Scoring')).to_have_attribute('aria-current','page')
            expect(home.get_by_role('link',name='Players & Records')).to_have_attribute('href',origin+'/dev/accounts/')
            page.locator('#settingsBtnSetup').click()
            modal=page.locator('#settingsModal')
            expect(modal.get_by_text('App theme',exact=True)).to_be_visible()
            expect(modal.get_by_text('Scoreboard layout',exact=True)).to_be_visible()
            expect(modal.get_by_label('Menu layout')).to_be_attached()
            assert modal.evaluate("""m=>{const box=m.querySelector('.modal-content'),btn=m.querySelector('#settingsCloseBtn');return box.lastElementChild===btn && getComputedStyle(btn).position==='sticky';}""")
            page.locator('#themePicker [data-theme-choice="neon"]').click()
            expect(page.locator('#settingsCloseBtn')).to_have_text('Done')
            page.locator('#settingsCloseBtn').click()
            expect(modal).to_be_hidden()
            home.get_by_role('link',name='Tournaments').click()
            expect(page.get_by_role('heading',name='Doubles tournaments')).to_be_visible()
            expect(page.get_by_role('navigation',name='Main navigation').get_by_role('link',name='Tournaments')).to_have_attribute('aria-current','page')
            page.get_by_role('link',name='Try a sample tournament').click()
            expect(page.get_by_role('heading',name='Doubles tournaments')).to_be_visible()
            assert page.locator('#previewContent').evaluate("el=>el.firstElementChild.matches('header.platform-header') && el.children[1].id==='previewTools'")
            expect(page.get_by_text('Practice data only. Nothing is saved or sent.')).to_be_visible()
            expect(page.get_by_text('Sample tools',exact=True)).to_be_visible()
            expect(page.get_by_role('link',name='Open device-local tournaments')).to_be_hidden()
            page.get_by_text('Sample tools',exact=True).click()
            expect(page.get_by_role('link',name='Open device-local tournaments')).to_be_visible()
            page.get_by_role('navigation',name='Main navigation').get_by_role('link',name='Back to scoring (leave preview)').click()
            expect(home.get_by_role('link',name='Tournaments')).to_be_visible()
            page.locator('#gameTypeGrid [data-game-value="301"]').click()
            page.locator('#startGameBtn').click()
            expect(page.locator('#gameScreen')).to_be_visible()
            page.locator('#menuBtn').click()
            expect(page.locator('.dev-game-nav').get_by_role('link',name='Tournaments')).to_have_attribute('href',origin+'/dev/local/brackets/')
            page.locator('#gameMenuVisualBtn').click()
            expect(modal).to_be_visible()
            page.locator('#settingsCloseBtn').click()
            expect(modal).to_be_hidden()
            expect(page.locator('#gameScreen')).to_be_visible()
            print(f'PASS {width}x{height}: Scoring → Customize → Tournaments → safe sample → Scoring → in-game Customize',flush=True)
            ctx.close()
    srv.shutdown()
