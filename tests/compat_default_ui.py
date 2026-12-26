"""Default navigation remains accessible to older/unsupported browsers."""
import asyncio,functools,os,threading
from pathlib import Path
from scoring_account import Server,Quiet
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
OUT=Path(os.environ.get('BLAKEOUT_FULLSCREEN_OUTPUT','/tmp'))
async def case(b,base,mode):
 c=await b.new_context(viewport={'width':390,'height':844},service_workers='block',java_script_enabled=mode not in ('root-nojs','v3-nojs'),reduced_motion='reduce')
 async def route(r):
  if not r.request.url.startswith(base):return await r.abort()
  if mode=='failure' and '/v3/app.mjs?' in r.request.url:return await r.abort()
  return await r.continue_()
 await c.route('**/*',route)
 if mode=='older-api':
  await c.add_init_script("Array.from=undefined;window.URLSearchParams=undefined;window.URL=undefined;")
 p=await c.new_page()
 if mode=='denied-fullscreen':
  await c.add_init_script("Object.defineProperty(Element.prototype,'requestFullscreen',{value:function(){return Promise.reject(new Error('Denied by browser'))}})")
 if mode=='root-nojs':
  await p.goto(base+'/')
  link=p.get_by_role('link',name='Open the simple scorer for older tablets')
  await expect(link).to_be_visible()
  await p.screenshot(path=str(OUT/'compat-root-nojs.png'))
  await link.click();await p.wait_for_url(base+'/compat/')
  await expect(p.locator('#boot')).to_contain_text('JavaScript or required app code')
 elif mode=='v3-nojs':
  await p.goto(base+'/v3/')
  link=p.locator('#startupNotice').get_by_role('link',name='Open the simple scorer')
  await expect(link).to_be_visible()
  await p.screenshot(path=str(OUT/'compat-v3-nojs.png'))
  await link.click();await p.wait_for_url(base+'/compat/')
  await expect(p.locator('#boot')).to_contain_text('JavaScript or required app code')
 elif mode in ('older-api','failure'):
  await p.goto(base+'/');await p.wait_for_url(base+'/v3/')
  await expect(p.locator('#startupNotice')).to_have_attribute('data-startup-state','unsupported' if mode=='older-api' else 'failed',timeout=15000)
  link=p.locator('#startupNotice').get_by_role('link',name='Open the simple scorer')
  await expect(link).to_be_visible()
  await p.screenshot(path=str(OUT/f'compat-{mode}.png'))
  await link.click();await p.wait_for_url(base+'/compat/')
  await p.locator('#start').click()
  await expect(p.locator('#play')).to_be_visible()
  await p.locator('#score').fill('60');await p.locator('#submit').click()
  await expect(p.locator('#scores')).to_contain_text('441')
  await p.screenshot(path=str(OUT/f'compat-{mode}-scoring.png'))
 else:
  await p.goto(base+'/');await p.wait_for_url(base+'/v3/')
  await expect(p.locator('#startupNotice')).to_be_hidden(timeout=15000)
  await p.locator('[data-do="setup:501"]').click();await p.locator('[data-do="start"]').click()
  await p.locator('[data-do="key:6"]').click()
  await p.locator('[data-blake-fullscreen]').click()
  await expect(p.locator('#blakeFullscreenStatus')).to_contain_text('did not allow full screen')
  await expect(p.locator('[data-blake-fullscreen]')).to_have_attribute('aria-pressed','false')
  await p.locator('[data-do="key:0"]').click();await p.locator('[data-do="enter"]').click()
  await expect(p.locator('.scoreboard .score strong').first).to_have_text('441')
 print('PASS',mode,'root/V3 recovery and usable scoring or truthful JavaScript-required message',flush=True)
 await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  for m in ['root-nojs','v3-nojs','older-api','failure','denied-fullscreen']:await case(b,base,m)
  await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
