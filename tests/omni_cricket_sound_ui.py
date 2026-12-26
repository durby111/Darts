"""Exercise real detector message handler and capture hit/miss sound selection.
Actual audio output is deliberately disabled and no physical board is contacted.
"""
import asyncio,functools,os,threading
from pathlib import Path
from scoring_account import PATHS,Server,Quiet
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
async def run(b,base,path,kind):
 v3=path=='/v3/'
 c=await b.new_context(viewport={'width':820,'height':1180},service_workers='block')
 async def route(r):
  url=r.request.url
  if not url.startswith(base): return await r.abort()
  if url.split('?')[0].endswith('/omni-sounds.js'):
   s=(ROOT/(url[len(base):].split('?')[0].lstrip('/'))).read_text()
   s=s.replace('play(kind) {','play(kind) { (window.__soundCalls ||= []).push(kind);')
   return await r.fulfill(status=200,content_type='application/javascript',body=s)
  return await r.continue_()
 await c.route('**/*',route)
 p=await c.new_page(); errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 await p.goto(base+path);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 if v3:
  await p.locator(f'[data-do="setup:{kind}"]').click();await p.locator('[data-do="start"]').click()
 else:
  if path=='/v4/':
   await p.locator('#changeGameBtn').click();await p.locator(f'#gameTypeGrid [data-game-value="{kind}"]').click()
  else:await p.locator('#gameType').evaluate("(el,id)=>{el.value=id;el.dispatchEvent(new Event('change',{bubbles:true}))}",kind)
  await p.locator('#startGameBtn').click()
 hit=p.locator('[data-do="mark:18:1"]' if v3 else '[data-target="18"][data-multiplier="1"]')
 enter=p.locator('[data-do="enter"]' if v3 else '#enterBtn')
 for _ in range(2):
  for i in range(3):await hit.click()
  await enter.click();await p.wait_for_timeout(1050)
 # Same public message adapter as the board, synthetic readings only.
 result=await p.evaluate("""async v3=>{
  const boardUrl=[...document.scripts].find(s=>s.src.includes('/omni/omni-board.js')).src;
  const board=await import(boardUrl);
  window.__soundCalls=[];
  for(let i=0;i<3;i++)board.handleMessage({responseType:'throw',dartIndex:i,fieldHit:18,multiplier:1,coordinate_rho:100,coordinate_theta:0.5});
  const sounds=window.__soundCalls.slice();board.handleMessage({responseType:'playerchange'});
  board.handleMessage({responseType:'throw',dartIndex:0,fieldHit:20,multiplier:1,coordinate_rho:100,coordinate_theta:0.5});
  return {sounds,open:window.__soundCalls.at(-1)};
 }""",v3)
 assert result['sounds']==(['miss','miss','hit'] if kind=='minnesota' else ['miss','miss','miss']),(path,kind,result)
 assert result['open']=='hit',(path,kind,result)
 assert not errors,(path,kind,errors)
 print('PASS',path,kind,result,flush=True)
 await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  for kind in ['cricket','minnesota']:
   await asyncio.gather(*(run(b,base,path,kind) for path in PATHS))
  await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
