import asyncio,functools,threading,os
from pathlib import Path
from scoring_account import Server,Quiet
from playwright.async_api import async_playwright,expect
async def scenario(b,base,width,height,reduced,sounds):
 c=await b.new_context(viewport={'width':width,'height':height},reduced_motion='reduce' if reduced else 'no-preference',service_workers='block')
 await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
 await c.add_init_script('''window.cues=[];const old=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(...a){window.cues.push({duration:this.buffer.duration,offset:a[1]||0,time:performance.now()});return old.apply(this,a)}''')
 p=await c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 await p.goto(base+'/v3/');await expect(p.locator('#startupNotice')).to_be_hidden(timeout=15000)
 await p.locator('[data-do="nav:Settings"]').click()
 await p.locator('[data-field="sounds"]').set_checked(sounds)
 await p.locator('[data-field="celebrations"]').set_checked(True)
 await p.locator('[data-do="nav:Play"]').first.click();await p.locator('[data-do="setup:301"]').click();await p.locator('[data-do="start"]').click()
 async def submit(n):
  for d in str(n):await p.locator(f'[data-do="key:{d}"]').click()
  await p.locator('[data-do="enter"]').click()
 await submit(180)
 el=p.locator('canvas[data-impact="MAXIMUM"]');await expect(el).to_be_visible()
 await p.wait_for_timeout(1050)
 assert await p.evaluate('''()=>{const b=document.querySelector('canvas[data-impact="MAXIMUM"]').getBoundingClientRect();return b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight}''')
 if os.environ.get('CHEER_SHOT'):await p.screenshot(path=str(Path(os.environ['CHEER_SHOT'])/f'v3-cheer-{width}-{"reduce" if reduced else "normal"}.png'))
 if reduced:
  snap=await el.evaluate('(el)=>el.toDataURL()');await p.wait_for_timeout(200);assert snap==await el.evaluate('(el)=>el.toDataURL()')
 cues=await p.evaluate('window.cues')
 if sounds: assert len(cues)==1 and abs(cues[0]['duration']-1.08)<.001 and cues[0]['offset']<.12,cues
 else: assert not cues,cues
 await expect(p.locator('.scoreboard .score strong').first).to_have_text('121')
 await expect(el).to_have_count(0,timeout=5000)
 await submit(0)
 await p.locator('[data-do="checkout:3"]').click()
 await expect(p.locator('.finish h1')).to_contain_text('wins')
 win=p.locator('canvas[data-impact="CHECKOUT"]')
 await expect(win).to_be_visible()
 await p.wait_for_timeout(700)
 if os.environ.get('CHEER_SHOT'):await p.screenshot(path=str(Path(os.environ['CHEER_SHOT'])/f'v3-cheer-win-{width}.png'))
 cues=await p.evaluate('window.cues')
 if sounds: assert len(cues)==2 and abs(cues[1]['duration']-.9)<.001,cues
 else: assert not cues
 assert not errors,errors
 print('PASS',width,height,'reduced motion',reduced,'sounds',sounds,'single cue',cues,flush=True);await c.close()
async def test(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
  await scenario(b,base,820,1180,False,True)
  await scenario(b,base,390,844,True,False)
  await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=Path(__file__).resolve().parents[1])) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try: asyncio.run(test(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
