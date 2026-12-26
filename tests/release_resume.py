"""Real scoring + the game-menu update controls retain completed turn and player."""
import asyncio, functools, threading, os, json
from pathlib import Path
from scoring_account import Server,Quiet
from playwright.async_api import async_playwright, expect
root=Path(__file__).resolve().parents[1]
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  registry=json.loads((root/'release-registry.json').read_text())
  for version in registry['versions']:
   if version['status']!='active':continue
   v3=version['id']=='V3'
   ctx=await b.new_context(viewport={'width':820,'height':1180},service_workers='block')
   async def route(r):
    if not r.request.url.startswith(base):return await r.abort()
    if '/release-registry.json?' in r.request.url:
     data=json.loads(json.dumps(registry));next(v for v in data['versions'] if v['id']==version['id'])['build']='f'*16
     return await r.fulfill(json=data)
    return await r.continue_()
   await ctx.route('**/*',route)
   p=await ctx.new_page();await p.goto(base+version['path']);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=15000)
   if v3:
    await p.locator('[data-do="setup:501"]').click();await p.locator('[data-do="start"]').click()
   else:await p.locator('#startGameBtn').click()
   score=p.locator('.scoreboard .score strong').first if v3 else p.locator('#homeScore')
   await expect(score).to_have_text('501')
   for d in '60':await p.locator(f'[data-do="key:{d}"]' if v3 else f'[data-digit="{d}"]').click()
   await p.locator('[data-do="enter"]' if v3 else '#x01EnterBtn').click()
   await expect(score).to_have_text('441')
   await p.wait_for_timeout(800)
   await p.locator('[data-do="pause"]' if v3 else '#menuBtn').first.click()
   btn=p.locator('#gameMenuUpdateBtn')
   await btn.click();await expect(btn).to_have_text('Install update')
   await expect(score).to_have_text('441')
   async with p.expect_navigation():await btn.click()
   await expect(p.locator('#startupNotice')).to_be_hidden(timeout=15000)
   if not v3:await p.locator('#resumeGameBtn').first.click()
   await expect(score).to_have_text('441')
   print('PASS',version['id'],'game menu update retains completed score',flush=True)
   await ctx.close()
  await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=root)) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
