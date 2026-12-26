import asyncio, functools, threading, os, json
from pathlib import Path
from urllib.parse import urlparse
import sys
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'tests'))
from scoring_account import Server,Quiet
from playwright.async_api import async_playwright, expect
async def test(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  registry=json.loads((root/'release-registry.json').read_text())
  for version in registry['versions']:
   if version['status']!='active': continue
   ctx=await b.new_context(viewport={'width':820,'height':1180},service_workers='block')
   state={'kind':'same'}
   async def route(r):
    if not r.request.url.startswith(base): return await r.abort()
    if 'release-registry.json?' in r.request.url:
     if state['kind']=='offline':return await r.abort()
     data=json.loads(json.dumps(registry))
     item=next(v for v in data['versions'] if v['id']==version['id'])
     if state['kind']=='new':item['build']='f'*16
     if state['kind']=='retired':item['status']='retired'
     return await r.fulfill(json=data)
    if state['kind']=='new' and urlparse(r.request.url).path==version['path']:
     html=(root/version['path'].strip('/')/'index.html').read_text().replace(version['build'],'f'*16)
     return await r.fulfill(content_type='text/html',body=html)
    return await r.continue_()
   await ctx.route('**/*',route)
   p=await ctx.new_page();await p.goto(base+version['path']);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=15000)
   assert await p.locator('[aria-label="BlakeOut version"]').count()==1
   assert 'V1' not in await p.locator('[aria-label="BlakeOut version"]').inner_text()
   if version['id']=='V3':await p.locator('[data-do="nav:Settings"]').click()
   elif version['id']=='V4':await p.locator('#settingsBtnSetup').click()
   btn=p.locator('#updateAppBtn');status=p.locator('#updateStatus')
   await expect(btn).to_be_visible(timeout=3000)
   await btn.click();await expect(status).to_contain_text('is up to date')
   state['kind']='offline';await btn.click();await expect(status).to_contain_text('Could not check')
   state['kind']='new';await btn.click();await expect(btn).to_have_text('Install update');await expect(status).to_contain_text('newer')
   await p.evaluate("localStorage.setItem('qa-preserve','intact')")
   async with p.expect_navigation():await btn.click()
   assert await p.evaluate("localStorage.getItem('qa-preserve')")=='intact'
   await expect(p.locator('meta[name=blakeout-build]')).to_have_attribute('content','f'*16)
   await expect(p.locator('#startupNotice')).to_be_hidden(timeout=15000)
   if version['id']=='V3':await p.locator('[data-do="nav:Settings"]').click()
   elif version['id']=='V4':await p.locator('#settingsBtnSetup').click()
   state['kind']='retired';await btn.click();await expect(btn).to_have_text('Choose active version')
   async with p.expect_navigation():await btn.click()
   await expect(p.get_by_role('heading',name='Choose your scorer')).to_be_visible()
   assert await p.evaluate("localStorage.getItem('qa-preserve')")=='intact'
   assert await p.locator('a.card[href="/v2/dev/"]').count()==1
   print('PASS',version['id'],'up-to-date/new/offline/retired; preserved local data',flush=True)
   await ctx.close()
  await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=root)) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(test(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
