"""121 configurable checkout increment, mode-aware defaults, and replay."""
import asyncio,functools,os,threading
from pathlib import Path
from scoring_account import PATHS,Server,Quiet
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
async def run(b,base,path,mode):
 v3=path=='/v3/'
 c=await b.new_context(viewport={'width':820,'height':1180},service_workers='block')
 await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
 p=await c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 await p.goto(base+path);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 if v3:
  await p.locator('[data-do="setup:121"]').click()
  fmt=p.locator('[data-field="game121Mode"]');inc=p.locator('[data-field="legWinIncrement"]')
 else:
  if path=='/v4/':await p.locator('#changeGameBtn').click();await p.locator('#gameTypeGrid [data-game-value="121"]').click()
  else:await p.locator('#gameType').evaluate("el=>{el.value='121';el.dispatchEvent(new Event('change',{bubbles:true}))}")
  fmt=p.locator('#game121Mode');inc=p.locator('#legWinIncrement121')
 await expect(inc).to_have_value('default');await expect(inc.locator('option[value="default"]')).to_have_text('Default (+5)')
 await inc.select_option('3');await fmt.select_option('highscore' if mode!='highscore' else 'split')
 await expect(inc).to_have_value('default')
 await fmt.select_option(mode)
 await expect(inc).to_have_value('default');await expect(inc.locator('option[value="default"]')).to_have_text('Default (+7)' if mode=='highscore' else 'Default (+5)')
 await inc.select_option('8')
 if not v3:
  restored=await p.evaluate("""async()=>{const s=await import('./js/state.js'),cfg=s.getCurrentConfig();s.applyConfig({...cfg,game121WinIncrement:undefined});const legacy=document.getElementById('legWinIncrement121').value;s.applyConfig(cfg);return {legacy,custom:document.getElementById('legWinIncrement121').value}}""")
  assert restored=={'legacy':'default','custom':'8'},(path,mode,restored)
 await p.locator('[data-do="start"]' if v3 else '#startGameBtn').click()
 async def state():return await p.evaluate('''async v3=>{const g=v3?(await import('./omni/omni-v3.js')).currentGame():(await import('./js/state.js')).game;return JSON.parse(JSON.stringify(g));}''',v3)
 async def event(data):return await p.evaluate('''async data=>{const board=[...document.scripts].find(s=>s.src.includes('/omni/omni-board.js')).src;return(await import(board)).handleMessage(data)}''',data)
 async def visit(darts):
  for i,(n,m) in enumerate(darts):await event(dict(responseType='throw',dartIndex=i,fieldHit=n,multiplier=m,coordinate_rho=55+i,coordinate_theta=.5+i*.1))
  assert await event(dict(responseType='playerchange'))=='committed';await p.wait_for_timeout(1700)
 s=await state();assert s['game121']['legWinIncrement']==8,(path,mode,s['game121'])
 await visit([(20,3),(11,3),(14,2)])
 expected={'vs':[129,129],'split':[129,121],'highscore':[129,117],'coop':[129]}[mode]
 s=await state();assert [x['score'] for x in s['players']]==expected and s['game121']['legWinIncrement']==8,(path,mode,s['players'])
 await p.reload()
 if not v3:await p.locator('#resumeGameBtn').first.click()
 await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 s=await state();assert [x['score'] for x in s['players']]==expected and s['game121']['legWinIncrement']==8,(path,mode,s['game121'])
 await p.evaluate("""async v3=>{let g=v3?(await import('./omni/omni-v3.js')).currentGame():(await import('./js/state.js')).game;g.game121.dartsThrown=g.game121.dartsPerLeg*g.players.length-3}""",v3)
 await visit([(0,1),(0,1),(0,1)])
 lost={'vs':[128,128],'split':[128,121],'highscore':[125,113],'coop':[129]}[mode]
 s=await state();assert [x['score'] for x in s['players']]==lost and s['game121']['legWinIncrement']==8,(path,mode,s['players'])
 if v3:
  await p.locator('[data-do="pause"]').click();await p.get_by_text('Finish or discard challenge',exact=True).click();await p.locator('[data-do="end121"]').click()
 else:
  await p.locator('#menuBtn').click();await p.locator('#gameMenuEnd121Btn').click()
  if path=='/v2/dev/':await p.get_by_role('button',name='End & Show Stats').click()
 if v3:await p.locator('[data-do="again"]').click()
 else:
  await p.locator('#game121SummaryAgainBtn').click()
  await expect(p.locator('#setupScreen')).to_be_visible()
  await expect(p.locator('#legWinIncrement121')).to_have_value('8')
  await p.locator('#startGameBtn').click()
 await p.wait_for_function('''async v3=>{const g=v3?(await import('./omni/omni-v3.js')).currentGame():(await import('./js/state.js')).game;return g.game121?.currentLeg===1}''',arg=v3)
 s=await state();assert s['game121']['legWinIncrement']==8 and s['game121']['currentLeg']==1,(path,mode,s['game121'])
 assert not errors,(path,mode,errors)
 print('PASS',path,mode,'default reset, custom +8, untouched loss, reload, replay',flush=True)
 await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  for mode in ['vs','split','highscore','coop']:await asyncio.gather(*(run(b,base,path,mode) for path in PATHS))
  await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
