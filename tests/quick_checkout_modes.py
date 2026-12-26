"""Synthetic low-score browser fixtures verify open, double-in, 121 and non-X01 guards."""
import asyncio, os, functools, threading
from pathlib import Path
from scoring_account import PATHS,Server,Quiet
from playwright.async_api import async_playwright,expect
async def run(b,base,path,mode):
 v3=path=='/v3/';c=await b.new_context(viewport={'width':820,'height':1180},service_workers='block')
 await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
 p=await c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 await p.goto(base+path);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 game='121' if mode=='121' else '301'
 if v3:
  await p.locator(f'[data-do="setup:{game}"]').click()
  if mode in ['open','double-in-out']: await p.locator('[data-field="finish"]').select_option(mode)
  await p.locator('[data-do="start"]').click()
 else:
  if path=='/v4/':
   await p.locator('#changeGameBtn').click();await p.locator(f'#gameTypeGrid [data-game-value="{game}"]').click()
  else: await p.locator('#gameType').evaluate("(el,game)=>{el.value=game;el.dispatchEvent(new Event('change',{bubbles:true}))}",game)
  if mode in ['open','double-in-out']: await p.locator('#finishType').evaluate("(el,mode)=>{el.value=mode;el.dispatchEvent(new Event('change',{bubbles:true}))}",mode)
  await p.locator('#startGameBtn').click()
 quick=p.locator('[data-do^="checkout:"]') if v3 else p.locator('[data-quick-checkout]')
 if mode=='double-in-out':
  await expect(quick).to_have_count(0)
 elif mode=='121':
  # 121 is a legal 3-dart double-out. The shortcut advances using the
  # existing challenge rules, not an unconditional match victory.
  await expect(quick).to_have_count(1)
  await expect(quick).to_contain_text('3 darts')
  await quick.click();await p.wait_for_timeout(800)
  if v3:
   db=await p.evaluate("JSON.parse(localStorage.getItem('flightlab.6b1c5f76.sandbox.v1'))")
   g=db['sessions'][0]['g'];assert g['game121']['legResults'] and g['log'][-1]['darts']==3
  else:
   g=await p.evaluate("async()=>{return (await import('./js/state.js')).game}")
   assert g['game121']['legResults'] or g['game121']['legsWon'][0]>=1,g['game121']
 elif mode=='open':
  # Enter 121 and an opponent turn to leave 180. No crash or impossible hint.
  for n in ('121','60'):
   for digit in n: await p.locator(f'[data-do="key:{digit}"]' if v3 else f'[data-digit="{digit}"]').click()
   await p.locator('[data-do="enter"]' if v3 else '#x01EnterBtn').click();await p.wait_for_timeout(760)
  await expect(quick).to_have_count(1);await expect(quick).to_contain_text('3 darts')
  await quick.click()
  if v3: await expect(p.locator('.finish h1')).to_contain_text('wins')
  else: await expect(p.locator('#winnerModal')).to_be_visible()
 assert not errors,(path,mode,errors)
 print('PASS',path,mode,flush=True)
 await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  for mode in ['open','double-in-out','121']: await asyncio.gather(*(run(b,base,p,mode) for p in PATHS))
  await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=Path(__file__).resolve().parents[1])) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
