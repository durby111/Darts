"""Exercise real V2/V4 workers and update checks against an isolated HTTP server."""
import asyncio, functools, http.server, os, threading
from pathlib import Path
from playwright.async_api import async_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
class Server(http.server.ThreadingHTTPServer): request_queue_size=128
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*_):pass
async def run(base):
 async with async_playwright() as p:
  browser=await p.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  for version,path,prefix in [('V2','/v2/dev/','blakeout-public-v2-release-'),('V4','/v4/','blakeout-next-release-')]:
   ctx=await browser.new_context(viewport={'width':820,'height':1180})
   await ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
   tab=await ctx.new_page()
   await tab.goto(base+path);await expect(tab.locator('#startupNotice')).to_be_hidden(timeout=15000)
   await tab.wait_for_function("""()=>!!navigator.serviceWorker.controller""",timeout=30000)
   assert await tab.evaluate("(async prefix=>(await caches.keys()).some(k=>k.startsWith(prefix)))(%r)"%prefix)
   if version=='V4':await tab.locator('#settingsBtnSetup').click()
   await tab.locator('#updateAppBtn').click();await expect(tab.locator('#updateStatus')).to_contain_text('is up to date')
   await ctx.set_offline(True)
   await tab.locator('#updateAppBtn').click();await expect(tab.locator('#updateStatus')).to_contain_text('Could not check',timeout=15000)
   await tab.reload();await expect(tab.locator('#startupNotice')).to_be_hidden(timeout=15000)
   if version=='V4':await tab.locator('#settingsBtnSetup').click()
   await expect(tab.locator('#updateAppBtn')).to_be_visible()
   await tab.locator('#updateAppBtn').click();await expect(tab.locator('#updateStatus')).to_contain_text('Could not check',timeout=15000)
   print('PASS',version,'real scoped worker precache, online check, offline check, offline reload',flush=True)
   await ctx.close()
  await browser.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as server:
 threading.Thread(target=server.serve_forever,daemon=True).start()
 try:asyncio.run(run(f'http://127.0.0.1:{server.server_port}'))
 finally:server.shutdown()
