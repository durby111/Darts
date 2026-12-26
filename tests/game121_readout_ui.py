"""Test actual 121 entry and Omni detector adapter on each active version."""
import asyncio,functools,os,threading
from pathlib import Path
from scoring_account import PATHS,Server,Quiet
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
async def run(b,base,path,mode,width):
 v3=path=='/v3/'
 c=await b.new_context(viewport={'width':width,'height':1180 if width==820 else 844},service_workers='block')
 await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
 p=await c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 await p.goto(base+path);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 if v3:
  await p.locator('[data-do="setup:121"]').click()
  sel=p.locator('[data-field="game121Mode"]');await expect(sel).to_have_value('vs');await sel.select_option(mode)
  await p.locator('[data-do="start"]').click()
 else:
  if path=='/v4/':
   await p.locator('#changeGameBtn').click();await p.locator('#gameTypeGrid [data-game-value="121"]').click()
  else:await p.locator('#gameType').evaluate("(el)=>{el.value='121';el.dispatchEvent(new Event('change',{bubbles:true}))}")
  sel=p.locator('#game121Mode');await expect(sel).to_have_value('vs');await sel.select_option(mode)
  await p.locator('#startGameBtn').click()
 async def state():
  if v3:return await p.evaluate("async()=>JSON.parse(JSON.stringify((await import('./omni/omni-v3.js')).currentGame()))")
  return await p.evaluate("async()=>JSON.parse(JSON.stringify((await import('./js/state.js')).game))")
 async def expect_scores(scores):
  if v3:await expect(p.locator('.scoreboard .score strong')).to_have_text(list(map(str,scores)))
  else:
   await expect(p.locator('#homeScore')).to_have_text(str(scores[0]));await expect(p.locator('#awayScore')).to_have_text(str(scores[1]))
 board=await p.evaluate("()=>[...document.scripts].find(s=>s.src.includes('/omni/omni-board.js')).src")
 async def event(data):
  return await p.evaluate("async ({board,data})=>(await import(board)).handleMessage(data)",{'board':board,'data':data})
 async def dart(i,n,m):
  return await event(dict(responseType='throw',dartIndex=i,fieldHit=n,multiplier=m,coordinate_rho=55+i,coordinate_theta=.5+i*.1))
 async def pull():
  assert await event(dict(responseType='playerchange'))=='committed'
 async def expect_readout(left,starts,highs):
  read=p.locator('#game121Readout')
  await expect(read).to_be_visible()
  await expect(read.locator('[data-121-darts-left]')).to_have_text(str(left))
  await expect(read.locator('[data-121-start]')).to_have_text([str(n) for n in starts])
  await expect(read.locator('[data-121-high]')).to_have_text([str(n) for n in highs])
  geometry=await read.evaluate("""el=>{const r=el.getBoundingClientRect(),n=el.querySelector('[data-121-darts-left]');return {x:r.x,y:r.y,w:r.width,h:r.height,scroll:el.scrollWidth,client:el.clientWidth,font:parseFloat(getComputedStyle(n).fontSize),inView:r.bottom<=innerHeight+2}}""")
  assert geometry['scroll']<=geometry['client']+2 and geometry['font']>=40 and geometry['inView'],(path,width,mode,geometry)
 def shown(values):return values[:1] if mode=='vs' else values
 await expect_scores([121,121])
 await expect_readout(12,shown([121,121]),shown([121,121]))
 s=await state();assert s['game121']['mode']==mode
 for i,(n,m,remaining) in enumerate([(20,3,61),(11,3,28),(14,2,0)]):
  await dart(i,n,m);await expect_scores([remaining,121])
  await expect_readout(11-i,shown([121,121]),shown([121,121]))
  s=await state();assert s['players'][0]['score']==121,'preview must not commit the score'
 await pull()
 first={'vs':[126,126],'split':[126,121],'highscore':[128,117]}[mode]
 await expect_scores(first)
 await expect_readout(12,shown(first),shown([first[0],max(121,first[1])]))
 s=await state();assert [x['score'] for x in s['players']]==first and s['game121']['currentLeg']==2,(path,mode,s['players'])
 if mode!='vs':assert s['game121']['playerStarts']==first
 await p.wait_for_timeout(850)
 await dart(0,1,1);await expect_scores([first[0]-1,first[1]]);await expect_readout(11,shown(first),shown([first[0],max(121,first[1])]));await pull()
 await expect_readout(12,shown(first),shown([first[0],max(121,first[1])]))
 s=await state();assert s['currentPlayer']==1
 await p.wait_for_timeout(850)
 sequences={'vs':[(20,3),(10,3),(18,2)],'split':[(20,3),(11,3),(14,2)],'highscore':[(20,3),(11,3),(12,2)]}
 remaining=first[1]
 for i,(n,m) in enumerate(sequences[mode]):
  await dart(i,n,m);remaining-=n*m;await expect_scores([first[0]-1,remaining])
 await pull()
 second={'vs':[131,131],'split':[125,126],'highscore':[124,124]}[mode]
 await expect_scores(second)
 highs=[max(first[0],second[0]),max(121,first[1],second[1])]
 await expect_readout(12,shown(second),shown(highs))
 s=await state();assert [x['score'] for x in s['players']]==second and s['game121']['currentLeg']==3
 # Survive reload, including starts and active side.
 await p.reload()
 if not v3: await p.locator('#resumeGameBtn').first.click()
 await expect_scores(second)
 s=await state();assert s['game121']['mode']==mode and s['currentPlayer']==1
 # Use a synthetic end-of-allotment state, then verify actual scoring commits
 # the loss and decrements each side or shared start.
 await p.evaluate("""async v3=>{let g=v3?(await import('./omni/omni-v3.js')).currentGame():(await import('./js/state.js')).game;g.game121.dartsThrown=g.game121.dartsPerLeg*g.players.length-3}""",v3)
 await dart(0,1,1);await pull()
 lost={'vs':[130,130],'split':[124,125],'highscore':[120,120]}[mode]
 await expect_scores(lost)
 s=await state();assert s['game121']['currentLeg']==4
 # End through the real game menu: completed rows and per-side losses.
 if v3:
  await p.locator('[data-do="pause"]').click()
  await p.get_by_text('Finish or discard challenge',exact=True).click()
  await p.locator('[data-do="end121"]').click()
 else:
  await p.locator('#menuBtn').click()
  await p.locator('#gameMenuEnd121Btn').click()
  if path=='/v2/dev/':await p.get_by_role('button',name='End & Show Stats').click()
 summary=p.locator('.g121-results')
 await expect(summary).to_be_visible()
 await expect(summary.locator('[data-121-wins]')).to_have_text(['1','1'])
 await expect(summary.locator('[data-121-losses]')).to_have_text(['2','2'])
 await expect(summary.locator('[data-121-leg]')).to_have_count(3)
 await expect(summary.locator('[data-121-leg="3"]')).to_contain_text('No checkout')
 assert not errors,(path,mode,errors)
 print('PASS',path,mode,width,'live remaining, independent/legacy starts, reload, loss',flush=True)
 await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  for mode,width in [('vs',390),('split',820),('highscore',820)]:
   await asyncio.gather(*(run(b,base,path,mode,width) for path in PATHS))
  await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
