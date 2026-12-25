"""Check the compact account control across representative gameplay families without real authentication."""
import asyncio,sys,os,functools,http.server,threading
from pathlib import Path
from scoring_account import PATHS,APP,AUTH,Server,Quiet
from playwright.async_api import async_playwright,expect
async def check(b,base,path,kind):
    c=await b.new_context(viewport={'width':390,'height':844},service_workers='block')
    p=await c.new_page()
    await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
    await p.goto(base+path)
    await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
    if path=='/v3/':
        await p.locator(f'[data-do="setup:{kind}"]').click()
        await p.locator('[data-do="start"]').click()
        await expect(p.locator('.matchtop')).to_be_visible()
    else:
        if path=="/v4/":await p.locator("#changeGameBtn").click()
        if path=="/v4/": await p.locator(f'#gameTypeGrid [data-game-value="{kind}"]').click()
        else: await p.locator("#gameType").evaluate("(el,id)=>{el.value=id;el.dispatchEvent(new Event('change',{bubbles:true}))}",kind)
        await p.locator('#startGameBtn').click()
        await expect(p.locator('#gameScreen')).to_be_visible()
    account=p.locator('.blake-account-chip:visible')
    await expect(account).to_have_count(1)
    await expect(account).to_be_visible()
    await account.click()
    await expect(p.locator('#blakeAccountPanel')).to_be_visible()
    await p.locator('#omniSignInClose').click()
    assert await p.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
    print('PASS game',path,kind,flush=True)
    await c.close()
async def main(base):
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
        for kind in ['cricket','121','baseball','tictactoe']:
            await asyncio.gather(*(check(b,base,p,kind) for p in PATHS))
        await b.close()
handler=functools.partial(Quiet,directory=Path(__file__).resolve().parents[1])
with Server(('127.0.0.1',0),handler) as s:
    threading.Thread(target=s.serve_forever,daemon=True).start()
    try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
    finally:s.shutdown()
