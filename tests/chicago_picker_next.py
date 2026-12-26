"""Exercise the actual Chicago picker, including safe pause and resume."""
import asyncio, functools, os, threading
from pathlib import Path
from scoring_account import PATHS,Server,Quiet
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]

async def run(browser,base,path,w,h):
    v3=path=='/v3/'
    ctx=await browser.new_context(viewport={'width':w,'height':h},service_workers='block')
    await ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
    p=await ctx.new_page()
    errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    await p.goto(base+path)
    await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
    if v3:
        await p.locator('[data-do="setup:chicago"]').click();await p.locator('[data-do="start"]').click()
    else:
        if path=='/v4/':
            await p.locator('#changeGameBtn').click();await p.locator('#gameTypeGrid [data-game-value="chicago"]').click()
        else:await p.locator('#gameType').evaluate("(el)=>{el.value='chicago';el.dispatchEvent(new Event('change',{bubbles:true}))}")
        await p.locator('#startGameBtn').click()
    pick=p.locator('.chicago-picker')
    choose=p.locator('.chicago-game-choice')
    cancel=p.get_by_role('button',name='Cancel game selection',exact=False)
    apply=p.get_by_role('button',name='Apply names',exact=True)
    cork=p.get_by_role('button',name='Cork for starter',exact=False)
    home=p.locator('[data-field="chicagoHome"]' if v3 else '#chicagoHome')
    away=p.locator('[data-field="chicagoAway"]' if v3 else '#chicagoAway')
    starter=p.locator('[data-field="chicagoStarter"]' if v3 else '#chicagoStarter')
    def rule(n):return p.locator(f'[data-field="chicagoFinish.{n}"]' if v3 else f'#chicagoFinish{n}')
    async def state():
        if v3:return await p.evaluate("async()=>JSON.parse(JSON.stringify((await import('./omni/omni-v3.js')).currentGame()))")
        return await p.evaluate("async()=>JSON.parse(JSON.stringify((await import('./js/state.js')).game))")
    async def ensure_picker():
        await expect(pick).to_be_visible()
        await expect(cancel).to_be_in_viewport()
        await expect(cork).to_be_in_viewport()
        for btn in await choose.all():
            if await btn.is_visible():
                await expect(btn).to_be_in_viewport()
                assert await btn.evaluate("el=>el.getBoundingClientRect().height")>=44
        if not v3:
            assert await p.locator('#gameScreen').evaluate("el=>el.inert&&getComputedStyle(el).visibility==='hidden'")
            assert await pick.evaluate("el=>el.scrollHeight<=el.clientHeight+2"), (path,w,h,await pick.evaluate("el=>[el.scrollHeight,el.clientHeight]"))
        else:assert await p.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
    async def exit_resume(keyboard=False):
        before=await state()
        if keyboard:
            await cancel.focus();await p.keyboard.press('Escape')
        else:await cancel.click()
        await expect(pick).to_be_hidden()
        if v3:
            await expect(p.locator('main [data-do="resume"]')).to_be_visible()
            await p.locator('main [data-do="resume"]').click()
        else:
            await expect(p.locator('#setupScreen')).to_be_visible()
            await expect(p.locator('#gameScreen')).to_be_hidden()
            await p.locator('#resumeGameBtn').first.click()
        await ensure_picker()
        after=await state()
        assert before['chicago']==after['chicago'],(path,before['chicago'],after['chicago'])
        assert before['players']==after['players']
    await ensure_picker()
    await expect(p.locator('.chicago-next-prompt')).to_contain_text('Cork is optional')
    await expect(cork).to_have_css('background-color','rgb(213, 244, 123)')
    await expect(apply).to_be_disabled()
    await home.fill('Blake');await away.fill('Mike');await expect(apply).to_be_enabled()
    await expect(apply).to_have_css('background-color','rgb(213, 244, 123)')
    await apply.click();await expect(apply).to_be_disabled()
    await rule('301').select_option('open')
    await exit_resume()
    await expect(home).to_have_value('Blake');await expect(away).to_have_value('Mike')
    await expect(rule('301')).to_have_value('open')
    # Retain prior match while the user re-enters the picker after keyboard escape.
    await exit_resume(keyboard=True)
    await cork.click()
    board=await p.evaluate("()=>[...document.scripts].find(s=>s.src.includes('/omni/omni-board.js')).src")
    async def evt(**data):return await p.evaluate("async ({board,data})=>(await import(board)).handleMessage(data)",{'board':board,'data':data})
    await evt(responseType='throw',dartIndex=0,fieldHit=18,multiplier=1,coordinate_rho=20,coordinate_theta=0)
    await evt(responseType='throw',dartIndex=1,fieldHit=18,multiplier=1,coordinate_rho=10,coordinate_theta=.5)
    await evt(responseType='playerchange')
    await p.locator('#corkAccept').click()
    await ensure_picker()
    await expect(p.locator('.chicago-next-prompt')).to_have_text('Next: choose a game to begin.')
    await expect(p.locator('.chicago-cork-result')).to_contain_text('Mike won')
    for btn in await choose.all():
        await expect(btn).to_have_css('background-color','rgb(213, 244, 123)')
    await expect(cork).not_to_have_css('background-color','rgb(213, 244, 123)')
    await starter.select_option('0') # manual override retained without changing cork winner
    await exit_resume()
    await expect(starter).to_have_value('0')
    await expect(p.locator('.chicago-cork-result')).to_contain_text('Mike won')
    await expect(rule('301')).to_have_value('open')
    out=os.getenv('PICKER_SHOTS')
    if out:await p.screenshot(path=str(Path(out)/('picker-'+path.strip('/').replace('/','-')+'-'+str(w)+'.png')))
    await p.locator('[data-do="choose:501"]' if v3 else '#chicago501Btn').click()
    g=await state();assert g['currentPlayer']==0 and g['finishType']=='double-out'
    assert all(player['score']==501 for player in g['players'])
    if not v3:assert await p.locator('#gameScreen').evaluate("el=>!el.inert&&getComputedStyle(el).visibility==='visible'")
    async def submit(n):
        for d in str(n):await p.locator(f'[data-do="key:{d}"]' if v3 else f'[data-digit="{d}"]').click()
        await p.locator('[data-do="enter"]' if v3 else '#x01EnterBtn').click()
        await p.wait_for_timeout(760)
    # Play the entire first leg through actual numeric entry and quick checkout.
    for n in (180,60,180,60,101,60):await submit(n)
    g=await state();assert g['players'][0]['score']==40 and g['currentPlayer']==0,(path,g['players'])
    quick=p.locator('[data-do="checkout:1"]' if v3 else '[data-quick-checkout="1"]')
    await quick.click()
    await p.locator('[data-do="nextleg"]' if v3 else '#chicagoContinueBtn').click()
    await ensure_picker()
    await expect(home).to_be_hidden()
    await expect(pick.locator('.chicago-match-record')).to_contain_text('Blake 1')
    await expect(choose.filter(has_text='501')).to_have_count(0 if v3 else 1)
    if not v3:await expect(p.locator('#chicago501Btn')).to_be_hidden()
    await exit_resume()
    await expect(rule('301')).to_have_value('open')
    await p.locator('[data-do="choose:301"]' if v3 else '#chicago301Btn').click()
    g=await state();assert g['finishType']=='open' and all(x['score']==301 for x in g['players'])
    assert not errors,(path,errors)
    print('PASS',path,w,h,'before and after cork, bright game choices, dirty name Apply, cancel/Escape and resume before/after completed leg, rules and score preserved',flush=True)
    await ctx.close()
async def main(base):
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
        for w,h in [(820,1180),(390,844)]:
            await asyncio.gather(*(run(b,base,path,w,h) for path in PATHS))
        await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as s:
    threading.Thread(target=s.serve_forever,daemon=True).start()
    try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
    finally:s.shutdown()
