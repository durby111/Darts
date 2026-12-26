"""Actual co-op 121 UI, synthetic dense and dispersed Omni throws, zoom/pan."""
import asyncio,functools,os,threading,math
from pathlib import Path
from scoring_account import PATHS,Server,Quiet
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
ORDER=[20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5]
def angle(n):return math.pi/2-ORDER.index(n)*math.pi/10
async def run(b,base,path,width,height):
 v3=path=='/v3/'
 c=await b.new_context(viewport={'width':width,'height':height},has_touch=width<=820,service_workers='block')
 await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
 p=await c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 await p.goto(base+path);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 if v3:
  await p.locator('[data-do="setup:121"]').click();await p.locator('[data-field="game121Mode"]').select_option('coop')
  for i,n in enumerate(['Clustered','Dispersed']):
   await p.locator(f'[data-field="name.p.{i}"]').fill(n);await p.locator(f'[data-field="name.p.{i}"]').press('Tab')
  await p.locator('[data-do="start"]').click()
 else:
  if path=='/v4/':
   if await p.locator('#changeGameBtn').is_visible():await p.locator('#changeGameBtn').click()
   await p.locator('#gameTypeGrid [data-game-value="121"]').click()
  else:await p.locator('#gameType').evaluate("el=>{el.value='121';el.dispatchEvent(new Event('change',{bubbles:true}))}")
  await p.locator('#game121Mode').select_option('coop')
  await p.locator('#player1').fill('Clustered');await p.locator('#player2').fill('Dispersed')
  await p.locator('#startGameBtn').click()
 async def state():
  return await p.evaluate("async v=>JSON.parse(JSON.stringify(v?(await import('./omni/omni-v3.js')).currentGame():(await import('./js/state.js')).game))",v3)
 async def event(data):
  return await p.evaluate("async data=>(await import([...document.scripts].find(s=>s.src.includes('/omni/omni-board.js')).src)).handleMessage(data)",data)
 for visit in range(8):
  s=await state()
  who=s['teams'][0]['rotationIndex']
  assert who==visit%2,(path,width,visit,who)
  nrs=[1,1,1] if who==0 else [2,3,4]
  for i,n in enumerate(nrs):
   r=78 + ((visit//2+i)%3)*3 if who==0 else [40,72,132,154][visit//2]
   theta=angle(n)+((i-1)*.02 if who==0 else 0)
   await event(dict(responseType='throw',dartIndex=i,fieldHit=n,multiplier=1,coordinate_rho=r,coordinate_theta=theta))
  assert await event(dict(responseType='playerchange'))=='committed'
  await p.wait_for_timeout(950)
 s=await state();h=s['game121']['heatmap'];assert h['0:0']['mapped']==h['0:1']['mapped']==12,(path,h)
 if v3:
  await p.locator('[data-do="pause"]').click();await p.get_by_text('Finish or discard challenge',exact=True).click();await p.locator('[data-do="end121"]').click()
 else:
  await p.locator('#menuBtn').click();await p.locator('#gameMenuEnd121Btn').click()
  if path=='/v2/dev/':await p.get_by_role('button',name='End & Show Stats').click()
 summary=p.locator('.heat121-summary');await expect(summary).to_be_visible()
 slots=summary.locator('[data-heat121-slot]');await expect(slots).to_have_count(2)
 await expect(slots.nth(0)).to_contain_text('Clustered')
 await expect(slots.nth(1)).to_contain_text('Dispersed')
 await expect(slots.nth(0)).to_contain_text('12 mapped')
 await expect(slots.nth(1)).to_contain_text('12 mapped')
 await expect(summary.locator('.heat121-legend')).to_contain_text('20+ high')
 a=slots.nth(0).locator('[data-heat121-board]');bsvg=slots.nth(1).locator('[data-heat121-board]')
 ap=float(await a.get_attribute('data-heat121-peak'));bp=float(await bsvg.get_attribute('data-heat121-peak'))
 assert ap>7.5 and .8<bp<2.5,(path,width,ap,bp)
 assert await a.locator('[data-heat121-level="7.5"]').count()==1
 assert await bsvg.locator('[data-heat121-level="2.5"]').count()==0
 # Fixed scales compare two maps rather than normalizing to each player's own peak.
 await expect(a).to_have_attribute('viewBox','-228 -228 456 456')
 first=slots.nth(0)
 await first.locator('[data-heat121-command="in"]').click()
 await expect(first.locator('[data-heat121-scale]')).to_have_text('150%')
 assert await a.get_attribute('viewBox')=='-152 -152 304 304'
 await a.focus();await a.press('=');await expect(first.locator('[data-heat121-scale]')).to_have_text('225%')
 rect_before=await a.get_attribute('viewBox');await a.press('ArrowRight');assert await a.get_attribute('viewBox')!=rect_before
 await expect(bsvg).to_have_attribute('viewBox','-228 -228 456 456')
 await a.scroll_into_view_if_needed()
 bb=await a.bounding_box();cx=bb['x']+bb['width']/2;cy=bb['y']+bb['height']/2
 before=await a.get_attribute('viewBox')
 if width<=820:
  cdp=await c.new_cdp_session(p)
  async def touch(t,pts):await cdp.send('Input.dispatchTouchEvent',{'type':t,'touchPoints':pts})
  await touch('touchStart',[{'x':cx,'y':cy,'id':1}]);await touch('touchMove',[{'x':cx-30,'y':cy+18,'id':1}]);await touch('touchEnd',[])
  assert await a.get_attribute('viewBox')!=before,(path,width,'touch pan did not move')
  before_size=float((await a.get_attribute('viewBox')).split()[2])
  await touch('touchStart',[{'x':cx-18,'y':cy,'id':1},{'x':cx+18,'y':cy,'id':2}])
  await touch('touchMove',[{'x':cx-55,'y':cy,'id':1},{'x':cx+55,'y':cy,'id':2}]);await touch('touchEnd',[])
  assert float((await a.get_attribute('viewBox')).split()[2])<before_size,(path,width,'pinch did not zoom')
 else:
  await p.mouse.move(cx,cy);await p.mouse.down();await p.mouse.move(cx-30,cy+18,steps=5);await p.mouse.up()
  assert await a.get_attribute('viewBox')!=before,(path,width,'drag did not move')
 await first.locator('[data-heat121-command="reset"]').click()
 await expect(a).to_have_attribute('viewBox','-228 -228 456 456')
 await expect(first.locator('[data-heat121-scale]')).to_have_text('100%')
 await expect(first.locator('[data-heat121-command="out"]')).to_be_disabled()
 # Verify both board cards/summary stay inside visible width; no horizontal
 # overflow; zoom controls never mutate stored heat cells.
 sizes=await p.evaluate("()=>[...document.querySelectorAll('.heat121-summary, .heat121-summary article, .heat121-summary svg')].map(el=>[el.getBoundingClientRect().width,el.scrollWidth,el.clientWidth])")
 assert all(x[0]<=width+1 and x[1]<=x[2]+1 for x in sizes),(path,width,sizes)
 assert (await state())['game121']['heatmap']==h,(path,'zoom mutated ledger')
 assert not errors,(path,errors)
 out=os.getenv('DENSITY_QA')
 if out:
  for tag,card in [('cluster',slots.nth(0)),('dispersion',slots.nth(1))]:
   await card.scroll_into_view_if_needed();await card.screenshot(path=str(Path(out)/(path.replace('/','')+'-'+str(width)+'-'+tag+'.png')))
 print('PASS',path,width,'12 actual mapped darts each; peaks',round(ap,2),round(bp,2),'independent buttons, keyboard, drag/pinch, reset and no horizontal overflow',flush=True)
 await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  for width,height in [(390,844),(820,1180),(1280,900)]:
   if os.getenv('DENSITY_WIDTH') and int(os.environ['DENSITY_WIDTH'])!=width:continue
   await asyncio.gather(*(run(b,base,path,width,height) for path in PATHS if not os.getenv('DENSITY_PATH') or os.environ['DENSITY_PATH']==path))
  await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
