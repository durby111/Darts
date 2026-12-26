"""Isolated actual scoring UI: active player only, slow cycle, reduced motion, turn handoff."""
import asyncio, os, functools, threading
from pathlib import Path
from scoring_account import Server,Quiet,PATHS
from playwright.async_api import async_playwright,expect
async def check(b,base,path,kind,reduced):
    v3=path=='/v3/'
    c=await b.new_context(viewport={'width':820,'height':1180},reduced_motion='reduce' if reduced else 'no-preference',service_workers='block')
    await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
    p=await c.new_page()
    errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    await p.goto(base+path)
    await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
    if v3:
        await p.locator(f'[data-do="setup:{kind}"]').click();await p.locator('[data-do="start"]').click()
        cards=p.locator('.scoreboard .score:visible')
        active=p.locator('.scoreboard .score.on:visible')
    else:
        if path=='/v4/':
            await p.locator('#changeGameBtn').click();await p.locator(f'#gameTypeGrid [data-game-value="{kind}"]').click()
        else:await p.locator('#gameType').evaluate("(el,id)=>{el.value=id;el.dispatchEvent(new Event('change',{bubbles:true}))}",kind)
        await p.locator('#startGameBtn').click();await expect(p.locator('#gameScreen')).to_be_visible()
        cards=p.locator('#gameScreen .player-header:visible')
        active=p.locator('#gameScreen .player-header.active:visible')
    await expect(active).to_have_count(1)
    first=await active.inner_text()
    assert await cards.count()>=2
    stats=await active.evaluate("""(el, reduced)=>{
      const a=el.getAnimations().find(x=>x.animationName==='blake-current-turn-breathe'), before=el.getBoundingClientRect();
      const name=getComputedStyle(el).animationName;
      if(reduced)return {name,anim:!!a,outline:getComputedStyle(el).outlineStyle};
      if(!a)return {name,anim:false};
      a.pause();a.currentTime=0;const low=getComputedStyle(el).filter;
      a.currentTime=2600;const high=getComputedStyle(el).filter;
      const after=el.getBoundingClientRect();a.play();
      return {name,anim:true,low,high,duration:a.effect.getTiming().duration,unchanged:before.width===after.width&&before.height===after.height&&before.y===after.y};
    }""",reduced)
    if reduced:assert not stats['anim'] and stats['outline']=='solid',stats
    else:assert stats['anim'] and stats['duration']==5200 and stats['low']!=stats['high'] and stats['unchanged'],stats
    inactive=await cards.evaluate_all("(els)=>els.filter(e=>!e.matches('.active,.on')).every(e=>!e.getAnimations().some(a=>a.animationName==='blake-current-turn-breathe'))")
    assert inactive
    if kind=='501':
        await p.locator('[data-do="q:60"]' if v3 else '[data-quick="60"]').click()
        await expect(active).to_have_count(1)
        await expect(active).not_to_have_text(first)
        if not reduced:assert await active.evaluate("el=>el.getAnimations().some(a=>a.animationName==='blake-current-turn-breathe')")
    assert not errors,(path,kind,errors)
    print('PASS',path,kind,'reduced' if reduced else 'normal',stats,flush=True)
    await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  for kind,reduced in [('501',False),('minnesota',False),('121',False),('baseball',False),('501',True)]:
   await asyncio.gather(*(check(b,base,p,kind,reduced) for p in PATHS))
  await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=Path(__file__).resolve().parents[1])) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
