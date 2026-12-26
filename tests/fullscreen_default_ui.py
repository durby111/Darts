"""Actual deployed entry points, isolated Chromium; no provider/Omni traffic."""
import asyncio,functools,os,threading
from pathlib import Path
from urllib.parse import urlparse
from scoring_account import PATHS,Server,Quiet,APP,AUTH
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
OUT=Path(os.environ.get('BLAKEOUT_FULLSCREEN_OUTPUT','/tmp'))
async def make(b,base,width,height,unsupported=False):
 c=await b.new_context(viewport={'width':width,'height':height},screen={'width':width,'height':height},has_touch=width<1000,service_workers='block',reduced_motion='reduce')
 async def route(r):
  u=urlparse(r.request.url)
  if r.request.url.startswith(base):return await r.continue_()
  if u.netloc=='www.gstatic.com' and u.path.endswith('/firebase-app.js'):return await r.fulfill(status=200,content_type='text/javascript',body=APP,headers={'Access-Control-Allow-Origin':'*'})
  if u.netloc=='www.gstatic.com' and u.path.endswith('/firebase-auth.js'):return await r.fulfill(status=200,content_type='text/javascript',body=AUTH,headers={'Access-Control-Allow-Origin':'*'})
  return await r.abort()
 await c.route('**/*',route)
 if unsupported:
  await c.add_init_script("""Object.defineProperty(document,'fullscreenEnabled',{value:false});Object.defineProperty(Element.prototype,'requestFullscreen',{value:undefined});Object.defineProperty(Element.prototype,'webkitRequestFullscreen',{value:undefined});""")
 return c
async def run(b,base,path,width,height,unsupported=False,game='501'):
 c=await make(b,base,width,height,unsupported);p=await c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 await p.goto(base+path);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=15000)
 v3=path=='/v3/'
 if v3:
  await p.locator(f'[data-do="setup:{game}"]').click();await p.locator('[data-do="start"]').click()
 else:
  if path=='/v4/' and game!='501':
   await p.locator('#changeGameBtn').click();await p.locator(f'#gameTypeGrid [data-game-value="{game}"]').click()
  elif path=='/v2/dev/' and game!='501':await p.locator('#gameType').evaluate("(el,g)=>{el.value=g;el.dispatchEvent(new Event('change',{bubbles:true}))}",game)
  await p.locator('#startGameBtn').click()
 btn=p.locator('[data-blake-fullscreen]:visible')
 await expect(btn).to_have_count(1)
 await expect(btn).to_have_attribute('aria-label','Full screen')
 score=p.locator('.scoreboard .score strong').first if v3 else p.locator('#homeScore')
 initial=await score.inner_text()
 digit=p.locator('[data-do="key:2"]' if v3 else '[data-digit="2"]')
 await digit.click()
 async def state():return await p.evaluate("""async(v3)=>JSON.stringify(v3?(await import('./omni/omni-v3.js')).currentGame():(await import('./js/state.js')).game)""",v3)
 before=await state();pending=await score.inner_text()
 await btn.click()
 if unsupported:
  await expect(p.locator('#blakeFullscreenStatus')).to_contain_text('unavailable')
  await expect(btn).to_have_attribute('aria-pressed','false')
  assert await state()==before
 else:
  await expect(btn).to_have_attribute('aria-pressed','true',timeout=8000)
  await expect(btn).to_have_attribute('aria-label','Exit full screen')
  assert await p.evaluate('document.fullscreenElement===document.documentElement')
  assert await state()==before
  geom=await p.evaluate("""()=>{const box=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}};const visible=[...document.querySelectorAll('[data-blake-fullscreen],#menuBtn,.omni-chip,.blake-account-chip,[data-do="pause"],[data-do="enter"],#x01EnterBtn')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden');return {w:innerWidth,h:innerHeight,sw:document.documentElement.scrollWidth,controls:visible.map(e=>({tag:e.getAttribute('aria-label')||e.id||e.textContent.trim(),...box(e)}))}}""")
  assert geom['sw']<=geom['w']+2,geom
  assert all(e['left']>=-2 and e['right']<=geom['w']+2 and e['top']>=-2 and e['bottom']<=geom['h']+2 for e in geom['controls']), (path,width,game,geom)
  s=path.strip('/').replace('/','-');await p.screenshot(path=str(OUT/f'fullscreen-{s}-{width}-{game}.png'))
  await btn.click();await expect(btn).to_have_attribute('aria-pressed','false');assert not await p.evaluate('!!document.fullscreenElement')
  assert await state()==before
  await btn.click();await expect(btn).to_have_attribute('aria-pressed','true');await p.evaluate('document.exitFullscreen()');await expect(btn).to_have_attribute('aria-pressed','false')
  assert await state()==before
 await expect(score).to_have_text(pending)
 await p.locator('[data-do="key:0"]' if v3 else '[data-digit="0"]').click()
 await p.locator('[data-do="enter"]' if v3 else '#x01EnterBtn').click()
 await expect(score).to_have_text(str(int(initial)-20))
 assert not errors,(path,width,game,errors)
 print('PASS',path,width,height,game,'unsupported' if unsupported else 'native enter/exit + browser exit + score continuity',flush=True)
 await c.close()
async def cricket(b,base,path,width,height):
 c=await make(b,base,width,height);p=await c.new_page();v3=path=='/v3/'
 await p.goto(base+path);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=15000)
 if v3:
  await p.locator('[data-do="setup:cricket"]').click();await p.locator('[data-do="start"]').click()
 else:
  if path=='/v4/':
   await p.locator('#changeGameBtn').click();await p.locator('#gameTypeGrid [data-game-value="cricket"]').click()
  else:await p.locator('#gameType').evaluate("(el)=>{el.value='cricket';el.dispatchEvent(new Event('change',{bubbles:true}))}")
  await p.locator('#startGameBtn').click()
 btn=p.locator('[data-blake-fullscreen]:visible')
 async def state():return await p.evaluate("""async(v3)=>JSON.stringify(v3?(await import('./omni/omni-v3.js')).currentGame():(await import('./js/state.js')).game)""",v3)
 hit=p.locator('[data-do="mark:18:1"]' if v3 else '[data-target="18"][data-multiplier="1"]')
 for _ in range(3):await hit.click()
 before=await state()
 await btn.click();await expect(btn).to_have_attribute('aria-pressed','true')
 assert await state()==before
 await expect(p.locator('[data-do="enter"]' if v3 else '#enterBtn')).to_be_visible()
 assert await p.evaluate('document.documentElement.scrollWidth <= innerWidth+2')
 await p.screenshot(path=str(OUT/f'fullscreen-{path.strip("/").replace("/","-")}-{width}-cricket.png'))
 await btn.click();await expect(btn).to_have_attribute('aria-pressed','false')
 assert await state()==before
 print('PASS',path,width,height,'cricket fullscreen and unchanged game',flush=True)
 await c.close()
async def root_test(b,base):
 c=await make(b,base,820,1180);p=await c.new_page()
 await p.goto(base+'/');await p.wait_for_url(base+'/v3/');await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 await expect(p.locator('.blake-versions [aria-current="page"]')).to_have_text('V3')
 await p.locator('.blake-versions a[href="/v2/dev/"]').click();await p.wait_for_url(base+'/v2/dev/');await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 await p.locator('.blake-versions a[href="/v4/"]').click();await p.wait_for_url(base+'/v4/');await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 await p.locator('#blakeoutVersions a[href="/v3/"]').click();await p.wait_for_url(base+'/v3/');await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 # Existing V3 match keeps score across a direct version switch and default entry.
 await p.locator('[data-do="setup:501"]').click();await p.locator('[data-do="start"]').click()
 await p.locator('[data-do="key:2"]').click();await p.locator('[data-do="key:0"]').click();await p.locator('[data-do="enter"]').click()
 await expect(p.locator('.scoreboard .score strong').first).to_have_text('481')
 await p.goto(base+'/v2/dev/');await p.wait_for_url(base+'/v2/dev/');await p.goto(base+'/index.html');await p.wait_for_url(base+'/v3/')
 await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 await p.locator('main [data-do="resume"]').click();await expect(p.locator('.scoreboard .score strong').first).to_have_text('481')
 print('PASS root/default index.html V3, explicit V2/V4 switch, separate retained V3 match',flush=True)
 await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  for width,height in [(820,1180),(390,844),(1280,900)]:
   if os.getenv("FS_ROOT_ONLY") or os.getenv("FS_CRICKET_ONLY"):continue
   for path in PATHS:await run(b,base,path,width,height)
  if not os.getenv("FS_ROOT_ONLY") and not os.getenv("FS_CRICKET_ONLY"):
   for path in PATHS:await run(b,base,path,390,844,True)
  if not os.getenv("FS_ROOT_ONLY") and not os.getenv("FS_CRICKET_ONLY"):
   for path in PATHS:await run(b,base,path,390,844,False,'121')
  if not os.getenv('FS_ROOT_ONLY'):
   for width,height in [(390,844),(820,1180)]:
    for path in PATHS:await cricket(b,base,path,width,height)
  await root_test(b,base);await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
