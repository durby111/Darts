"""Check distinct Chicago defaults and actual Omni opening handling, using mocked board transport."""
import asyncio,functools,os,threading
from pathlib import Path
from urllib.parse import urlparse
from scoring_account import PATHS,Server,Quiet,APP,AUTH
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
SOCKET='''
export function io(){
 const listeners={}; const s={connected:false,io:{on(){},removeAllListeners(){}},on(type,fn){listeners[type]=fn;return s},removeAllListeners(){},disconnect(){s.connected=false},emit(type,payload){(window.__commands ||= []).push(JSON.parse(payload).command)}};
 window.__boardEvent=data=>listeners.message?.(data);
 setTimeout(()=>{s.connected=true;listeners.connect?.()},25);
 return s;
}
'''
async def run(b,base,path,mode,override=False):
 v3=path=='/v3/'
 c=await b.new_context(viewport={'width':820,'height':1180},service_workers='block')
 if not override:
  await c.add_init_script("""localStorage.setItem('qa-omni-email','local-test@example.test');localStorage.setItem('blakeout_omni_host','192.168.0.10');localStorage.setItem('blakeout_omni_on','1')""")
 async def route(r):
  u=urlparse(r.request.url)
  if r.request.url.startswith(base):
   if u.path.endswith('/socket.io.esm.min.js'):return await r.fulfill(status=200,content_type='text/javascript',body=SOCKET)
   return await r.continue_()
  if u.netloc=='www.gstatic.com' and u.path.endswith('/firebase-app.js'):return await r.fulfill(status=200,content_type='text/javascript',body=APP,headers={'Access-Control-Allow-Origin':'*'})
  if u.netloc=='www.gstatic.com' and u.path.endswith('/firebase-auth.js'):return await r.fulfill(status=200,content_type='text/javascript',body=AUTH,headers={'Access-Control-Allow-Origin':'*'})
  return await r.abort()
 await c.route('**/*',route)
 p=await c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 await p.goto(base+path);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 if v3:
  await p.locator('[data-do="setup:chicago"]').click();await expect(p.locator('[data-field="finish"]')).to_have_count(0);await p.locator('[data-do="start"]').click()
 else:
  if path=='/v4/':
   await p.locator('#changeGameBtn').click();await p.locator('#gameTypeGrid [data-game-value="chicago"]').click()
  else:await p.locator('#gameType').evaluate("(el)=>{el.value='chicago';el.dispatchEvent(new Event('change',{bubbles:true}))}")
  await expect(p.locator('#finishTypeOptions')).to_be_hidden()
  await p.locator('#startGameBtn').click()
 async def state():
  if v3:return await p.evaluate("async()=>JSON.parse(JSON.stringify((await import('./omni/omni-v3.js')).currentGame()))")
  return await p.evaluate("async()=>JSON.parse(JSON.stringify((await import('./js/state.js')).game))")
 def sel(m):return p.locator(f'[data-field="chicagoFinish.{m}"]' if v3 else f'#chicagoFinish{m}')
 await expect(sel('301')).to_have_value('double-in-out');await expect(sel('501')).to_have_value('double-out')
 shots=os.getenv('CORK_SHOTS')
 if shots and mode=='301' and not override:await p.screenshot(path=str(Path(shots)/('rules-'+path.strip('/').replace('/','-')+'-820.png')))
 if override:
  # Changing each game's rule only affects that game; persists across reload.
  await sel('301').select_option('open');await expect(sel('501')).to_have_value('double-out')
  await p.reload()
  if not v3:await p.locator('#resumeGameBtn').first.click()
  await expect(sel('301')).to_have_value('open');await expect(sel('501')).to_have_value('double-out')
 else:
  await p.wait_for_function("window.__commands?.includes('info')")
  await p.get_by_role('button',name='Cork for starter',exact=False).click()
  await p.wait_for_function("window.__commands?.includes('StartGame')")
  await expect(p.locator('#corkConnection')).to_contain_text('Omni connected')
  await p.evaluate("""()=>window.__boardEvent({responseType:'throw',dartIndex:0,fieldHit:18,multiplier:1,coordinate_rho:20,coordinate_theta:.5})""")
  await expect(p.locator('.cork-distance').first).to_have_text('20.0 mm')
  assert (await p.evaluate("window.__commands.filter(x=>x==='AllThrown').length"))==0
  await p.evaluate("""()=>window.__boardEvent({responseType:'throw',dartIndex:1,fieldHit:18,multiplier:1,coordinate_rho:10,coordinate_theta:.8})""")
  assert (await p.evaluate("window.__commands.filter(x=>x==='AllThrown').length"))==1
  await expect(p.locator('#corkAccept')).to_be_hidden()
  await p.evaluate("()=>window.__boardEvent({responseType:'playerchange'})")
  await p.locator('#corkAccept').click()
  assert 'Interrupt' in await p.evaluate('window.__commands')
 await p.locator(f'[data-do="choose:{mode}"]' if v3 else f'[data-chicago="{mode}"]').click()
 game=await state();player=game['currentPlayer']
 assert game['finishType']==('open' if override else 'double-in-out' if mode=='301' else 'double-out')
 if not override:
  assert player==1
  await p.wait_for_function("window.__commands.filter(x=>x==='StartGame').length>=2")
  # Single opens 501, but cannot score in 301 until a double.
  await p.evaluate("""()=>window.__boardEvent({responseType:'throw',dartIndex:0,fieldHit:20,multiplier:1,coordinate_rho:55,coordinate_theta:1.57})""")
  await p.evaluate("()=>window.__boardEvent({responseType:'playerchange'})")
  game=await state()
  assert game['players'][player]['score']==(301 if mode=='301' else 481),(path,mode,game['players'][player]['score'])
  # A double actually opens the 301 leg.
  await p.wait_for_timeout(800)
  if mode=='301':
   now=game['currentPlayer']
   await p.evaluate("""()=>window.__boardEvent({responseType:'throw',dartIndex:0,fieldHit:20,multiplier:2,coordinate_rho:165,coordinate_theta:1.57})""")
   await p.evaluate("()=>window.__boardEvent({responseType:'playerchange'})")
   game=await state();assert game['players'][now]['score']==261
  # Set a synthetic 20 remaining; hitting single 20 is a bust in both modes.
  await p.wait_for_timeout(800)
  await p.evaluate("""async v3=>{let g=v3?(await import('./omni/omni-v3.js')).currentGame():(await import('./js/state.js')).game;g.players[g.currentPlayer].score=20}""",v3)
  game=await state();now=game['currentPlayer']
  await p.evaluate("""()=>window.__boardEvent({responseType:'throw',dartIndex:0,fieldHit:20,multiplier:1,coordinate_rho:55,coordinate_theta:1.57})""")
  await p.evaluate("()=>window.__boardEvent({responseType:'playerchange'})")
  game=await state();assert game['players'][now]['score']==20,(mode,path,game['players'][now]['score'])
 assert not errors,(path,mode,errors)
 print('PASS',path,mode,'independent saved override' if override else 'cork transport + correct opening',flush=True)
 await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  for mode,override in [('301',False),('501',False),('301',True)]:
   await asyncio.gather(*(run(b,base,p,mode,override) for p in PATHS))
  await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
