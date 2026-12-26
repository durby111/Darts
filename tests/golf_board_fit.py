"""V4 real golf UI: map coordinate containment and scoring controls."""
import asyncio,functools,os,threading
from pathlib import Path
from scoring_account import Server,Quiet
from playwright.async_api import async_playwright,expect
ROOT=Path(os.environ.get('GOLF_TEST_ROOT',Path(__file__).resolve().parents[1]))
CAPTURE=Path(os.environ['GOLF_QA']) if os.getenv('GOLF_QA') else None
EXPECT_CROP=os.getenv('GOLF_EXPECT_CROP')=='1'
async def run(browser,base,width,height,variant):
 c=await browser.new_context(viewport={'width':width,'height':height},service_workers='block')
 await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
 p=await c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 await p.goto(base+'/v4/');await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 if await p.locator('#changeGameBtn').is_visible():await p.locator('#changeGameBtn').click()
 await p.locator('#gameTypeGrid [data-game-value="golf"]').click()
 await p.locator('#golfVariant').select_option(variant)
 await p.locator('#startGameBtn').click()
 score=8 if variant=='stableford' else 6
 total=9 if variant=='9hole' else 18
 holes=[1,5,9] if total==9 else [1,5,9,11,14,18]
 async def state():
  return await p.evaluate("async()=>JSON.parse(JSON.stringify((await import('./js/state.js')).game))")
 clipped=[]
 for hole in range(1,total+1):
  await expect(p.locator('#targetValue')).to_have_text(str(hole))
  await expect(p.locator('#targetBoard svg text.on')).to_have_text(str(hole))
  await expect(p.locator('#targetHint')).to_contain_text('Highest wins.' if variant=='stableford' else 'Lowest wins.')
  if hole==1 or hole in holes:
   m=await p.evaluate("""()=>{
     const svg=document.querySelector('#targetBoard svg'),main=document.querySelector('#targetGameMain').getBoundingClientRect(),
       text=document.querySelector('#targetBoard svg text.on'),target=text.getBoundingClientRect(),
       matrix=svg.getScreenCTM(),point=(x,y)=>new DOMPoint(x,y).matrixTransform(matrix),
       tl=point(0,0),br=point(200,200),controls=[...document.querySelectorAll('#targetGameControls button')].filter(b=>getComputedStyle(b).display!=='none').map(b=>{let r=b.getBoundingClientRect();return {id:b.id,left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height,reachable:document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2)?.closest('button')===b}}),
       within=(r)=>r.left>=main.left-1&&r.right<=main.right+1&&r.top>=main.top-1&&r.bottom<=main.bottom+1;
     let board={left:tl.x,right:br.x,top:tl.y,bottom:br.y};
     return {board,main:{left:main.left,right:main.right,top:main.top,bottom:main.bottom},fit:within(board),targetFit:within(target),size:br.x-tl.x,
       controls,screen:{w:innerWidth,h:innerHeight,scroll:document.documentElement.scrollWidth}};
   }""")
   if not m['fit']:clipped.append(hole)
   if not EXPECT_CROP:
    assert m['fit'] and m['targetFit'],(width,height,variant,hole,m)
    assert m['size']>= (240 if width<=500 else 300 if height>700 else 120),(width,height,variant,hole,m)
    for ctl in m['controls']:
     # Undo may be disabled before first dart, but it remains on screen.
     assert ctl['left']>=0 and ctl['right']<=width+1 and ctl['top']>=0 and ctl['bottom']<=height+1 and ctl['width']>=44 and ctl['height']>=44 and ctl['reachable'],(width,height,variant,hole,ctl)
    assert m['screen']['scroll']<=width+1,(width,height,m)
   if CAPTURE and hole in [1,9,11,14]:
    tag='before' if EXPECT_CROP else 'after'
    await p.screenshot(path=str(CAPTURE/f'{tag}-{width}x{height}-{variant}-hole{hole}.png'))
  # Each player actually scores one of each hit type, with the documented totals.
  for player in range(2):
   for hit in ['single','double','triple']:
    await p.locator(f'#hit{hit.title()}Btn').click()
   await expect(p.locator('#targetTurnScore')).to_have_text(str(score))
   await p.locator('#targetEndTurnBtn').click()
   s=await state()
   assert s['players'][player]['score']==hole*score,(width,height,variant,hole,player,s['players'])
 s=await state(); assert s['golf']['currentHole']==total+1
 if EXPECT_CROP:
  assert clipped,(width,height,variant,'expected prior crop did not occur')
  print('REPRODUCED',width,height,variant,'cropped whole board for holes',clipped,flush=True)
 else: print('PASS',width,height,variant,'full board throughout; reachable controls; correct scoring in all',total,'holes',flush=True)
 assert not errors,(width,height,variant,errors)
 await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  for width,height in [(390,844),(820,1180),(844,390),(1280,900)]:
   if EXPECT_CROP and width not in [390,820]:continue
   if os.getenv('GOLF_WIDTH') and int(os.environ['GOLF_WIDTH'])!=width:continue
   variants=['18hole'] if EXPECT_CROP else ['18hole','9hole','stableford']
   await asyncio.gather(*(run(b,base,width,height,v) for v in variants))
  await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
