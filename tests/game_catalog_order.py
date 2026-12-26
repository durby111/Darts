"""Rendered default-game order: isolated V2/V3/V4 entry points and filters."""
import asyncio, functools, os, threading
from pathlib import Path
from scoring_account import PATHS, Server, Quiet
from playwright.async_api import async_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
PRIORITY = ['chicago','minnesota','cricket','501','301','spanish']
PREVIOUS_V3 = ['501','cricket','301','brisket','minnesota','cutthroat','chicago','121','teamcricket','shanghai','tictactoe','baseball']
V4_GROUPS = ['x01','cricket','numbers','party']

async def run(b,base,path,w,h,classic=False):
    v3 = path == '/v3/'
    v4 = path == '/v4/'
    c=await b.new_context(viewport={'width':w,'height':h},service_workers='block')
    if classic:
        await c.add_init_script("localStorage.setItem('blake_public_v2_dev_home_layout_v1','classic')")
    await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
    p=await c.new_page(); errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    await p.goto(base+path);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
    if classic:await expect(p.locator('html')).to_have_attribute('data-home','classic')
    if v4 and await p.locator('#changeGameBtn').is_visible():await p.locator('#changeGameBtn').click()
    cards=p.locator('#catalog [data-do^="setup:"]' if v3 else '#gameTypeGrid [data-game-value]')
    key='data-do' if v3 else 'data-game-value'
    async def ids():
        return await cards.evaluate_all("(els,key)=>els.map(e=>e.getAttribute(key).replace(/^setup:/,''))",key)
    registry=await p.evaluate("async v3=>v3?(await import('./games.mjs')).games:(await import('./js/registry.js')).listGames()",v3)
    original=registry
    if v3:original=sorted(registry,key=lambda x:PREVIOUS_V3.index(x['id']) if x['id'] in PREVIOUS_V3 else 100)
    elif v4:original=[x for cat in V4_GROUPS for x in registry if x['category']==cat]
    expected=PRIORITY+[x['id'] for x in original if x['id'] not in PRIORITY]
    assert await ids()==expected,(path,w,await ids(),expected)
    assert len(expected)==len(set(expected))==len(registry)
    # Actual layout must read top to bottom and left to right, not just DOM order.
    for i in range(len(PRIORITY)):await expect(cards.nth(i)).to_be_visible()
    boxes=[(await cards.nth(i).bounding_box(),PRIORITY[i]) for i in range(6)]
    bygeometry=[item[1] for item in sorted(boxes,key=lambda item:(round(item[0]['y']/4),item[0]['x']))]
    assert bygeometry==PRIORITY,(path,w,boxes)
    if not v3 and not v4 and not classic and w<721:
        show=p.locator('#homeNextAllGames')
        await expect(show).to_be_visible()
        await show.click()
        assert sum([await cards.nth(i).is_visible() for i in range(len(expected))])==len(expected)
    if v4:
        assert await p.locator('#gameTypeGrid > .game-group').first.inner_text()=='Quick picks'
    # Search is unchanged, and filters yield exactly the original category results.
    search=p.locator('#query' if v3 else '#gameSearchInput')
    await search.fill('spanish')
    assert 'spanish' in await ids()
    assert '501' not in await ids()
    await search.fill('')
    await p.locator('[data-do="filter:X01"]' if v3 else '[data-category="x01"]').click()
    x01=[x['id'] for x in (original if v3 else registry) if x['category']=='x01']
    assert await ids()==x01,(path,w,await ids(),x01)
    await p.locator('[data-do="filter:All"]' if v3 else '[data-category="all"]').click()
    assert await ids()==expected
    # A phone sheet opened after choosing a less-common game should still
    # show the first quick pick, without changing the selected game.
    if v4 and await p.locator('#changeGameBtn').is_visible():
        lower=expected[-1]
        await p.locator(f'[data-game-value="{lower}"]').click()
        await expect(p.locator('#gameType')).to_have_value(lower)
        await p.locator('#changeGameBtn').click()
        await expect(cards.first).to_be_in_viewport(ratio=0.95)
        assert await p.locator('#gameTypeGrid').evaluate('el=>el.scrollTop')<=1
        await expect(p.locator('#gameType')).to_have_value(lower)
        assert await ids()==expected
    fav=p.locator('[data-do="fav:chicago"]' if v3 else '[data-fav-toggle="chicago"]')
    await fav.click()
    await p.locator('[data-do="filter:Favorites"]' if v3 else '[data-category="fav"]').click()
    assert await ids()==['chicago']
    await p.locator('[data-do="filter:All"]' if v3 else '[data-category="all"]').click()
    assert await ids()==expected
    # Open the first or sixth card through the visible picker, then start normally.
    kind='chicago' if w>=720 else 'spanish'
    await p.locator(f'[data-do="setup:{kind}"]' if v3 else f'[data-game-value="{kind}"]').click()
    if v3:await p.locator('[data-do="start"]').click()
    else:
        await expect(p.locator('#gameType')).to_have_value(kind)
        await p.locator('#startGameBtn').click()
    if kind=='chicago':
        await expect(p.locator('[data-do="choose:301"]' if v3 else '#chicagoGameModal')).to_be_visible()
    elif not v3:
        await expect(p.locator('#gameScreen')).to_be_visible()
    state=await p.evaluate("async v3=>v3?(await import('./omni/omni-v3.js')).currentGame():(await import('./js/state.js')).game",v3)
    assert state['type']==kind,(path,w,kind,state.get('type'))
    assert not errors,(path,w,errors)
    print('PASS',path,w,h,'classic' if classic else 'default','31 unique; quick-picks geometry; search, category, favorite, start',kind,flush=True)
    await c.close()

async def main(base):
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
        for w,h in [(820,1180),(390,844)]:
            await asyncio.gather(*(run(b,base,path,w,h) for path in PATHS),run(b,base,'/v2/dev/',w,h,True))
        await b.close()

if __name__=='__main__':
    with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as s:
        threading.Thread(target=s.serve_forever,daemon=True).start()
        try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
        finally:s.shutdown()
