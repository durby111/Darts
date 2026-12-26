"""Actual 121 setup and portrait layout on 1/2/3/4-player + co-op games."""
import asyncio,functools,os,threading
from pathlib import Path
from scoring_account import PATHS,Server,Quiet
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
OUTPUT=Path(os.environ.get('BLAKEOUT_LAYOUT_OUTPUT','/tmp'))
async def run(b,base,path,count,width,coop=False,unlimited=False,final=False):
    v3=path=='/v3/'
    c=await b.new_context(viewport={'width':width,'height':1180 if width==820 else 844},service_workers='block',reduced_motion='reduce')
    await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
    p=await c.new_page(); errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    await p.goto(base+path);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
    names=['Mike','Blake','Jane','Dale'][:count]
    if v3:
        await p.locator('[data-do="setup:121"]').click()
        if coop:await p.locator('[data-field="game121Mode"]').select_option('coop')
        else:await p.locator(f'[data-do="count:{count}"]').click()
        if unlimited:await p.locator('[data-field="length"]').select_option('infinite')
        for i,n in enumerate(names):
            f=p.locator(f'[data-field="name.p.{i}"]');await f.fill(n);await f.press('Tab')
        await p.locator('[data-do="start"]').click()
    else:
        if path=='/v4/':
            await p.locator('#changeGameBtn').click();await p.locator('#gameTypeGrid [data-game-value="121"]').click()
        else:await p.locator('#gameType').evaluate("el=>{el.value='121';el.dispatchEvent(new Event('change',{bubbles:true}))}")
        if coop:await p.locator('#game121Mode').select_option('coop')
        else:await p.locator('#numPlayers').evaluate("(el,count)=>{el.value=String(count);el.dispatchEvent(new Event('change',{bubbles:true}))}",count)
        if unlimited:await p.locator('#totalLegs121').evaluate("el=>{el.value='infinite';el.dispatchEvent(new Event('change',{bubbles:true}))}")
        for i,n in enumerate(names,1): await p.locator('#player'+str(i)).fill(n)
        await p.locator('#startGameBtn').click()
    read=p.locator('#game121Readout')
    cards=p.locator('[data-121-player]:visible')
    await expect(cards).to_have_count(count)
    await expect(read.locator('[data-121-legs-left]')).to_have_text('∞' if unlimited else '5')
    await expect(read.locator('[data-121-darts-left]')).to_have_text('12')
    for i,n in enumerate(names): await expect(cards.nth(i)).to_contain_text(n)
    if coop:
        await expect(p.locator('[data-121-average]:visible')).to_have_text(['—']*count)
        await expect(p.locator('[data-121-high-out]:visible')).to_have_text(['—']*count)
        await expect(p.locator('[data-121-team-high-out]')).to_have_text('—')
    else:
        await expect(p.locator('[data-121-start]:visible')).to_have_text(['121']*count)
        await expect(p.locator('[data-121-high]:visible')).to_have_text(['121']*count)
    await expect(cards.nth(0).locator('.g121-turn-state')).to_contain_text('Throwing')
    if not v3:
        badge=p.locator('#roundBadge')
        if path=='/v2/dev/':await expect(badge).to_have_text('121 Co-op' if coop else '121 Duel')
        else:
            await expect(badge).to_be_hidden()
            await expect(p.locator('#gameTitle')).to_have_text('121 Co-op' if coop else '121 Duel')
    geometry=await p.evaluate("""()=>{
        const box=e=>{const r=e.getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom,right:r.right}};
        const card=[...document.querySelectorAll('[data-121-player]')].filter(e=>e.getClientRects().length), read=document.getElementById('game121Readout');
        const key=document.querySelector('[data-do="key:9"], [data-digit="9"]');
        const action=document.querySelector('[data-do="miss"], #x01MissBtn');
        const counters=[...read.querySelectorAll('.g121-counter strong')];
        return {cards:card.map(box),read:box(read),fonts:counters.map(x=>parseFloat(getComputedStyle(x).fontSize)),key:box(key),action:box(action),width:innerWidth,height:innerHeight,
                overflow:[...card,read].some(e=>e.scrollWidth>e.clientWidth+3)};
    }""")
    assert all(f>=40 for f in geometry['fonts']) and geometry['read']['right']<=width+2 and geometry['read']['bottom']<=geometry['height']+2,(path,count,width,geometry)
    assert not geometry['overflow'] and geometry['action']['bottom']<=geometry['height']+2,(path,count,width,geometry)
    if count==2:
        a,bx=geometry['cards'];assert abs(a['y']-bx['y'])<2 and a['right']<=bx['x']+2,(path,geometry)
    stem=path.strip('/').replace('/','-')+f'-{width}-{count}'+('-coop' if coop else '')
    await p.screenshot(path=str(OUTPUT/(stem+'.png')))
    board=await p.evaluate("()=>[...document.scripts].find(s=>s.src.includes('/omni/omni-board.js')).src")
    async def event(data):return await p.evaluate("async ({board,data})=>(await import(board)).handleMessage(data)",{'board':board,'data':data})
    async def state():return await p.evaluate("async v3=>JSON.parse(JSON.stringify(v3?(await import('./omni/omni-v3.js')).currentGame():(await import('./js/state.js')).game))",v3)
    await event(dict(responseType='throw',dartIndex=0,fieldHit=20,multiplier=1,coordinate_rho=55,coordinate_theta=.5))
    await expect(read.locator('[data-121-darts-left]')).to_have_text('11')
    if coop:
        await expect(cards.nth(0)).to_contain_text('101')
        await expect(cards.nth(1)).to_contain_text('101')
    assert await event(dict(responseType='playerchange'))=='committed'
    await p.wait_for_timeout(900)
    await expect(cards.nth(1 if count>1 else 0).locator('.g121-turn-state')).to_contain_text('Throwing')
    await expect(read.locator('[data-121-darts-left]')).to_have_text('9' if count==1 or coop else '12')
    if final:
        # Real checkout buttons exercise each completed-leg transition.
        # Home played 20, away starts 121. All five subsequent checkouts legal.
        for remaining in range(5,0,-1):
            await expect(read.locator('[data-121-legs-left]')).to_have_text(str(remaining))
            if remaining==1:await p.screenshot(path=str(OUTPUT/(stem+'-last.png')))
            selector='[data-do="checkout:3"]' if v3 else '[data-quick-checkout="3"]'
            await p.locator(selector).click();await p.wait_for_timeout(950)
        results=p.locator('.g121-results')
        await expect(results).to_be_visible();await expect(results.locator('[data-121-leg]')).to_have_count(5)
        await expect(read.locator('[data-121-legs-left]')).to_have_text('0')
    else:
        await p.reload()
        if not v3:await p.locator('#resumeGameBtn').first.click()
        await expect(cards).to_have_count(count)
        await expect(cards.nth(1 if count>1 else 0).locator('.g121-turn-state')).to_contain_text('Throwing')
        await expect(read.locator('[data-121-legs-left]')).to_have_text('∞' if unlimited else '5')
        if coop:
            s=await state();assert len(s['players'])==1 and s['teams'][0]['rotationIndex']==1 and s['players'][0]['score']==101
    assert not errors,(path,count,width,errors)
    print('PASS',path,count,width,'coop' if coop else 'individuals','unlimited' if unlimited else 'finite','final' if final else 'reload',geometry,flush=True)
    await c.close()
async def main(base):
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
        for count,width,coop,unlimited,final in [(1,390,False,True,False),(2,390,False,False,False),(3,390,False,False,False),(4,390,False,False,False),(2,820,False,False,True),(2,820,True,False,False),(2,390,True,False,False)]:
            if os.getenv('BLAKEOUT_LAYOUT_COUNT') and int(os.getenv('BLAKEOUT_LAYOUT_COUNT'))!=count:continue
            await asyncio.gather(*(run(b,base,path,count,width,coop,unlimited,final) for path in PATHS if not os.getenv('BLAKEOUT_LAYOUT_PATH') or path==os.getenv('BLAKEOUT_LAYOUT_PATH')))
        await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as s:
    threading.Thread(target=s.serve_forever,daemon=True).start()
    try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
    finally:s.shutdown()
