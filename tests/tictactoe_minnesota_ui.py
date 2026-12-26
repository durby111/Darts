"""Prototype Minnesota Tic Tac Toe: actual UI, all active versions, no real board or cloud."""
import asyncio,functools,os,threading
from pathlib import Path
from scoring_account import PATHS,Server,Quiet
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
async def run(b,base,path):
 v3=path=='/v3/'
 c=await b.new_context(viewport={'width':390,'height':844} if os.getenv('TTT_PHONE') else {'width':820,'height':1180},service_workers='block')
 await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
 p=await c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 await p.goto(base+path);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 if v3:
  await p.locator('[data-do="setup:tictactoe"]').click();await p.locator('[data-field="variant"]').select_option('minnesota');await p.locator('[data-do="start"]').click()
 else:
  if path=='/v4/':
   await p.locator('#changeGameBtn').click();await p.locator('#gameTypeGrid [data-game-value="tictactoe"]').click()
  else:await p.locator('#gameType').evaluate("el=>{el.value='tictactoe';el.dispatchEvent(new Event('change',{bubbles:true}))}")
  await p.locator('#ticTacToeVariant').select_option('minnesota');await p.locator('#startGameBtn').click()
 async def state():return await p.evaluate('''async v3=>{const g=v3?(await import('./omni/omni-v3.js')).currentGame():(await import('./js/state.js')).game;return JSON.parse(JSON.stringify(g));}''',v3)
 async def event(data):return await p.evaluate('''async data=>{const board=[...document.scripts].find(s=>s.src.includes('/omni/omni-board.js')).src;return(await import(board)).handleMessage(data)}''',data)
 async def dart(i,n,m):return await event(dict(responseType='throw',dartIndex=i,fieldHit=n,multiplier=m,coordinate_rho=60+i,coordinate_theta=.5+i*.1))
 async def commit():
  assert await event(dict(responseType='playerchange'))=='committed';await p.wait_for_timeout(1700)
 async def priority(v):
  if v3:await p.locator(f'[data-do="ticpriority:{v}"]').click()
  else:await p.locator('#ticPriority').select_option(v)
 def cell(i):return p.locator(f'[data-do="cell:{i}"]' if v3 else f'[data-tic-cell="{i}"]')
 bedbtn=p.locator('[data-do="ticbed"]' if v3 else '#ticCountBed')
 undo=p.locator('[data-do="undo"]' if v3 else '#ticUndoBtn')
 keep=p.locator('[data-do="tickeep"]' if v3 else '#ticKeepBedDarts')
 turnbtn=p.locator('[data-do="enter"]' if v3 else '#ticEndTurnBtn')
 s=await state();grid=s['ticTacToe']['targets'];assert len(set(grid))==9 and grid[4]=='Bed' and all(x in grid for x in ['Bull','Doubles','Triples'])
 n=int(next(x for x in grid if x.isdigit()));num=grid.index(str(n));tri=grid.index('Triples');dou=grid.index('Doubles')
 await dart(0,n,3);await priority('special');await dart(1,n,3);await dart(2,n,2)
 s=await state();assert [(d['cellIndex'],d['multiplier']) for d in s['pendingDarts']]==[(num,3),(tri,1),(dou,1)],(path,s['pendingDarts'])
 await commit();s=await state();assert [s['ticTacToe']['cells'][i]['marks'][0] for i in [num,tri,dou,4]]==[3,1,1,0]
 for i in range(3):await dart(i,n,1)
 await expect(bedbtn).to_be_visible();await expect(keep).to_be_visible();await bedbtn.click()
 s=await state();assert len(s['pendingDarts'])==3 and sum(not d.get('miss',False) for d in s['pendingDarts'])==1 and s['pendingDarts'][-1]['cellIndex']==4
 await undo.click();await expect(bedbtn).to_be_visible()
 assert await event(dict(responseType='playerchange'))=='waiting'
 assert await event(dict(responseType='playerchange'))=='waiting'
 # No credit or advancement before the answer, including a new attempted throw.
 assert (await state())['currentPlayer']==1
 assert await dart(0,n,2)=='waiting'
 await bedbtn.click();await p.wait_for_timeout(1700)
 s=await state();assert s['currentPlayer']==0 and [s['ticTacToe']['cells'][i]['marks'][1] for i in [num,4]]==[0,1]
 assert await event(dict(responseType='playerchange'))=='nothing-thrown'
 # Keep instead after pulling, with no double credit.
 for i in range(3):await dart(i,n,1)
 assert await event(dict(responseType='playerchange'))=='waiting'
 await keep.click();await p.wait_for_timeout(1700)
 s=await state();assert s['currentPlayer']==1 and s['ticTacToe']['cells'][num]['marks'][0]==4 and s['ticTacToe']['cells'][4]['marks'][0]==0
 for i in range(3):await dart(i,0,1)
 await commit()
 # Omitted cricket number singles: forced Bed is sole useful credit.
 omitted=next(x for x in range(15,21) if str(x) not in grid)
 for i in range(3):await dart(i,omitted,1)
 s=await state();assert s['pendingDarts'][-1]['cellIndex']==4 and s['pendingDarts'][-1]['multiplier']==1
 await commit()
 # Manual Bed consumes three darts, one mark, and is persisted over reload.
 await cell(4).click();s=await state();assert len(s['pendingDarts'])==3 and s['pendingDarts'][-1]['cellIndex']==4
 await p.reload()
 if not v3:await p.locator('#resumeGameBtn').first.click()
 await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 s=await state();assert s['ticTacToe']['targets']==grid and len(s['pendingDarts'])==3
 await turnbtn.click();await p.wait_for_timeout(1700)
 s=await state();assert s['ticTacToe']['cells'][4]['marks']==[1,2],(path,s['ticTacToe']['cells'][4])
 # Finish home Triples with three additional qualifying triple darts; no credit on ordinary target.
 await priority('special')
 for i in range(3):await dart(i,n,3)
 await keep.click();await commit();s=await state();assert s['ticTacToe']['cells'][tri]['owner']==0 and s['ticTacToe']['cells'][num]['marks'][0]==4
 # Away needs two more Bed marks. Ordinary 1 or other non-cricket dart does not count a special.
 for _ in range(2):
  await cell(4).click();await turnbtn.click();await p.wait_for_timeout(1700)
  if _==0:
   for i in range(3):await dart(i,1,3)
   s=await state();assert all(d.get('miss') for d in s['pendingDarts'])
   await commit()
 s=await state();assert s['ticTacToe']['cells'][4]['owner']==1 and s['ticTacToe']['cells'][4]['marks'][1]==4
 assert not errors,(path,errors)
 print('PASS',path,'Minnesota: correct layout, number/special priority, one-credit ring, voluntary/forced Bed, undo, manual Bed, reload',flush=True)
 await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  await asyncio.gather(*(run(b,base,path) for path in PATHS));await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
