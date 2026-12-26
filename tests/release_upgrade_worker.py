"""Real old worker to candidate in disposable local origin. No external calls.
Set BLAKEOUT_PREVIOUS_BUILD to the previous production source tree, and CHROMIUM_PATH.
"""
import asyncio,functools,threading,os,json,sys
from pathlib import Path
root=Path(__file__).resolve().parents[1];old=Path(os.environ['BLAKEOUT_PREVIOUS_BUILD']).resolve()
sys.path.insert(0,str(root/'tests'))
from scoring_account import Server,Quiet
from playwright.async_api import async_playwright,expect
state={'root':old}
class Dynamic(Quiet):
 def __init__(self,*a,**k):super().__init__(*a,directory=str(state['root']),**k)
async def run(base):
 async with async_playwright() as p:
  b=await p.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  previous=json.loads((old/'release-registry.json').read_text())
  candidate=json.loads((root/'release-registry.json').read_text())
  for path,prefix in [('/v2/dev/','blakeout-public-v2-release-'),('/v4/','blakeout-next-release-')]:
   state['root']=old
   before=next(v for v in previous['versions'] if v['path']==path)['build']
   after=next(v for v in candidate['versions'] if v['path']==path)['build']
   ctx=await b.new_context(viewport={'width':820,'height':1180})
   await ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
   tab=await ctx.new_page();await tab.goto(base+path);await expect(tab.locator('#startupNotice')).to_be_hidden(timeout=15000)
   await tab.wait_for_function('()=>!!navigator.serviceWorker.controller',timeout=30000)
   await expect(tab.locator('meta[name=blakeout-build]')).to_have_attribute('content',before)
   if path=='/v4/':await tab.locator('#changeGameBtn').click()
   await tab.locator('#gameTypeGrid [data-game-value="chicago"]').click()
   await tab.locator('#startGameBtn').click()
   await tab.locator('#chicagoCorkBtn').click()
   board=await tab.evaluate("()=>[...document.scripts].find(s=>s.src.includes('/omni/omni-board.js')).src")
   async def evt(data):return await tab.evaluate("async({board,data})=>(await import(board)).handleMessage(data)",{'board':board,'data':data})
   await evt(dict(responseType='throw',dartIndex=0,fieldHit=18,multiplier=1,coordinate_rho=30,coordinate_theta=.25))
   await evt(dict(responseType='throw',dartIndex=1,fieldHit=18,multiplier=1,coordinate_rho=9.2,coordinate_theta=.7))
   await evt(dict(responseType='playerchange'))
   await expect(tab.locator('#corkAccept')).to_be_visible();await tab.locator('#corkAccept').click()
   await expect(tab.locator('#chicagoStarter')).to_have_value('1')
   await tab.reload()
   await expect(tab.locator('#startupNotice')).to_be_hidden(timeout=15000)
   if path=='/v4/':await tab.locator('#settingsBtnSetup').click()
   state['root']=root
   btn=tab.locator('#updateAppBtn')
   await btn.click();await expect(btn).to_have_text('Install update')
   async with tab.expect_navigation(timeout=30000):await btn.click()
   await expect(tab.locator('meta[name=blakeout-build]')).to_have_attribute('content',after)
   await expect(tab.locator('#startupNotice')).to_be_hidden(timeout=15000)
   await tab.wait_for_function("""async expected=>(await caches.keys()).includes(expected)""",arg=prefix+after,timeout=30000)
   await tab.locator('#resumeGameBtn').first.click()
   await expect(tab.locator('#chicagoStarter')).to_have_value('1')
   await expect(tab.get_by_role('button',name='Cancel',exact=False).filter(visible=True).first).to_be_visible()
   await ctx.set_offline(True)
   await tab.reload();await expect(tab.locator('#startupNotice')).to_be_hidden(timeout=15000)
   await tab.locator('#resumeGameBtn').first.click();await expect(tab.locator('#chicagoStarter')).to_have_value('1')
   print('PASS',path,'old worker → real update → new fingerprint → saved cork → offline resume',flush=True)
   await ctx.close()
  await b.close()
with Server(('127.0.0.1',0),Dynamic) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(run('http://127.0.0.1:'+str(s.server_port)))
 finally:s.shutdown()
