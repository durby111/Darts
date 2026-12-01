"""DEV only, real browser, synthetic guests, no external network."""
import asyncio
import functools
import os
import shutil
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.async_api import async_playwright, expect

ROOT = Path(__file__).resolve().parents[2]
PROFILE_KEY = 'blakeout_dev_appearance_profiles_v1'

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_): pass
    def copyfile(self, source, outputfile):
        try: super().copyfile(source, outputfile)
        except (BrokenPipeError, ConnectionResetError): pass

async def check(browser, base, width, height, mobile):
    ctx = await browser.new_context(viewport={'width': width, 'height': height},
                                    has_touch=mobile, is_mobile=mobile,
                                    service_workers='block')
    await ctx.route('**/*', lambda r: r.continue_() if r.request.url.startswith(base) else r.abort())
    await ctx.add_init_script("""if (!localStorage.getItem('appearance-test-seeded')) {
        localStorage.setItem('appearance-test-seeded', 'yes');
        localStorage.setItem('blakeout_theme', 'red');
        localStorage.setItem('blakeout_x01_skin', 'fable');
        localStorage.setItem('blakeout_dev_menu_style_v1', 'fable52');
    }""")
    page = await ctx.new_page()
    page.set_default_timeout(10000)
    await page.goto(base + '/dev/')
    root = page.locator('html')
    await expect(root).to_have_attribute('data-theme', 'red')
    await expect(root).to_have_attribute('data-scoreboard-mode', 'fable')
    await expect(root).to_have_attribute('data-menu-style', 'fable52')
    assert not await page.evaluate(f"!!localStorage.getItem('{PROFILE_KEY}')")

    async def press(selector):
        if mobile: await page.locator(selector).tap()
        else: await page.locator(selector).click()

    async def choose(palette):
        await press(f'[data-theme-choice="{palette}"]')
        await expect(root).to_have_attribute('data-theme', palette)

    async def scoped(selector, target, color):
        await page.get_by_label(selector, exact=True).select_option(color)
        await expect(page.locator(target)).to_have_attribute('data-appearance-palette', color)

    await press('#settingsBtnSetup')
    # Verify actual paint of both primary actions, including bright cyan/blue.
    if not mobile:
        for palette in ['blue', 'red', 'neon', 'sunburst', 'volt', 'inferno', 'miami', 'grape', 'aqua', 'royal', 'shamrock', 'arctic']:
            await choose(palette)
            for target in ['#settingsCloseBtn', '#startGameBtn']:
                ratio = await page.locator(target).evaluate(r'''e => {
                    const toLinear = v => { v = v / 255; return v <= .04045 ? v / 12.92 : ((v + .055)/1.055)**2.4; };
                    const lum = color => color.match(/\d+/g).slice(0, 3).map(Number).map(toLinear)
                        .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
                    const s = getComputedStyle(e);
                    const [dark, light] = [lum(s.color), lum(s.backgroundColor)].sort((a,b) => a-b);
                    return (light+.05)/(dark+.05);
                }''')
                assert ratio >= 4.5, (palette, target, ratio)
    await choose('neon')
    done = page.locator('#settingsCloseBtn')
    assert await done.evaluate('(e) => { const b=e.getBoundingClientRect(); return b.height >= 44 && b.top >= 0 && b.bottom <= innerHeight; }')
    await expect(root).to_have_attribute('data-scoreboard-mode', 'modern')
    await expect(root).to_have_attribute('data-menu-style', 'neon-revamp')
    await press('.appearance-details:first-of-type summary')
    await scoped('Home', '#setupScreen', 'arctic')
    await scoped('Game menu', '#gameMenuModal', 'red')
    await press('[data-menu-style-choice="fable52"]')
    await expect(root).to_have_attribute('data-menu-style', 'fable52')
    await expect(page.locator('#gameMenuModal')).to_have_attribute('data-appearance-palette', 'red')
    await page.select_option('#settingsModalMenuStyle', 'inherit')
    await expect(root).to_have_attribute('data-menu-style', 'neon-revamp')
    await scoped('Customize screen', '#settingsModal', 'royal')
    await scoped('Scoreboard', '#gameScreen', 'aqua')
    await page.get_by_label('Tournament', exact=True).select_option('volt')
    assert await page.locator('#startGameBtn').evaluate("e=>getComputedStyle(e).backgroundColor") != 'rgb(7, 91, 183)'
    await press('.appearance-details:nth-of-type(2) summary')
    await page.locator('#appearancePresetName').fill('League Night')
    await press('#appearancePresetSave')
    await expect(page.locator('#appearancePresetList')).to_have_value('League Night')
    await choose('arctic')
    assert await page.locator('#setupScreen').get_attribute('data-appearance-palette') is None
    await press('#appearancePresetLoad')
    await expect(root).to_have_attribute('data-theme', 'neon')
    await expect(page.locator('#setupScreen')).to_have_attribute('data-appearance-palette', 'arctic')
    await scoped('Home', '#setupScreen', 'grape')
    await press('#appearancePresetUpdate')
    await choose('blue')
    await press('#appearancePresetLoad')
    await expect(page.locator('#setupScreen')).to_have_attribute('data-appearance-palette', 'grape')
    if os.getenv('THEME_TEST_SHOTS'):
        await page.screenshot(path=str(Path(os.environ['THEME_TEST_SHOTS']) / f'appearance-{width}.png'))
    await press('#settingsCloseBtn')
    await expect(page.locator('#settingsModal')).to_be_hidden()

    # Standalone tournament page loads the same saved profile; scoreboard
    # layout choices must not recolor this page behind the user's back.
    await page.goto(base + '/dev/local/brackets/')
    await expect(page.locator('body')).to_have_attribute('data-appearance-palette', 'volt')
    assert await page.locator('body').evaluate("e=>getComputedStyle(e).getPropertyValue('--color-primary').trim()") == '#aaff00'
    await expect(page.get_by_role('heading', name='Doubles tournaments', exact=True)).to_be_visible()
    await page.goto(base + '/dev/')
    await expect(page.locator('#setupScreen')).to_have_attribute('data-appearance-palette', 'grape')
    await press('#settingsBtnSetup')
    await press('[data-score-skin="dc"]')
    await expect(root).to_have_attribute('data-scoreboard-mode', 'dc')
    await press('#settingsCloseBtn')
    await page.select_option('#gameType', 'cricket')
    await press('#startGameBtn')
    await expect(page.locator('#gameScreen')).to_be_visible()
    await page.evaluate("""async()=>{const {game:g}=await import('./js/state.js');for(const [t,n] of [['20',1],['19',2],['18',3]]){g.players[0].cricketData[t].marks=n;g.players[0].cricketData[t].closed=n===3;}g.pendingDarts=[{target:'17',multiplier:1}];(await import('./js/cricket.js')).updateCricketDisplay();}""")
    committed = page.locator('#cricketGrid .mark:not(.pending) svg g[color]')
    assert await committed.count() == 3
    assert await committed.evaluate_all("els=>els.every(e=>getComputedStyle(e).color==='rgb(255, 255, 255)')")
    pending = page.locator('#cricketGrid .mark.pending').first
    assert await pending.locator('svg g[color]').evaluate("e=>getComputedStyle(e).color==='rgb(255, 255, 255)'")
    assert await pending.evaluate("e=>getComputedStyle(e).outlineStyle==='dashed'")
    await press('#menuBtn')
    await expect(page.locator('#gameMenuModal')).to_have_attribute('data-appearance-palette', 'red')
    await press('#gameMenuVisualBtn')
    await expect(page.locator('#settingsModal')).to_be_visible()
    await page.select_option('#cricketMarkColor','purple')
    assert await committed.evaluate_all("els=>els.every(e=>getComputedStyle(e).color==='rgb(197, 149, 255)')")
    assert await pending.locator('svg g[color]').evaluate("e=>getComputedStyle(e).color==='rgb(197, 149, 255)'")
    await press('#settingsCloseBtn')
    assert await page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    assert await page.evaluate("""localStorage.getItem('blakeout_theme')==='red'
        && localStorage.getItem('blakeout_x01_skin')==='fable'""")
    print('PASS', width, height, 'touch' if mobile else 'mouse', 'legacy defaults, scoped colors, saved/update/load, tournament, and DC Cricket')
    await ctx.close()

async def main():
    server = ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(ROOT)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    async with async_playwright() as pw:
        executable = shutil.which('chromium') or shutil.which('google-chrome')
        browser = await pw.chromium.launch(executable_path=executable,args=['--no-sandbox'])
        for width,height,mobile in [(390,844,True),(1366,768,False)]:
            await check(browser,f'http://127.0.0.1:{server.server_port}',width,height,mobile)
        await browser.close()
    server.shutdown()

asyncio.run(main())
