"""Regression: real scorer and synthetic Omni events, no network/board writes."""
import asyncio,functools,os,threading
from pathlib import Path
from scoring_account import PATHS,Server,Quiet
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
async def run(b,base,path,mode):
 kind="cutthroat" if mode=="cutthroat" else "cricket"
 expected=54 if mode=="normal" else 0
 credit=3 if mode!="no-points" else 0
 v3=path=='/v3/'
 c=await b.new_context(viewport={'width':820,'height':1180},service_workers='block')
 await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
 p=await c.new_page(); errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 await p.goto(base+path);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 if v3:
  await p.locator(f'[data-do="setup:{kind}"]').click()
  if mode=='no-points':await p.locator('[data-field="points"]').uncheck()
  await p.locator('[data-do="start"]').click()
 else:
  if path=='/v4/':
   await p.locator('#changeGameBtn').click();await p.locator(f'#gameTypeGrid [data-game-value="{kind}"]').click()
  else:await p.locator('#gameType').evaluate("(el,kind)=>{el.value=kind;el.dispatchEvent(new Event('change',{bubbles:true}))}",kind)
  if mode=='no-points':await p.locator('#cricketPoints').uncheck()
  await p.locator('#startGameBtn').click()
 await p.evaluate('''async v3=>{window.board=(await import([...document.scripts].find(s=>s.src.includes('/omni/omni-board.js')).src)); window.current=v3? (await import('./omni/omni-v3.js')).currentGame : ()=>window.state.game;if(!v3)window.state=await import('./js/state.js');}''',v3)
 async def shoot(darts):
  await p.evaluate('''darts=>darts.forEach(([n,m],i)=>board.handleMessage({responseType:'throw',dartIndex:i,fieldHit:n,multiplier:m,coordinate_rho:100,coordinate_theta:0.5}))''',darts)
  assert await p.evaluate('current().pendingDarts.length')==3,(path,darts,await p.evaluate('current().pendingDarts'))
 async def commit():
  await p.evaluate("board.handleMessage({responseType:'playerchange'})")
  await p.wait_for_timeout(1100)
 async def state():return await p.evaluate('''()=>{const g=current(); return {current:g.currentPlayer,players:g.players.map(p=>({total:p.totalMarks,score:p.score,last:p.lastTurnMarks,marks:Object.fromEntries(g.cricketTargets.map(t=>[t,p.cricketData[t].marks]))})),pending:g.pendingDarts.length,log:g.log?.at(-1)}}''')
 def row(n):return p.locator('.cricket-row').filter(has=p.locator(f'[data-target="{n}"][data-multiplier="1"]'))
 # Close 18 for home only, so the next home triple truly scores points.
 await shoot([[18,3],[0,1],[0,1]]);await commit()
 await shoot([[19,3],[0,1],[0,1]]);await commit()
 await shoot([[18,3],[0,1],[0,1]])
 if not v3:
  if credit:await expect(row(18).locator('.pending-indicator')).to_have_text('+3')
  else:await expect(row(18).locator('.pending-indicator')).to_have_count(0)
 await commit();st=await state();assert st['players'][0]['score']==expected and st['players'][0]['last'].get('18',0)==credit and st['players'][1]['score']==(54 if mode=='cutthroat' else 0),(path,mode,st)
 # Away closes 18; both closed. No +1/+3 or misleading count, but the open 20 counts.
 await shoot([[18,3],[0,1],[0,1]]);await commit()
 before=await state();await shoot([[18,1],[18,3],[20,1]])
 if not v3:
  await expect(row(18).locator('.pending-indicator')).to_have_count(0)
  await expect(row(20).locator('.pending-indicator')).to_have_text('+1')
  await expect(p.locator('#pendingText')).to_contain_text('1 mark')
 await commit();st=await state();assert st['players'][0]['last']=={'20':1} and st['players'][0]['score']==expected and st['players'][0]['total']==before['players'][0]['total']+1,(path,st)
 if not v3:
  await expect(row(18).locator('.prev-turn-indicator')).to_have_count(0)
  await expect(row(20).locator('.prev-turn-indicator')).to_have_text('+1')
 else: assert st['log']['marks']==1 and st['log']['darts']==3,(path,st)
 # Away closes 20, home needs only two more; triple + an extra double must show +2, not +5.
 await shoot([[20,3],[0,1],[0,1]]);await commit()
 await shoot([[20,3],[20,2],[18,3]])
 if not v3:
  await expect(row(20).locator('.pending-indicator')).to_have_text('+2')
  await expect(row(18).locator('.pending-indicator')).to_have_count(0)
 await commit();st=await state();assert st['players'][0]['last']=={'20':2} and st['players'][0]['score']==expected,(path,st)
 if not v3: await expect(row(20).locator('.prev-turn-indicator')).to_have_text('+2')
 # Entire turn useless: physical darts still advance the turn, no positive badges/stat credit.
 await shoot([[18,1],[20,2],[18,3]]);await commit();st=await state();assert st['current']==0 and st['players'][1]['last']=={} and st['pending']==0,(path,st)
 if not v3: await expect(p.locator('.prev-turn-indicator')).to_have_count(0)
 assert not errors,(path,errors)
 print('PASS',path,mode,'correct excess credit; closed no +1/+3; partial closure +2; 3 useless darts still advance',flush=True)
 await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  await asyncio.gather(*(run(b,base,path,mode) for path in PATHS for mode in ["normal","no-points","cutthroat"]))
  await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
