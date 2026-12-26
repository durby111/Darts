"""Exercise exact closed-number Bed report through isolated scoring screens."""
import asyncio,functools,os,threading
from pathlib import Path
from scoring_account import PATHS,Server,Quiet
from playwright.async_api import async_playwright,expect
async def run(b,base,path):
 v3=path=='/v3/'
 c=await b.new_context(viewport={'width':820,'height':1180},service_workers='block')
 await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
 p=await c.new_page(); errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 await p.goto(base+path)
 await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 if v3:
  await p.locator('[data-do="setup:minnesota"]').click();await p.locator('[data-do="start"]').click()
 else:
  if path=='/v4/':
   await p.locator('#changeGameBtn').click();await p.locator('#gameTypeGrid [data-game-value="minnesota"]').click()
  else: await p.locator('#gameType').evaluate("(el)=>{el.value='minnesota';el.dispatchEvent(new Event('change',{bubbles:true}))}")
  await p.locator('#startGameBtn').click()
 hit=p.locator('[data-do="mark:18:1"]' if v3 else '[data-target="18"][data-multiplier="1"]')
 enter=p.locator('[data-do="enter"]' if v3 else '#enterBtn')
 for _ in range(2):
  for i in range(3):await hit.click()
  await enter.click();await p.wait_for_timeout(1100)
 # Inject synthetic detector readings through game's actual pending-dart adapter.
 result=await p.evaluate("""async v3=>{
  let g, add;
  if(v3){let omni=await import('./omni/omni-v3.js?v=20261226-121-tic-polish');g=omni.currentGame();add=d=>omni.engine().dart(d)}
  else{
   let state=await import('./js/state.js'),cricket=await import('./js/cricket.js'),omni=await import('./js/omni/omni-minnesota.js');g=state.game;
   add=d=>cricket.replacePendingDarts(omni.addDart(g.pendingDarts,d,{targets:g.cricketTargets,marks:Object.fromEntries(g.cricketTargets.map(t=>[t,g.players[g.currentPlayer].cricketData[t].marks])),opponentOpen:Object.fromEntries(g.cricketTargets.map(t=>[t,g.players.some((p,i)=>i!==g.currentPlayer&&!p.cricketData[t].closed)])),points:g.cricketPoints,thrower:null},omni.DEFAULT_SETTINGS));
  }
  if(!g.players.every(p=>p.cricketData['18'].closed))throw Error('18 not closed on both sides');
  for(let i=0;i<3;i++)add({n:18,m:1});
  return {pending:g.pendingDarts,player:g.currentPlayer,score:g.players[g.currentPlayer].score}
 }""",v3)
 assert len(result['pending'])==1 and result['pending'][0]['target']=='Bed',result
 assert result['pending'][0]['omni']['forcedBed'],result
 await p.wait_for_timeout(650)
 await expect(p.get_by_role('button',name='Keep the darts')).to_have_count(0)
 await enter.click()
 posted=await p.evaluate("""async ({v3,player})=>{let g=v3?(await import('./omni/omni-v3.js?v=20261226-121-tic-polish')).currentGame():(await import('./js/state.js')).game;return {mark:g.players[player].cricketData.Bed.marks,score:g.players[player].score,pending:g.pendingDarts.length}}""",{'v3':v3,'player':result['player']})
 assert posted=={'mark':1,'score':result['score'],'pending':0},(path,result,posted)
 assert not errors,(path,errors)
 print('PASS',path,'both 18s closed; automatic Bed, no choice, one Bed mark, no points',flush=True)
 await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  await asyncio.gather(*(run(b,base,p) for p in PATHS))
  await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=Path(__file__).resolve().parents[1])) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
