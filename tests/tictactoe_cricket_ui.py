"""Browser setup/manual scoring, synthetic Omni turns, reload and win across active versions."""
import asyncio,functools,os,threading
from pathlib import Path
from scoring_account import PATHS,Server,Quiet
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
async def run(b,base,path,mode):
 v3=path=='/v3/'
 c=await b.new_context(viewport={'width':820,'height':1180},service_workers='block')
 await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
 p=await c.new_page(); errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 await p.goto(base+path);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 if v3:
  await p.locator('[data-do="setup:tictactoe"]').click()
  await p.locator('[data-field="variant"]').select_option(mode)
  await p.locator('[data-do="start"]').click()
 else:
  if path=='/v4/':
   await p.locator('#changeGameBtn').click();await p.locator('#gameTypeGrid [data-game-value="tictactoe"]').click()
  else:await p.locator('#gameType').evaluate("el=>{el.value='tictactoe';el.dispatchEvent(new Event('change',{bubbles:true}))}")
  await expect(p.locator('#ticTacToeVariant')).to_be_visible()
  await p.locator('#ticTacToeVariant').select_option(mode)
  await p.locator('#startGameBtn').click()
 async def state():
  return await p.evaluate('''async v3=>{const g=v3?(await import('./omni/omni-v3.js')).currentGame():(await import('./js/state.js')).game;return JSON.parse(JSON.stringify(g));}''',v3)
 async def event(data):
  return await p.evaluate('''async data=>{const board=[...document.scripts].find(s=>s.src.includes('/omni/omni-board.js')).src;return(await import(board)).handleMessage(data)}''',data)
 async def shoot(darts):
  for i,(n,m) in enumerate(darts):await event(dict(responseType='throw',dartIndex=i,fieldHit=n,multiplier=m,coordinate_rho=60+i,coordinate_theta=.5+i*.1))
 async def commit():
  assert await event(dict(responseType='playerchange'))=='committed';await p.wait_for_timeout(1700)
 def cell(i):return p.locator(f'[data-do="cell:{i}"]' if v3 else f'[data-tic-cell="{i}"]')
 def undo():return p.locator('[data-do="undo"]' if v3 else '#ticUndoBtn')
 def targetnum(t):return 25 if t=='Bull' else int(t)
 s=await state();grid=s['ticTacToe']['targets'];assert len(grid)==9
 if mode=='standard':
  assert grid[4]=='Bull' and len(set(grid))==9
  await cell(0).click();s=await state();assert s['pendingDarts'][0]['cellIndex']==0
  await undo().click();s=await state();assert not s['pendingDarts']
  await shoot([(targetnum(grid[0]),2),(targetnum(grid[0]),2),(0,1)]);await commit()
  s=await state();assert s['ticTacToe']['cells'][0]['owner']==0
 else:
  assert set(grid)==set(['15','16','17','18','19','20','Bull']) and sorted([grid.count(t) for t in set(grid)])==[1,1,1,1,1,2,2]
  target=next(t for t in grid if grid.count(t)==2 and t!='Bull');first,second=[i for i,t in enumerate(grid) if t==target];n=targetnum(target)
  await cell(second).click();s=await state();assert s['pendingDarts'][0]['cellIndex']==second
  await p.reload()
  if not v3:await p.locator('#resumeGameBtn').first.click()
  await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
  s=await state();assert s['ticTacToe']['targets']==grid and s['pendingDarts'][0]['cellIndex']==second,(path,s['pendingDarts'])
  await undo().click();s=await state();assert not s['pendingDarts'] and s['ticTacToe']['targets']==grid
  await shoot([(n,3),(n,1),(n,3)])
  s=await state();assert [d['cellIndex'] for d in s['pendingDarts']]==[first,first,second],(path,s['pendingDarts'])
  await commit();s=await state();assert s['ticTacToe']['cells'][first]['owner']==0 and s['ticTacToe']['cells'][second]['marks']==[3,0]
  await shoot([(n,2),(n,2),(n,1)]);s=await state();assert [d.get('cellIndex') for d in s['pendingDarts']]==[second,second,None] and s['pendingDarts'][2]['miss']
  await commit();s=await state();assert s['ticTacToe']['cells'][second]['owner']==1
  await shoot([(n,3),(n,1),(1,1)]);s=await state();assert len(s['pendingDarts'])==3 and all(d.get('miss') for d in s['pendingDarts'])
  await commit()
 # Complete a real line without touching a square already owned by the opponent.
 s=await state();rows=[[0,1,2],[3,4,5],[6,7,8]]
 line=next(r for r in rows if all(s['ticTacToe']['cells'][i]['owner']!=1 for i in r))
 for i in line:
  s=await state()
  if s['ticTacToe']['cells'][i]['owner']==0:continue
  if s['currentPlayer']==1:
   await shoot([(0,1)]*3);await commit()
  n=targetnum(grid[i]);await p.locator('[data-do="mult:2"]' if v3 else '[data-tic-mult="2"]').click()
  while (await state())['ticTacToe']['cells'][i]['marks'][0]+sum(d.get('multiplier',0) for d in (await state())['pendingDarts'] if d.get('cellIndex')==i)<4:
   await cell(i).click()
  await p.locator('[data-do="enter"]' if v3 else '#ticEndTurnBtn').click()
  await p.wait_for_timeout(1700)
 s=await state()
 assert all(s['ticTacToe']['cells'][i]['owner']==0 for i in line), (path,mode,line)
 if v3:assert s['result']['name']==s['players'][0]['name']
 else:await expect(p.locator('#winnerName')).to_have_text(s['players'][0]['name'])
 assert not errors,(path,mode,errors)
 print('PASS',path,mode,'setup, grid, manual selection, undo, Omni unique credit, occupied targets, reload',flush=True)
 await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  await asyncio.gather(*(run(b,base,path,mode) for path in PATHS for mode in ['cricket','standard']));await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
