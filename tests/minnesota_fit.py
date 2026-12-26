"""Offline synthetic Minnesota scoring layout and controls, no board/backend traffic."""
import asyncio,functools,os,threading,sys
from pathlib import Path
from scoring_account import Server,Quiet
from playwright.async_api import async_playwright,expect

async def scenario(browser, base, width, height, size, scale, mode, before=False):
    ctx=await browser.new_context(viewport={'width':width,'height':height},service_workers='block')
    await ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
    p=await ctx.new_page()
    errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    await p.goto(base+'/v3/')
    await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
    await p.locator('[data-do="nav:Settings"]').click()
    await p.locator('[data-field="cricketBoardSize"]').select_option(size)
    await p.locator('[data-field="scale"]').select_option(str(scale))
    await p.locator('[data-do="nav:Play"]').first.click()
    await p.locator(f'[data-do="setup:{mode}"]').click()
    await p.locator('[data-do="start"]').click()
    await expect(p.locator('.duel')).to_be_visible()
    metrics=await p.evaluate('''() => {
      let r=s=>{let e=document.querySelector(s);if (!e)return null;let b=e.getBoundingClientRect();return [Math.round(b.y), Math.round(b.height),Math.round(b.bottom)]};
      return {viewport:[innerWidth,innerHeight],page:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],header:r('header'),top:r('.matchtop'),score:r('.duel .scoreboard'),row:r('.duelRow:not(.memberNames)'),rows:document.querySelectorAll('.duelRow:not(.memberNames)').length,board:r('.duelBoard'),turn:r('.duel .turn'),nav:r('nav'),log:r('.duel .desktoplog'),button:r('.duelRow:not(.memberNames) button'),size:getComputedStyle(document.querySelector('.duelBoard')).getPropertyValue('--target-height')};
    }''')
    print(f'{width}x{height} {size} {scale} {mode}: {metrics}',flush=True)
    if not before:
        assert metrics['page'][0]<=width+1,metrics
        board_bottom=metrics['board'][2];turn_bottom=metrics['turn'][2]
        navtop=metrics['nav'][0] if width<=900 else height
        if height>=840:
            assert board_bottom<=navtop and turn_bottom<=navtop,metrics
            assert metrics['page'][1]<=height+1,metrics
        assert await p.evaluate('''() => [...document.querySelectorAll('.duelRow:not(.memberNames)')].every(r=>{const row=r.getBoundingClientRect();return [...r.querySelectorAll('button,.boardMark')].every(e=>{const b=e.getBoundingClientRect();return b.top>=row.top-.5&&b.bottom<=row.bottom+.5})})'''), 'Overlapping row controls'
        btns=p.locator('.duel .hitSet button')
        for button in await btns.all():
            box=await button.bounding_box();assert box and box['height']>=44 and box['width']>=40,box
        await expect(p.locator('.blake-account-chip:visible')).to_have_count(1)
        await expect(p.locator('.omni-chip:visible')).to_have_count(1)
        if mode=='minnesota':
            await p.locator('[data-do="mark:20:3"]').click()
            await p.locator('[data-do="mark:19:3"]').click()
            await p.locator('[data-do="mark:18:3"]').click()
            await p.locator('[data-do="enter"]').click()
            await expect(p.locator('.duel .score.on')).to_contain_text('Player 2')
            await p.locator('[data-do="undo"]').click()
            await expect(p.locator('.duel .score.on')).to_contain_text('Player 1')
            await p.locator('[data-do="redo"]').click()
            await expect(p.locator('.duel .score.on')).to_contain_text('Player 2')
            await p.reload()
            await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
            await expect(p.locator('.duel .score.on')).to_contain_text('Player 2')
            assert await p.evaluate('scrollY <= 1'), 'Scoring caused page scroll'
        assert not errors, errors
    if os.getenv('FIT_SHOT'):
        await p.screenshot(path=f'{os.environ["FIT_SHOT"]}/{width}x{height}-{mode}-{size}-{scale}.png')
    await ctx.close()

async def main(base,before):
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
        if os.getenv('FIT_QUICK'):
            await scenario(b,base,768,1024,'fill',100,'minnesota',before)
            await b.close();return
        for size in ['standard','large','fill']:
            for wh in [(768,1024),(820,1180),(768,900),(390,844),(1280,900)]:
                await scenario(b,base,*wh,size,100,'minnesota',before)
        for scale,mode in [(120,'minnesota'),(100,'cricket'),(100,'brisket')]:
            await scenario(b,base,768,1024,'fill',scale,mode,before)
        await b.close()

handler=functools.partial(Quiet,directory=Path(__file__).resolve().parents[1])
with Server(('127.0.0.1',0),handler) as s:
    threading.Thread(target=s.serve_forever,daemon=True).start()
    try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}', '--before' in sys.argv))
    finally:s.shutdown()
