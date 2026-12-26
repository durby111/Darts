"""Actual Dash setup, synthetic local Omni and manual input, tablet and phone."""
import asyncio,functools,os,threading
from pathlib import Path
from scoring_account import PATHS,Server,Quiet
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
async def run(b,base,path,width,mode):
 v3=path=='/v3/';height=1180 if width==820 else 844
 c=await b.new_context(viewport={'width':width,'height':height},service_workers='block')
 await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
 p=await c.new_page();p.set_default_timeout(12000);errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 await p.goto(base+path);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 if v3:
  await p.locator('[data-do="setup:100dash"]').click();await p.locator('[data-field="dashMode"]').select_option(mode);await p.locator('[data-field="dashStart"]').select_option('20');await p.locator('[data-do="start"]').click()
 else:
  if path=='/v4/':
   await p.locator('#changeGameBtn').click();await p.locator('#gameTypeGrid [data-game-value="100dash"]').click()
  else:await p.locator('#gameType').evaluate("el=>{el.value='100dash';el.dispatchEvent(new Event('change',{bubbles:true}))}")
  await p.locator('#dashMode').select_option(mode);await p.locator('#dashStart').select_option('20');await p.locator('#startGameBtn').click()
 async def state():return await p.evaluate('''async v3=>{const g=v3?(await import('./omni/omni-v3.js')).currentGame():(await import('./js/state.js')).game;return JSON.parse(JSON.stringify(g));}''',v3)
 async def event(data):return await p.evaluate('''async data=>{const board=[...document.scripts].find(s=>s.src.includes('/omni/omni-board.js')).src;return(await import(board)).handleMessage(data)}''',data)
 async def throw(i,n,m,r=None):
  d=dict(responseType='throw',dartIndex=i,fieldHit=n,multiplier=m,coordinate_theta=1.57)
  if r is not None:d['coordinate_rho']=r
  return await event(d)
 async def commit():
  assert await event(dict(responseType='playerchange'))=='committed';await p.wait_for_timeout(1500)
 hit=p.locator('[data-do="dashhit"]' if v3 else '#dashHit')
 miss=p.locator('[data-do="dashmiss"]' if v3 else '#dashMiss')
 enter=p.locator('[data-do="enter"]' if v3 else '#dashEnter')
 undo=p.locator('[data-do="undo"]' if v3 else '#dashUndo')
 redo=p.locator('[data-do="redo"]' if v3 else '#dashRedo')
 s=await state();route=s['dash']['route'];n=route[0]['n'];op=route[-1]['n'];order=[20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5];assert op==order[(order.index(n)+10)%20]
 if mode=='pick':assert n==20 and op==3
 else:assert s['dash']['mode']=='random'
 await expect(p.locator('[data-dash-target]')).to_have_text('Double '+str(n))
 await expect(p.locator('.dash-board')).to_be_visible()
 box=await p.locator('.dash-board').bounding_box();assert box['width']>120 and box['x']>=0 and box['x']+box['width']<=width+1 and box['y']>=0 and box['y']+box['height']<=height+1,(path,width,box)
 for button in [hit,miss,enter]:
  bb=await button.bounding_box();assert bb and bb['width']>=44 and bb['height']>=40 and bb['x']>=0 and bb['x']+bb['width']<=width+1 and bb['y']>=0 and bb['y']+bb['height']<=height+1,(path,width,bb)
 print('LAYOUT',path,width,mode,'board',box,'end',await enter.bounding_box(),flush=True)
 await hit.click();await expect(p.locator('[data-dash-target]')).to_have_text('Outer single '+str(n))
 await undo.click();assert (await state())['players'][0]['score']==0
 await redo.click();assert (await state())['players'][0]['score']==1
 await p.reload()
 if not v3:await p.locator('#resumeGameBtn').first.click()
 await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 s=await state();assert s['dash']['route']==route and s['players'][0]['score']==1 and len(s['pendingDarts'])==1
 if mode=='random':await c.close();print('PASS random',path,width,flush=True);return
 await throw(0,n,1,35);await throw(1,n,1,130)
 s=await state();assert s['players'][0]['score']==2 and len(s['pendingDarts'])==3 and s['pendingDarts'][1]['miss'],(path,width,s['pendingDarts'])
 await commit()
 await throw(0,n,2,165);await throw(1,n,1,None);await throw(2,n,1,130)
 s=await state();assert s['players'][1]['score']==2 and s['pendingDarts'][1]['unknown'];await commit()
 await throw(0,n,3,103);await throw(1,n,1,130);await throw(2,n,1,35)
 s=await state();assert s['players'][0]['score']==4 and s['pendingDarts'][1]['miss'];await commit()
 await p.evaluate("()=>{let b=document.getElementById('omniPause');b.disabled=false;b.click()}")
 assert await throw(0,n,3,103)=='blocked';assert (await state())['players'][1]['score']==2
 await p.evaluate("()=>{let b=document.getElementById('omniPause');b.disabled=false;b.click()}")
 for i in range(3):await throw(i,0,1,230)
 await commit()
 await throw(0,25,1,10);await throw(1,25,2,3);await throw(2,25,1,10);await commit()
 for i in range(3):await throw(i,0,1,230)
 await commit()
 for _ in range(3):await hit.click()
 await enter.click();await p.wait_for_timeout(1500)
 for _ in range(3):await miss.click()
 await enter.click()
 await expect(hit).to_have_text('Hit Double '+str(op))
 await hit.click();await expect(hit).to_be_disabled();await enter.click()
 s=await state();assert s['players'][0]['score']==11 and s['players'][1]['score']==2 and s['dash']['winner']==0
 if v3:assert s['result']['name']==s['players'][0]['name']
 else:await expect(p.locator('#winnerName')).to_have_text(s['players'][0]['name'])
 await p.reload()
 if not v3:await p.locator('#resumeGameBtn').first.click()
 if v3:assert (await state())['result']['name']==s['players'][0]['name']
 else:await expect(p.locator('#winnerName')).to_have_text(s['players'][0]['name'])
 assert not errors,(path,width,errors)
 print('PASS',path,width,'exact segment, undo/redo, reload, pause, two racers, result resume',flush=True)
 await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  for path in PATHS:
   for width,mode in [(820,'pick'),(390,'pick'),(820,'random')]:await run(b,base,path,width,mode)
  await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
