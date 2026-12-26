"""Actual setup/manual scoring/isolated Omni in Shark Tank across V2–V4."""
import asyncio,functools,os,threading
from pathlib import Path
from scoring_account import PATHS,Server,Quiet
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
async def run(b,base,path,n,width):
 v3=path=='/v3/'
 c=await b.new_context(viewport={'width':width,'height':1180 if width==820 else 844},service_workers='block',reduced_motion='reduce')
 await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
 p=await c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 await p.goto(base+path);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 if v3:
  await p.locator('[data-do="setup:sharktank"]').click();await p.locator(f'[data-do="count:{n}"]').click()
  assert await p.locator('[data-field="sharkStrikeLimit"]').input_value()=='3'
  if n==8:await p.locator('[data-field="sharkStrikeLimit"]').select_option('6')
  for i in range(n):
   await p.locator(f'[data-field="name.p.{i}"]').fill('Tester '+str(i+1));await p.locator(f'[data-field="name.p.{i}"]').press('Tab')
  await p.locator('[data-do="start"]').click()
 else:
  if path=='/v4/':
   await p.locator('#changeGameBtn').click();await p.locator('#gameTypeGrid [data-game-value="sharktank"]').click();await p.locator(f'[data-count="{n}"]').click()
  else:
   await p.locator('#gameType').evaluate("el=>{el.value='sharktank';el.dispatchEvent(new Event('change',{bubbles:true}))}")
   await p.locator('#numPlayers').select_option(str(n))
  assert await p.locator('#sharkStrikeLimit').input_value()=='3'
  if n==8:await p.locator('#sharkStrikeLimit').select_option('6')
  for i in range(n):await p.locator('#player'+str(i+1)).fill('Tester '+str(i+1))
  await p.locator('#startGameBtn').click()
 if os.getenv('SHARK_LEGACY'):
  # Fabricate only a local old-format state, then exercise actual resume and scoring.
  await p.evaluate('''async v3=>{
   const old={round:1,bites:[0,0],eliminated:[false,false],roundScores:[null,null]};
   if(v3){const key='flightlab.6b1c5f76.sandbox.v1',db=JSON.parse(localStorage.getItem(key));db.sessions[0].g.sharkTank=old;localStorage.setItem(key,JSON.stringify(db))}
   else{const s=await import('./js/state.js');s.game.sharkTank=old;s.saveActiveGame()}
  }''',v3)
  await p.reload()
  if not v3:await p.locator('#resumeGameBtn').first.click()
  await expect(p.locator('[data-shark-player]:visible')).to_have_count(0)
  async def legvisit(score):
   for d in str(score):await p.locator(f'[data-do="key:{d}"]' if v3 else f'[data-digit="{d}"]').click()
   await p.locator('[data-do="enter"]' if v3 else '#x01EnterBtn').click()
   await p.wait_for_timeout(950)
  await legvisit(21);await legvisit(22)
  s=await p.evaluate("async v3=>JSON.parse(JSON.stringify(v3?(await import('./omni/omni-v3.js')).currentGame():(await import('./js/state.js')).game))",v3)
  assert 'rulesVersion' not in s['sharkTank'] and s['sharkTank']['bites']==[1,0] and s['sharkTank']['round']==2,(path,s['sharkTank'])
  assert not errors,(path,errors)
  print('PASS LEGACY',path,flush=True)
  await c.close()
  return
 cards=p.locator('[data-shark-player]:visible')
 await expect(cards).to_have_count(n)
 await expect(p.locator('[data-do="pause"]' if v3 else '#menuBtn')).to_be_visible()
 if not v3:await expect(p.locator('#gameScreen .omni-chip')).to_be_visible()
 if not v3:await expect(p.locator('#gameScreen .blake-account-chip')).to_be_visible()
 async def state():return await p.evaluate("async v3=>JSON.parse(JSON.stringify(v3?(await import('./omni/omni-v3.js')).currentGame():(await import('./js/state.js')).game))",v3)
 async def check(standing,current,strikes):
  s=await state();assert s['sharkTank']['standing']==standing and s['currentPlayer']==current and s['sharkTank']['bites']==strikes,(path,s['sharkTank'],s['currentPlayer'])
  await expect(cards.nth(current)).to_contain_text('THROWING')
 async def visit(score):
  for digit in str(score):await p.locator(f'[data-do="key:{digit}"]' if v3 else f'[data-digit="{digit}"]').click()
  await p.locator('[data-do="enter"]' if v3 else '#x01EnterBtn').click()
  await p.wait_for_timeout(800)
 async def omni(darts):
  for i,(number,mult) in enumerate(darts):
   await p.evaluate("""async d=>{const src=[...document.scripts].find(s=>s.src.includes('/omni/omni-board.js')).src;return(await import(src)).handleMessage(d)}""",dict(responseType='throw',dartIndex=i,fieldHit=number,multiplier=mult,coordinate_rho=55,coordinate_theta=.5))
  result=await p.evaluate("""async()=>{const src=[...document.scripts].find(s=>s.src.includes('/omni/omni-board.js')).src;return(await import(src)).handleMessage({responseType:'playerchange'})}""")
  assert result=='committed',result
  await p.wait_for_timeout(1200)
 await check(None,0,[0]*n)
 geometry=await p.evaluate("""()=>{const b=document.querySelector('.shark-board').getBoundingClientRect(),m=document.querySelector('[data-do="miss"],#x01MissBtn').getBoundingClientRect();return {board:b.bottom,miss:m.bottom,height:innerHeight}}""")
 print('GEOMETRY',path,n,width,geometry,flush=True)
 assert geometry['board']<=geometry['height']+2 and geometry['miss']<=geometry['height']+2,(path,geometry)
 await p.screenshot(path=f'/tmp/shark-{path.strip("/").replace("/","-")}-{n}-{width}.png')
 if n==2:
  await visit(21);await check(21,1,[0,0]);await omni([(20,1),(2,1)]);await check(22,0,[0,0])
  await visit(22);await check(None,1,[1,0])
  await p.locator('[data-do="undo"]' if v3 else '#undoBtnX01').click();await check(22,0,[0,0])
  await p.wait_for_timeout(1000)
  await p.locator('[data-do="redo"]' if v3 else '#redoBtnX01').click();await check(None,1,[1,0])
  await p.reload()
  if not v3:await p.locator('#resumeGameBtn').first.click()
  await check(None,1,[1,0])
  await visit(40);await check(40,0,[1,0]);await visit(39);await check(None,1,[2,0])
  await visit(180);await visit(180)
  s=await state();assert s['sharkTank']['eliminated']==[True,False] and s['sharkTank']['bites']==[3,0] and s['sharkTank']['winner']==1,s
 else:
  for i in range(n):await visit(i+21);await check(i+21,(i+1)%n,[0]*n)
  await visit(28);await check(None,1,[1]+[0]*7)
  assert (await state())['sharkTank']['strikeLimit']==6
 assert not errors,(path,errors)
 print('PASS',path,n,width,flush=True)
 await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  for n,width in ([(2,820)] if os.getenv('SHARK_LEGACY') else [(2,820),(8,390)]):
   for path in PATHS:
    if not os.environ.get('SHARK_PATH') or path==os.environ['SHARK_PATH']: await run(b,base,path,n,width)
  await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
