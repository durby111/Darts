"""Actual prior worker → candidate update during a saved 121 game; no real board/network."""
import asyncio,threading,os,json,sys
from pathlib import Path
from playwright.async_api import async_playwright,expect
root=Path(__file__).resolve().parents[1];old=Path(os.environ['BLAKEOUT_PREVIOUS_BUILD']).resolve()
sys.path.insert(0,str(root/'tests'))
from scoring_account import Server,Quiet
state={'root':old}
class Dynamic(Quiet):
 def __init__(self,*a,**k):super().__init__(*a,directory=str(state['root']),**k)
async def run(base):
 async with async_playwright() as p:
  b=await p.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  previous=json.loads((old/'release-registry.json').read_text());candidate=json.loads((root/'release-registry.json').read_text())
  for path,prefix in [('/v2/dev/','blakeout-public-v2-release-'),('/v4/','blakeout-next-release-')]:
   state['root']=old
   before=next(v for v in previous['versions'] if v['path']==path)['build'];after=next(v for v in candidate['versions'] if v['path']==path)['build']
   ctx=await b.new_context(viewport={'width':820,'height':1180})
   await ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
   tab=await ctx.new_page();await tab.goto(base+path);await expect(tab.locator('#startupNotice')).to_be_hidden(timeout=15000)
   await tab.wait_for_function('()=>!!navigator.serviceWorker.controller',timeout=30000)
   await expect(tab.locator('meta[name=blakeout-build]')).to_have_attribute('content',before)
   if path=='/v4/':await tab.locator('#changeGameBtn').click();await tab.locator('#gameTypeGrid [data-game-value="121"]').click()
   else:await tab.locator('#gameType').evaluate("el=>{el.value='121';el.dispatchEvent(new Event('change',{bubbles:true}))}")
   await tab.locator('#startGameBtn').click()
   async def evt(data):return await tab.evaluate("async data=>{const src=[...document.scripts].find(s=>s.src.includes('/omni/omni-board.js')).src;return(await import(src)).handleMessage(data)}",data)
   async def game():return await tab.evaluate("async()=>JSON.parse(JSON.stringify((await import('./js/state.js')).game))")
   for i,n in enumerate([20,20,20]):await evt(dict(responseType='throw',dartIndex=i,fieldHit=n,multiplier=1,coordinate_rho=55,coordinate_theta=.5))
   assert await evt(dict(responseType='playerchange'))=='committed'
   s=await game();assert [x['score'] for x in s['players']]==[61,121] and s['currentPlayer']==1;prior_heatmap=s['game121'].get('heatmap',{});prior_count=prior_heatmap.get('0:solo',{}).get('mapped',0)
   await tab.reload();await expect(tab.locator('#startupNotice')).to_be_hidden(timeout=15000)
   if path=='/v4/':await tab.locator('#settingsBtnSetup').click()
   state['root']=root;btn=tab.locator('#updateAppBtn');await btn.click();await expect(btn).to_have_text('Install update')
   async with tab.expect_navigation(timeout=30000):await btn.click()
   await expect(tab.locator('meta[name=blakeout-build]')).to_have_attribute('content',after)
   await expect(tab.locator('#startupNotice')).to_be_hidden(timeout=15000)
   await tab.wait_for_function("""async expected=>(await caches.keys()).includes(expected)""",arg=prefix+after,timeout=30000)
   await tab.locator('#resumeGameBtn').first.click();await expect(tab.locator('#game121Readout [data-121-darts-left]')).to_have_text('12')
   s=await game();assert [x['score'] for x in s['players']]==[61,121] and s['currentPlayer']==1 and s['game121'].get('heatmap',{})==prior_heatmap
   await evt(dict(responseType='throw',dartIndex=0,fieldHit=20,multiplier=1,coordinate_rho=65,coordinate_theta=.5))
   assert await evt(dict(responseType='playerchange'))=='committed'
   s=await game();assert s['game121']['heatmap']['1:solo']['detected']==1 and s['game121']['heatmap'].get('0:solo')==prior_heatmap.get('0:solo')
   assert [x['score'] for x in s['players']]==[61,101]
   await ctx.set_offline(True);await tab.reload();await expect(tab.locator('#startupNotice')).to_be_hidden(timeout=15000)
   await tab.locator('#resumeGameBtn').first.click();await expect(tab.locator('#game121Readout')).to_be_visible()
   s=await game();assert s['game121']['heatmap']['1:solo']['detected']==1 and [x['score'] for x in s['players']]==[61,101]
   await tab.locator('#menuBtn').click();await tab.locator('#gameMenuEnd121Btn').click()
   if path=='/v2/dev/':await tab.get_by_role('button',name='End & Show Stats').click()
   await expect(tab.locator('.heat121-summary article')).to_have_count(2);await expect(tab.locator('[data-heat121-slot="0:solo"]')).to_contain_text(f'{prior_count} mapped');await expect(tab.locator('[data-heat121-slot="1:solo"]')).to_contain_text('1 mapped')
   print('PASS',path,'actual old worker → update → preserved 121 progress → preserved prior heatmap + new reading → offline summary',flush=True)
   await ctx.close()
  await b.close()
with Server(('127.0.0.1',0),Dynamic) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(run('http://127.0.0.1:'+str(s.server_port)))
 finally:s.shutdown()
