"""Cork screen / first Chicago leg, using only simulated board messages."""
import asyncio,functools,os,threading
from pathlib import Path
from scoring_account import PATHS,Server,Quiet
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
async def run(b,base,path,width,height,tie=False):
 v3=path=='/v3/'
 c=await b.new_context(viewport={'width':width,'height':height},service_workers='block')
 await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
 p=await c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 await p.goto(base+path);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 if v3:
  await p.locator('[data-do="setup:chicago"]').click();await p.locator('[data-do="start"]').click()
 else:
  if path=='/v4/':
   await p.locator('#changeGameBtn').click();await p.locator('#gameTypeGrid [data-game-value="chicago"]').click()
  else:await p.locator('#gameType').evaluate("(el)=>{el.value='chicago';el.dispatchEvent(new Event('change',{bubbles:true}))}")
  await p.locator('#startGameBtn').click()
 # Guest-only Home/Away edits before starting Chicago's first leg.
 home=p.locator('[data-field="chicagoHome"]' if v3 else '#chicagoHome')
 away=p.locator('[data-field="chicagoAway"]' if v3 else '#chicagoAway')
 names=p.get_by_role('button',name='Apply names',exact=True)
 swap=p.get_by_role('button',name='Swap Home/Away',exact=False)
 await home.fill('Cork Home');await away.fill('Cork Away');await names.click()
 await expect(home).to_have_value('Cork Home');await expect(away).to_have_value('Cork Away')
 await swap.click()
 await expect(home).to_have_value('Cork Away');await expect(away).to_have_value('Cork Home')
 await swap.click()
 await expect(home).to_have_value('Cork Home');await expect(away).to_have_value('Cork Away')
 cork=p.get_by_role('button',name='Cork for starter',exact=False)
 await expect(cork).to_be_visible();await cork.click()
 dialog=p.locator('#corkDialog');await expect(dialog).to_be_visible()
 await expect(p.locator('#corkBoard')).to_be_visible()
 await expect(p.locator('.cork-row')).to_have_count(2)
 board=await p.evaluate("()=>[...document.scripts].find(s=>s.src.includes('/omni/omni-board.js')).src")
 async def event(**data):
  return await p.evaluate("async ({board,data})=>(await import(board)).handleMessage(data)",{'board':board,'data':data})
 async def hit(r,t,i=0):
  return await event(responseType='throw',dartIndex=i,fieldHit=18,multiplier=1,coordinate_rho=r,coordinate_theta=t)
 async def clear():
  return await event(responseType='playerchange')
 async def state():
  if v3:return await p.evaluate("async()=>JSON.parse(JSON.stringify((await import('./omni/omni-v3.js')).currentGame()))")
  return await p.evaluate("async()=>JSON.parse(JSON.stringify((await import('./js/state.js')).game))")
 before=await state()
 # Manual fallback can mark, undo, and then allow the actual measured dart.
 bb=await p.locator('#corkBoard').bounding_box()
 await p.mouse.click(bb['x']+bb['width']/2+10,bb['y']+bb['height']/2)
 await expect(p.locator('.cork-row').first).to_contain_text('Manual estimate')
 await p.locator('#corkUndo').click()
 await expect(p.locator('.cork-distance').first).to_have_text('—')
 # A failed reading does not skip the current player. Retrying the same
 # physical index is permitted only when the preceding reading wasn't valid.
 assert (await event(responseType='throw',dartIndex=0,fieldHit=18,multiplier=1,isBounceout=True,coordinate_rho=12,coordinate_theta=0))=='cork-rethrow'
 assert await hit(30,.25,0)=='cork-recorded'
 await expect(p.locator('#corkTurn')).to_contain_text(before['players'][1]['name'])
 await expect(p.locator('#corkNext')).to_be_hidden()
 assert await hit(30,.25,0)=='cork-duplicate'
 assert await hit(22,.5,0)=='cork-conflict'
 await expect(p.locator('.cork-distance').first).to_have_text('30.0 mm')
 assert await hit(30,.25,1) == 'cork-visit-complete' if tie else await hit(9.2,.7,1)=='cork-visit-complete'
 await expect(p.locator('#corkNext')).to_be_visible()
 await expect(p.locator('#corkAccept')).to_be_hidden()
 assert await hit(6,.5,2)=='cork-ignored'
 await expect(p.locator('#corkNote')).to_contain_text('Remove the darts together')
 await clear()
 if tie:
  await expect(p.locator('#corkTurn')).to_have_text('Tie — throw again')
  await expect(p.locator('#corkAccept')).to_be_hidden()
  await p.locator('#corkTie').click()
  assert await hit(24,.2,0)=='cork-recorded'
  assert await hit(8,.7,1)=='cork-visit-complete'
  await event(responseType='board_empty_state',is_empty=False)
  await expect(p.locator('#corkAccept')).to_be_hidden()
  await event(responseType='board_empty_state',is_empty=True)
  await expect(p.locator('.cork-distance').last).to_have_text('8.0 mm')
 else:await expect(p.locator('.cork-distance').last).to_have_text('9.2 mm')
 await expect(p.locator('#corkMarkers circle')).to_have_count(4)
 await expect(p.locator('#corkTurn')).to_contain_text(before['players'][1]['name']+' starts!')
 await expect(p.locator('#corkAccept')).to_be_in_viewport()
 await expect(p.locator('#corkBoard')).to_be_in_viewport()
 assert await p.locator('#corkDialog').evaluate("d=>d.scrollHeight <= d.clientHeight+2"),(path,width,height,await p.locator('#corkDialog').evaluate("d=>[d.scrollHeight,d.clientHeight]"))
 assert await p.locator('.cork-distance').first.evaluate("el=>parseFloat(getComputedStyle(el).fontSize)") >= (48 if width>700 else 30)
 assert await p.locator('#corkAccept').evaluate("el=>el.getBoundingClientRect().height")>=44
 staged=await state()
 assert all(a['score']==b['score'] for a,b in zip(before['players'],staged['players']))
 assert staged['pendingDarts']==before['pendingDarts']
 shots=os.getenv('CORK_SHOTS')
 if shots:await p.screenshot(path=str(Path(shots)/('cork-'+path.strip('/').replace('/','-')+'-'+str(width)+'.png')))
 await p.locator('#corkAccept').click()
 await expect(dialog).to_be_hidden()
 select=p.locator('[data-field="chicagoStarter"]' if v3 else '#chicagoStarter')
 await expect(select).to_have_value('1')
 await swap.click()
 await expect(select).to_have_value('0')
 await expect(home).to_have_value('Cork Away')
 await swap.click()
 await expect(select).to_have_value('1')
 await expect(home).to_have_value('Cork Home')
 # Early physical pull doesn't skip the still-waiting second player.
 await cork.click();assert await hit(20,.2,0)=='cork-recorded';await clear()
 await expect(p.locator('#corkTurn')).to_contain_text(before['players'][1]['name'])
 assert await hit(10,.3,0)=='cork-visit-complete';await clear()
 await expect(p.locator('#corkAccept')).to_be_visible()
 await p.locator('#corkClose').click();await expect(select).to_have_value('1')
 await p.reload()
 if not v3: await p.locator('#resumeGameBtn').first.click()
 await expect(select).to_have_value('1')
 await p.locator('[data-do="choose:301"]' if v3 else '[data-chicago="301"]').click()
 game=await state()
 assert game['currentPlayer']==1 and game['chicago']['starter']==1 and game['pendingDarts']==[] ,(path,game)
 assert all(x['score']==301 for x in game['players'])
 assert game['finishType']=='double-in-out'
 await expect(home).to_be_hidden()
 assert not errors,(path,errors)
 print('PASS',path,width,height,'tie rethrow' if tie else 'closest winner','cork darts never enter score, winner starts 301',flush=True)
 await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  for w,h,tie in [(820,1180,False),(390,844,True)]:
   await asyncio.gather(*(run(b,base,path,w,h,tie) for path in PATHS))
  await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
