"""Real UI Hammer readout with synthetic board throws, no remote board or Firebase."""
import asyncio,functools,os,threading
from pathlib import Path
from scoring_account import PATHS,Server,Quiet
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
async def run(b,base,path,width,height,team=False):
 v3=path=='/v3/'; kind='teamhammer' if team else 'hammer'
 c=await b.new_context(viewport={'width':width,'height':height},service_workers='block')
 await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
 p=await c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 await p.goto(base+path);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 if v3:
  await p.locator(f'[data-do="setup:{kind}"]').click();await p.locator('[data-do="start"]').click()
 else:
  if path=='/v4/':
   await p.locator('#changeGameBtn').click();await p.locator(f'#gameTypeGrid [data-game-value="{kind}"]').click()
  else:await p.locator('#gameType').evaluate("(el,id)=>{el.value=id;el.dispatchEvent(new Event('change',{bubbles:true}))}",kind)
  await p.locator('#startGameBtn').click()
 if team and not v3:
  # Standard Team Hammer starts the team-builder first.
  start=p.locator('#startTeamGameBtn')
  if await start.count() and await start.is_visible():await start.click()
 slots=p.locator('.hammer-readout:visible > *')
 await expect(slots).to_have_count(3)
 face=int(await p.locator('.focus strong' if v3 else '#targetValue').inner_text())
 board=await p.evaluate("""()=>[...document.scripts].find(s=>s.src.includes('/omni/omni-board.js')).src""")
 await p.evaluate("""async ({board,face})=>{let o=await import(board);for(const [dartIndex,fieldHit,multiplier] of [[0,face,1],[1,face===20?19:20,1],[2,face,3]])o.handleMessage({responseType:'throw',dartIndex,fieldHit,multiplier,coordinate_rho:100,coordinate_theta:.5})}""",{'board':board,'face':face})
 await expect(slots).to_have_text([f'S{face}','MISS',f'T{face}'])
 end=p.locator('[data-do="enter"]' if v3 else '#targetEndTurnBtn')
 bounds=await slots.evaluate_all("(els)=>els.map(e=>({font:parseFloat(getComputedStyle(e).fontSize),w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height,client:e.clientWidth,scroll:e.scrollWidth,bottom:e.getBoundingClientRect().bottom,top:e.getBoundingClientRect().top}))")
 assert all(x['font']>=(40 if width>=768 else 22) and x['h']>=42 and x['scroll']<=x['client']+1 and 0<=x['top']<x['bottom']<=height for x in bounds),(path,width,bounds)
 await expect(end).to_be_in_viewport()
 shot=Path(os.getenv('HAMMER_SHOTS','/tmp'))/('hammer-'+path.strip('/').replace('/','-')+'-'+str(width)+'.png')
 await p.screenshot(path=str(shot))
 await end.click()
 await expect(slots).to_have_text(['–','–','–'])
 assert not errors,(path,errors)
 print('PASS',path,kind,width,height,'font',bounds[0]['font'],'all three slots and End Turn visible',flush=True)
 await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  for w,h in [(820,1180),(390,844)]:
   await asyncio.gather(*(run(b,base,path,w,h) for path in PATHS))
  await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
