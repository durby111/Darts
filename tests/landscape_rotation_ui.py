"""Exercise real orientation change with an in-flight scoring entry."""
import asyncio,functools,os,threading
from pathlib import Path
from scoring_account import PATHS,Server,Quiet
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
OUT=Path(os.environ.get('BLAKEOUT_FULLSCREEN_OUTPUT','/tmp'))
async def case(b,base,path,mode,w,h):
 c=await b.new_context(viewport={'width':h,'height':w},has_touch=True,service_workers='block',reduced_motion='reduce')
 await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
 p=await c.new_page();v3=path=='/v3/';numeric=mode in ('121','501')
 await p.goto(base+path);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=15000)
 if v3:
  await p.locator(f'[data-do="setup:{mode}"]').click();await p.locator('[data-do="start"]').click()
 else:
  if path=='/v4/':
   if await p.locator('#changeGameBtn').is_visible():await p.locator('#changeGameBtn').click()
   await p.locator(f'#gameTypeGrid [data-game-value="{mode}"]').click()
  else:await p.locator('#gameType').evaluate("(el,g)=>{el.value=g;el.dispatchEvent(new Event('change',{bubbles:true}))}",mode)
  await p.locator('#startGameBtn').click()
 hit=lambda n:p.locator(f'[data-do="mark:{n}:1"]' if v3 else f'[data-target="{n}"][data-multiplier="1"]')
 digit=lambda n:p.locator(f'[data-do="key:{n}"]' if v3 else f'[data-digit="{n}"]')
 if numeric:await digit(2).click()
 else:await hit(20).click()
 async def state():return await p.evaluate("""async(v3)=>JSON.stringify(v3?(await import('./omni/omni-v3.js')).currentGame():(await import('./js/state.js')).game)""",v3)
 before=await state();await p.set_viewport_size({'width':w,'height':h});await p.wait_for_timeout(200)
 assert await state()==before,('state changed',path,mode,w,h)
 selector='[data-do="key:0"]' if v3 else '[data-digit="0"]'
 if not numeric:selector=','.join((f'[data-do="mark:{x}:1"]' if v3 else f'[data-target="{x}"][data-multiplier="1"]') for x in [20,19,18,17,16,15,'Bull','Triples','Doubles','Bed'])
 geom=await p.evaluate("""({selector})=>{const rect=e=>{const r=e.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),b:Math.round(r.bottom),r:Math.round(r.right)}};
 const els=[...document.querySelectorAll(selector)].filter(e=>e.getClientRects().length);
 return {vw:innerWidth,vh:innerHeight,sw:document.documentElement.scrollWidth,els:els.map(rect),scroll:document.documentElement.scrollHeight,
  fs:rect(document.querySelector('[data-blake-fullscreen]'))}
 }""",{'selector':selector})
 await p.screenshot(path=str(OUT/f'landscape-{path.strip("/").replace("/","-")}-{w}x{h}-{mode}.png'))
 print('GEOMETRY',path,mode,w,h,geom,flush=True)
 # Actual tap on the lowest target and submit ensures no blocked/unreachable control.
 if mode=='minnesota':
  last=p.locator('[data-do="mark:Bed:1"]' if v3 else '[data-target="Bed"][data-multiplier="1"]')
  if await last.count()==0:last=p.locator('.duelRow').last.locator('button').first if v3 else p.locator('.cricket-row').last.locator('button').first
  await last.scroll_into_view_if_needed(timeout=3500)
  assert await last.evaluate("""el=>{const r=el.getBoundingClientRect(),p=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return p===el||el.contains(p)}"""),('bed control obscured',path,w,h)
 if numeric:
  await digit(0).click(timeout=3500);await p.locator('[data-do="enter"]' if v3 else '#x01EnterBtn').click(timeout=3500)
  s=p.locator('.scoreboard .score strong').first if v3 else p.locator('#homeScore')
  await expect(s).to_have_text('101' if mode=='121' else '481')
 else:
  await hit(15).click(timeout=3500);await hit(18).click(timeout=3500);await p.locator('[data-do="enter"]' if v3 else '#enterBtn').click(timeout=3500)
  assert await state()!=before
 after=await state();await p.set_viewport_size({'width':h,'height':w});await p.wait_for_timeout(150);assert await state()==after
 print('PASS',path,w,h,mode,'rotate/tap/commit/rotate',flush=True)
 await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  failures=[]
  for w,h in [(1180,820),(844,390),(1280,900)]:
   if os.getenv('LANDSCAPE_WIDTH') and w!=int(os.environ['LANDSCAPE_WIDTH']):continue
   for mode in ['minnesota','cricket','121']:
    if os.getenv('LANDSCAPE_MODE') and mode!=os.environ['LANDSCAPE_MODE']:continue
    for path in PATHS:
     if os.getenv('LANDSCAPE_PATH') and path!=os.environ['LANDSCAPE_PATH']:continue
     try:await case(b,base,path,mode,w,h)
     except Exception as e:failures.append((path,mode,w,h,str(e)));print('FAIL',path,w,h,mode,str(e),flush=True)
  await b.close()
  if failures:raise SystemExit(f'{len(failures)} cases failed')
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
