"""Browser regression; serve repo root on localhost:8823, then run this file."""
from scoring_account import PATHS
import asyncio
import sys
import os
from playwright.async_api import async_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8823"

async def exercise(browser, path, width):
    v3 = path == "/v3/"
    context = await browser.new_context(viewport={"width": width, "height": 844}, service_workers="block")
    await context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(BASE) else route.abort())
    page = await context.new_page()
    page.set_default_timeout(9000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    await page.goto(BASE+path)
    click = page.click
    choose = (lambda game: click(f'[data-do="choose:{game}"]')) if v3 else (lambda game: click(f'[data-chicago="{game}"]'))
    selector = '[data-field="chicagoStarter"]' if v3 else '#chicagoStarter'
    resume = '[data-do="resume"]' if v3 else '#resumeGameBtn'
    next_leg = '[data-do="nextleg"]' if v3 else '#chicagoContinueBtn'
    async def state():
        if v3:
            return await page.evaluate("JSON.parse(localStorage.getItem('flightlab.6b1c5f76.sandbox.v1')).sessions[0].g")
        return await page.evaluate("async () => JSON.parse(JSON.stringify((await import('./js/state.js')).game))")
    async def score(n):
        for digit in str(n):
            await click(f'[data-do="key:{digit}"]' if v3 else f'[data-digit="{digit}"]')
        await click('[data-do="enter"]' if v3 else '#x01EnterBtn')
        await page.wait_for_timeout(750)
    async def advance():
        await click(next_leg)
        await expect(page.locator(selector)).to_be_visible()
    if v3:
        await click('[data-do="setup:chicago"]')
        await click('[data-do="start"]')
    else:
        await page.select_option('#gameType','chicago')
        await click('#startGameBtn')
    await expect(page.locator(selector)).to_be_hidden()
    for mode in ('301','501'):
        await page.select_option(f'[data-field="chicagoFinish.{mode}"]' if v3 else f'#chicagoFinish{mode}', 'open')
    await choose('301')
    s=await state()
    assert s['currentPlayer']==0
    names=[p['name'] for p in s['players']]
    await score(180)
    await score(26)
    await score(121)
    await advance()
    picker=page.locator('main .finish b').filter(has_text="picks").first if v3 else page.locator('#chicagoPlayerPicking')
    await expect(picker).to_contain_text(names[1])
    await page.select_option(selector,'1')
    await choose('501')
    s=await state()
    assert s['currentPlayer']==1 and s['chicago']['starter']==1 and s['completedRounds']==0
    assert [p['name'] for p in s['players']]==names
    await score(180)
    s=await state()
    assert s['currentPlayer']==0 and s['completedRounds']==0 and s['players'][1]['score']==321
    await page.reload()
    if not v3:
        await page.locator(resume).first.click()
    s=await state()
    assert s['chicago']['starter']==1 and s['currentPlayer']==0
    await score(26)
    s=await state()
    assert s['currentPlayer']==1 and s['completedRounds']==1
    await score(180)
    await score(26)
    await score(141)
    await advance()
    await expect(picker).to_contain_text(names[0])
    # Game picker stays Player 1, but Player 2 can still open Cricket.
    await page.select_option(selector,'1')
    await choose('cricket')
    s=await state()
    assert s['currentPlayer']==1 and s['chicago']['starter']==1
    if v3:
        for _ in range(3): await click('[data-do="dartmiss"]')
        await click('[data-do="enter"]')
    else:
        miss=page.locator('#missBtn')
        await miss.click()
    s=await state()
    assert s['currentPlayer']==0 and s['completedRounds']==0
    assert not errors, errors
    print(f'PASS {path} {width}px: 301 to 501 to Cricket, picker independent, reload and turn cycle')
    await context.close()

async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox'])
        results=await asyncio.gather(*(exercise(browser,path,width) for path in PATHS if path in ('/','/v2/dev/','/v3/') for width in (390,1280)),return_exceptions=True)
        for e in results:
            if isinstance(e,BaseException):
                import traceback
                traceback.print_exception(e)
        assert not any(isinstance(e,BaseException) for e in results)

if __name__=='__main__':
    asyncio.run(main())
