"""Use a synthetic legacy root worker and real retirement landing on a local origin.
No production calls or data. Verify neighboring scopes and saved data survive."""
import asyncio, functools, http.server, os, threading
from pathlib import Path
from playwright.async_api import async_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*_): pass
    def do_GET(self):
        if self.path=='/legacy-worker.js':
            body=b"self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));"
            self.send_response(200);self.send_header('Content-Type','text/javascript');self.send_header('Service-Worker-Allowed','/');self.end_headers();self.wfile.write(body);return
        return super().do_GET()
async def run(base):
 async with async_playwright() as p:
  browser=await p.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  ctx=await browser.new_context()
  await ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
  tab=await ctx.new_page();await tab.goto(base+'/guides/')
  await tab.evaluate("""async()=> {
   localStorage.setItem('blakeout_active_game','synthetic V1 saved game');
   localStorage.setItem('blake_public_v2_dev_active_game','synthetic V2 saved game');
   await caches.open('blakeout-v84-synthetic');
   await caches.open('blakeout-public-v2-synthetic');
   await navigator.serviceWorker.register('/legacy-worker.js',{scope:'/'});
   await navigator.serviceWorker.register('/legacy-worker.js',{scope:'/v2/dev/'});
  }""")
  await tab.wait_for_function("""async()=> (await navigator.serviceWorker.getRegistrations()).filter(r=>r.active).length===2""")
  await tab.goto(base+'/')
  await tab.wait_for_url(base+'/v3/');await expect(tab.locator('#startupNotice')).to_be_hidden(timeout=15000)
  await tab.wait_for_function("""async()=> (await navigator.serviceWorker.getRegistrations()).every(r=>r.scope!==location.origin+'/')""")
  assert await tab.evaluate("""async()=> (await navigator.serviceWorker.getRegistrations()).some(r=>r.scope===location.origin+'/v2/dev/')""")
  assert await tab.evaluate("localStorage.getItem('blakeout_active_game')")=='synthetic V1 saved game'
  assert await tab.evaluate("localStorage.getItem('blake_public_v2_dev_active_game')")=='synthetic V2 saved game'
  assert set(await tab.evaluate('caches.keys()'))=={'blakeout-v84-synthetic','blakeout-public-v2-synthetic'}
  await tab.goto(base+'/?choose=1');await expect(tab.get_by_role('heading',name='Choose your scorer')).to_be_visible()
  for href in ['/v2/dev/','/v3/','/v4/']:
   assert await tab.locator(f'a.card[href="{href}"]').count()==1
  print('PASS: retired root worker removed; sibling worker, both caches and old saves preserved')
  await browser.close()
with http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=ROOT)) as server:
 threading.Thread(target=server.serve_forever,daemon=True).start()
 try:asyncio.run(run(f'http://127.0.0.1:{server.server_port}'))
 finally:server.shutdown()
