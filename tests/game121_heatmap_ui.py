"""Synthetic Omni detector events through actual 121 UI, with reload and undo."""
import asyncio,functools,os,threading
from pathlib import Path
from scoring_account import PATHS,Server,Quiet
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
async def run(b,base,path,width):
 v3=path=='/v3/'
 c=await b.new_context(viewport={'width':width,'height':1180 if width==820 else 844},service_workers='block')
 await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
 p=await c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 await p.goto(base+path);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 if v3:
  await p.locator('[data-do="setup:121"]').click();await p.locator('[data-do="start"]').click()
 else:
  if path=='/v4/':
   await p.locator('#changeGameBtn').click();await p.locator('#gameTypeGrid [data-game-value="121"]').click()
  else:await p.locator('#gameType').evaluate("(el)=>{el.value='121';el.dispatchEvent(new Event('change',{bubbles:true}))}")
  await p.locator('#startGameBtn').click()
 async def state():
  return await p.evaluate("async v=>JSON.parse(JSON.stringify(v?(await import('./omni/omni-v3.js')).currentGame():(await import('./js/state.js')).game))",v3)
 async def event(data):
  return await p.evaluate("async data=>(await import([...document.scripts].find(s=>s.src.includes('/omni/omni-board.js')).src)).handleMessage(data)",data)
 async def dart(i,n,m,r=None,theta=None,**extras):
  d=dict(responseType='throw',dartIndex=i,fieldHit=n,multiplier=m,**extras)
  if r is not None:d['coordinate_rho']=r
  if theta is not None:d['coordinate_theta']=theta
  return await event(d)
 async def pull():assert await event(dict(responseType='playerchange'))=='committed'
 # Two identical cells, including duplicate board retransmission. A draft is
 # never included in match statistics until a real commit.
 await dart(0,20,1,80,1.5707963267948966)
 assert await dart(0,20,1,80,1.5707963267948966)=='duplicate'
 await dart(1,20,1,82,1.5707963267948966)
 assert not (await state())['game121'].get('heatmap')
 await p.reload()
 if not v3:await p.locator('#resumeGameBtn').first.click()
 if v3:await p.locator('[data-do="enter"]').click()
 else:await p.locator('#x01EnterBtn').click()
 s=await state();h=s['game121']['heatmap']['0:solo']
 assert h['detected']==h['mapped']==2 and h['cells']=={'0,-8':2},(path,h)
 assert s['currentPlayer']==1,(path,s['currentPlayer'])
 await p.wait_for_timeout(1700)
 # Three miss classifications. One position is really on the board's
 # non-scoring outer area; bounce and off-board cannot be plotted.
 await dart(0,0,0,190,.2)
 await dart(1,0,0,80,.3,isBounceout=True)
 await dart(2,0,0,240,.2)
 await pull()
 s=await state();h=s['game121']['heatmap']['1:solo']
 assert h['detected']==3 and h['mapped']==1 and h['misses']==3 and h['bounce']==1 and h['offboard']==1,(path,h)
 await p.wait_for_timeout(1700)
 # Remaining 81. First T20 reduces to 21; second T20 busts. The score
 # remains 81, but both physical locations are real and counted.
 await dart(0,20,3,103,1.5707963267948966);await dart(1,20,3,104,1.5707963267948966);await pull()
 s=await state();h=s['game121']['heatmap']['0:solo']
 assert h['detected']==4 and h['mapped']==4 and s['players'][0]['score']==81,(path,h,s['players'][0]['score'])
 await p.wait_for_timeout(900)
 await p.locator('[data-do="undo"]' if v3 else '#undoBtnX01').click()
 s=await state();assert s['game121']['heatmap']['0:solo']['detected']==2,(path,s['game121']['heatmap'])
 await p.wait_for_timeout(900)
 await p.locator('[data-do="redo"]' if v3 else '#redoBtnX01').click()
 s=await state();assert s['game121']['heatmap']['0:solo']['detected']==4 and s['currentPlayer']==1,(path,s['game121']['heatmap'])
 # Finish via manual quick checkout in last-leg fixture. The summary won't
 # fabricate a 121 checkout route's location, but records the manual visit.
 await p.evaluate("async v=>{const g=v?(await import('./omni/omni-v3.js')).currentGame():(await import('./js/state.js')).game;g.game121.totalLegs=g.game121.currentLeg}",v3)
 await p.locator('[data-do="checkout:3"]' if v3 else '[data-quick-checkout="3"]').click()
 await expect(p.locator('.heat121-summary')).to_be_visible()
 slots=p.locator('[data-heat121-slot]')
 await expect(slots).to_have_count(2)
 await expect(slots.nth(0)).to_contain_text('4 mapped')
 await expect(slots.nth(1)).to_contain_text('1 mapped')
 await expect(slots.nth(1)).to_contain_text('1 manual/unmapped visits')
 assert await slots.nth(0).locator('.heat121-density path').count()>0
 assert float(await slots.nth(0).locator('[data-heat121-board]').get_attribute('data-heat121-peak')) > float(await slots.nth(1).locator('[data-heat121-board]').get_attribute('data-heat121-peak'))
 s=await state();assert s['game121']['heatmap']['1:solo']['manualVisits']==1 and s['game121']['heatmap']['1:solo']['mapped']==1
 assert await p.evaluate("()=>document.documentElement.scrollWidth<=window.innerWidth+1"),path
 assert not errors,(path,errors)
 out=os.getenv('HEATMAP_QA')
 if out:await p.locator('.heat121-summary').screenshot(path=str(Path(out)/(path.replace('/','')+'-'+str(width)+'.png')))
 print('PASS',path,width,'duplicate rejected; draft reload; misses/bust; undo/redo; manual checkout; render 2 separate maps',flush=True)
 await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  for width in [390,820]:
   await asyncio.gather(*(run(b,base,path,width) for path in PATHS))
  await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
