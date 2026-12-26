"""Committed mark sparkle follows the current human/team member only; no pending glints."""
import asyncio,os,functools,threading
from pathlib import Path
from scoring_account import PATHS,Server,Quiet
from playwright.async_api import async_playwright,expect
async def run(b,base,path,kind,reduced=False):
 v3=path=='/v3/';team=kind=='teamcricket'
 c=await b.new_context(viewport={'width':820,'height':1180},reduced_motion='reduce' if reduced else 'no-preference',service_workers='block')
 await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
 p=await c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 await p.goto(base+path);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 if v3:
  await p.locator(f'[data-do="setup:{kind}"]').click()
  await p.locator('[data-do="start"]').click()
 else:
  if path=='/v4/':
   await p.locator('#changeGameBtn').click();await p.locator(f'#gameTypeGrid [data-game-value="{kind}"]').click()
  else:await p.locator('#gameType').evaluate("(el,id)=>{el.value=id;el.dispatchEvent(new Event('change',{bubbles:true}))}",kind)
  await p.locator('#startGameBtn').click()
 async def glints(expected):
  if v3:
   nodes=p.locator('.mark-glint')
   await expect(nodes).to_have_count(expected)
   assert await nodes.evaluate_all("(els)=>els.every(e=>e.closest('.wing.on'))")
   if expected:assert await nodes.first.evaluate("(el,r)=>r?getComputedStyle(el).animationName==='none':getComputedStyle(el).animationName==='blake-mark-glint'",reduced)
  else:
   nodes=p.locator( '.team-cricket-mark-cell .mark' if team else '.cricket-cell .mark')
   found=await nodes.evaluate_all("""(els,r)=>els.filter(e=>getComputedStyle(e,'::after').content!=='none'&&getComputedStyle(e,'::after').content!=='normal').map(e=>({active:!!e.closest('.cricket-cell.active,.team-cricket-mark-cell.active'),pending:e.classList.contains('pending'),hasSvg:!!e.querySelector('svg'),animation:getComputedStyle(e,'::after').animationName}))""",reduced)
   assert len(found)==expected,(path,expected,found)
   assert all(x['active'] and not x['pending'] and x['hasSvg'] and x['animation']==('none' if reduced else 'blake-mark-glint') for x in found),found
 async def hit(target):
  sel=f'[data-do="mark:{target}:1"]' if v3 else (f'[data-team-cricket-target="{target}"][data-team-cricket-mult="1"]' if team else f'[data-target="{target}"][data-multiplier="1"]')
  await p.locator(sel).click()
 async def end():
  await p.locator('[data-do="enter"]' if v3 else '#teamCricketEnterBtn' if team else '#enterBtn').click()
  await p.wait_for_timeout(200)
 await glints(0)
 await hit(20);await glints(0);await end();await glints(0)
 await hit(19);await glints(0);await end()
 if team:
  await glints(0)
  await hit(18);await end();await glints(0)
  await hit(17);await end();await glints(1)
 else:
  await glints(1);await hit(18);await glints(1);await end();await glints(1)
 assert not errors,(path,kind,errors)
 print('PASS',path,kind,'reduced' if reduced else 'normal','active earned marks only',flush=True)
 await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  for kind,reduced in [('cricket',False),('minnesota',False),('cricket',True)]:
   await asyncio.gather(*(run(b,base,p,kind,reduced) for p in PATHS))
  await run(b,base,'/v3/','teamcricket')
  await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=Path(__file__).resolve().parents[1])) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
