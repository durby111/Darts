"""Real scorer UI checks on isolated contexts; no Firebase/board traffic."""
import asyncio, functools, threading, os
from pathlib import Path
from scoring_account import PATHS, Server, Quiet
from playwright.async_api import async_playwright, expect

async def run(browser,base,path):
    v3=path=='/v3/'
    c=await browser.new_context(viewport={'width':int(os.environ.get('TEST_WIDTH','820')),'height':int(os.environ.get('TEST_HEIGHT','1180'))},service_workers='block')
    await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
    p=await c.new_page()
    errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    await p.goto(base+path)
    await expect(p.locator('#startupNotice')).to_be_hidden(timeout=15000)
    if v3:
        await p.locator('[data-do="setup:301"]').click()
        await p.locator('[data-do="start"]').click()
    else:
        if path=='/v4/':
            await p.locator('#changeGameBtn').click()
            await p.locator('#gameTypeGrid [data-game-value="301"]').click()
        else: await p.locator('#gameType').evaluate("(el)=>{el.value='301';el.dispatchEvent(new Event('change',{bubbles:true}))}")
        await p.locator('#finishType').evaluate("(el)=>{el.value='double-out';el.dispatchEvent(new Event('change',{bubbles:true}))}")
        await p.locator('#startGameBtn').click()
    score=p.locator('.scoreboard .score strong').first if v3 else p.locator('#homeScore')
    quick=p.locator('[data-do^="checkout:"]') if v3 else p.locator('[data-quick-checkout]')
    async def digit(d):
        await p.locator(f'[data-do="key:{d}"]' if v3 else f'[data-digit="{d}"]').click()
    async def submit(n):
        for d in str(n):await digit(d)
        await p.locator('[data-do="enter"]' if v3 else '#x01EnterBtn').click()
        await p.wait_for_timeout(760)
    await expect(score).to_have_text('301')
    await expect(quick).to_have_count(0)
    await submit(132);await submit(60)
    await expect(score).to_have_text('169')
    await expect(quick).to_have_count(0) # bogey cannot finish in three darts on double-out
    await submit(129);await submit(60)
    await expect(score).to_have_text('40')
    await expect(quick).to_have_count(3)
    assert await p.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
    if os.environ.get('CHECKOUT_SHOT'):
        shot=Path(os.environ['CHECKOUT_SHOT']);shot.mkdir(parents=True,exist_ok=True)
        await p.screenshot(path=str(shot/((path.strip('/').replace('/','-') or 'v1')+'-'+str(os.environ.get('TEST_WIDTH','820'))+'.png')))
    await digit('1')
    await expect(quick.first).to_be_disabled()
    await p.locator('[data-do="erase"]' if v3 else '#inputDisplay').count()
    if v3: await p.locator('[data-do="clear"]').click()
    else:
        # Undo is the existing backspace for a pending entry.
        await p.locator('#undoBtnX01').click()
    await expect(quick.first).to_be_enabled()
    if os.environ.get('TEST_RECORDING') and not v3:
        await p.evaluate("""async () => {
          const {game}=await import('./js/state.js'),{beginScoringLeg}=await import('./js/scoring-records.js'),{renderTournamentControls}=await import('./js/tournament-bridge.js');
          game.players.forEach((p,i)=>{p.id='registration-'+i;p.playerId='test-player-'+i});
          game.recording={source:'casual',ownerId:'test-owner',resultId:'test-match',gameType:'301',bestOf:1,teams:game.players.map((p,i)=>({id:'test-side-'+i,name:p.name,members:[{id:p.id,playerId:p.playerId,name:p.name}]})),legWins:[0,0],legComplete:false,winnerIndex:null,status:'scoring'};
          beginScoringLeg('301');renderTournamentControls();
        }""")
        await expect(p.locator('#tournamentActualDarts')).to_have_value('')
    await quick.nth(1).click()
    if v3:
        await expect(p.locator('.finish h1')).to_contain_text('wins')
        await p.locator('.finish [data-do="undo"]').click()
        await p.wait_for_timeout(760)
        await expect(score).to_have_text('40')
        await expect(quick).to_have_count(3)
        await quick.nth(1).click()
        await p.locator('[data-do="finish"]').click()
        await p.locator('nav [data-do="nav:History"]').click()
        await expect(p.locator('main')).not_to_contain_text('Save a result after your first match')
        data=await p.evaluate("JSON.parse(localStorage.getItem('flightlab.6b1c5f76.sandbox.v1')).records")
        assert len(data)==1 and data[0]['log'][-1]['points']==40 and data[0]['log'][-1]['darts']==2,data
    else:
        await expect(p.locator('#winnerModal')).to_be_visible()
        if os.environ.get('TEST_RECORDING'):
            turn=await p.evaluate("async()=>{const {game}=await import('./js/state.js');return game.scoringRecords.legs[0].turns[0]}")
            assert turn['points']==40 and turn['darts']==2,turn
        await p.wait_for_timeout(760)
        await p.locator('#winnerCancelBtn').click()
        await expect(score).to_have_text('40')
        await expect(quick).to_have_count(3)
        await expect(quick.nth(1)).to_be_enabled()
        await quick.nth(1).click()
        await expect(p.locator('#winnerModal')).to_be_visible()
    assert not errors,errors
    print('PASS',path,'bogey hidden; legal 40 out; input guard; winner; undo; repeat',flush=True)
    await c.close()

async def main(base):
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
        await asyncio.gather(*(run(b,base,p) for p in PATHS))
        await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=Path(__file__).resolve().parents[1])) as s:
    threading.Thread(target=s.serve_forever,daemon=True).start()
    try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
    finally:s.shutdown()
