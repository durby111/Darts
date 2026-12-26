import asyncio, functools, threading, os
from pathlib import Path
from scoring_account import Server,Quiet
from playwright.async_api import async_playwright,expect
async def test(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
  p=await b.new_page(viewport={'width':768,'height':1024});await p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort());await p.goto(base+'/v3/');await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
  await p.locator('[data-do="nav:Settings"]').click();btn=p.locator('[data-do="toggleFull"]');await expect(btn).to_have_text('Full screen');await btn.click();await expect(btn).to_have_text('Exit full screen');assert await p.evaluate('document.fullscreenElement===document.documentElement');await btn.click();await expect(btn).to_have_text('Full screen')
  await p.locator('[data-do="nav:Play"]').first.click();await p.locator('[data-do="setup:minnesota"]').click();await p.locator('[data-do="start"]').click();await p.locator('[data-do="pause"]').first.click();await expect(btn).to_be_visible();await p.evaluate('() => {document.documentElement.requestFullscreen=()=>Promise.reject(new Error())}');await btn.click();await expect(p.locator('#toast')).to_contain_text('did not allow');await p.locator('[data-do="close"]').filter(has_text="Resume").click();await expect(p.locator('.duel')).to_be_visible();await b.close();print('PASS: settings fullscreen enter/exit; match menu rejection resumes existing game')
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=Path(__file__).resolve().parents[1])) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try: asyncio.run(test(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
