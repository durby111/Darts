"""Actual 121 Co-op setup, scorer, rotation, undo and reload with isolated Omni events."""
import asyncio,functools,os,threading
from pathlib import Path
from scoring_account import PATHS,Server,Quiet
from playwright.async_api import async_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
async def run(b,base,path):
 v3=path=='/v3/'
 c=await b.new_context(viewport={'width':820,'height':1180},service_workers='block')
 await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
 p=await c.new_page(); errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 await p.goto(base+path);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
 if v3:
  await p.locator('[data-do="setup:121"]').click()
  await p.locator('[data-field="game121Mode"]').select_option('coop')
  await p.locator('[data-field="darts"]').select_option('15')
  for i,n in enumerate(['Alice','Bob']):
   await p.locator(f'[data-field="name.p.{i}"]').fill(n);await p.locator(f'[data-field="name.p.{i}"]').press('Tab')
  await p.locator('[data-do="start"]').click()
 else:
  if path=='/v4/':
   await p.locator('#changeGameBtn').click();await p.locator('#gameTypeGrid [data-game-value="121"]').click()
  else:await p.locator('#gameType').evaluate("el=>{el.value='121';el.dispatchEvent(new Event('change',{bubbles:true}))}")
  await p.locator('#game121Mode').select_option('coop')
  await p.locator('#dartsPerLeg').evaluate("el=>{el.value='15';el.dispatchEvent(new Event('change',{bubbles:true}))}")
  assert await p.locator('#numPlayers').input_value()=='2'
  await p.locator('#player1').fill('Alice');await p.locator('#player2').fill('Bob')
  await p.locator('#startGameBtn').click()
 async def state():
  return await p.evaluate('''async v3=>{const g=v3?(await import('./omni/omni-v3.js')).currentGame():(await import('./js/state.js')).game; return JSON.parse(JSON.stringify(g));}''',v3)
 async def event(data):
  return await p.evaluate('''async data=>{const board=[...document.scripts].find(s=>s.src.includes('/omni/omni-board.js')).src;return(await import(board)).handleMessage(data)}''',data)
 async def visit(darts):
  for i,(n,m) in enumerate(darts): await event(dict(responseType='throw',dartIndex=i,fieldHit=n,multiplier=m,coordinate_rho=55+i,coordinate_theta=.5+i*.1))
  assert await event(dict(responseType='playerchange'))=='committed'
  await p.wait_for_timeout(1700)
 async def check(score,rot,leg,darts):
  s=await state();assert len(s['players'])==1 and s['players'][0]['score']==score and s['currentPlayer']==0,(path,s['players'])
  assert s['teamMode'] and s['game121']['cooperativeTeam'] and s['game121']['soloMode'] and s['game121']['mode']=='vs'
  assert len(s['teams'])==1 and [m['name'] for m in s['teams'][0]['members']]==['Alice','Bob'] and s['teams'][0]['rotationIndex']==rot,(path,s['teams'])
  assert s['game121']['currentLeg']==leg and s['game121']['dartsThrown']==darts,(path,s['game121'])
  if not v3:await expect(p.locator('#homeThrower')).to_contain_text(['Alice','Bob'][rot])
  cards=p.locator('[data-121-player]:visible')
  await expect(cards).to_have_count(2)
  active=cards.locator('.g121-turn-state').filter(has_text='Throwing')
  await expect(active).to_have_count(1)
  await expect(cards.nth(rot).locator('.g121-turn-state')).to_contain_text('Throwing')
  draft=s.get('input') if v3 else (s.get('x01Input') or {}).get('expressionStr')
  projected=score-sum(int(n) for n in draft.split('+')) if draft and all(n.isdigit() for n in draft.split('+')) else score
  if v3:await expect(p.locator('.scoreboard .score>strong')).to_have_text([str(projected)]*2)
  else:
   await expect(p.locator('#homeScore')).to_have_text(str(projected));await expect(p.locator('#awayScore')).to_have_text(str(projected))
  return s
 s=await check(121,0,1,0)
 for value in ('24','57'):
  for digit in value:await p.locator(f'[data-do="key:{digit}"]' if v3 else f'[data-digit="{digit}"]').click()
  await p.locator('[data-do="enter"]' if v3 else '#x01EnterBtn').click();await p.wait_for_timeout(1700)
 await check(40,0,1,6)
 await expect(p.locator('[data-121-darts-left]')).to_have_text('9')
 await expect(p.locator('[data-121-average]:visible')).to_have_text(['24.0','57.0'])
 if not v3:
  await expect(p.locator('#p1HistoryCol .score-history-entry').first).to_have_text('24')
  await expect(p.locator('#p3HistoryCol .score-history-entry').nth(1)).to_have_text('57')
 else:
  await expect(p.locator('.last')).to_contain_text('Bob · 57')
 await p.locator('[data-do="checkout:1"]' if v3 else '[data-quick-checkout="1"]').click();await p.wait_for_timeout(1700)
 await check(126,1,2,0)
 await expect(p.locator('[data-121-high-out]:visible')).to_have_text(['40','—'])
 await expect(p.locator('[data-121-team-high-out]')).to_have_text('40')
 await expect(p.locator('[data-121-average]:visible')).to_have_text(['48.0','57.0'])
 # Undo removes the checkout and its visit from the same game snapshot.
 await p.locator('[data-do="undo"]' if v3 else '#undoBtnX01').click()
 await p.wait_for_timeout(1000)
 await check(40,0,1,6)
 await expect(p.locator('[data-121-average]:visible')).to_have_text(['24.0','57.0'])
 await expect(p.locator('[data-121-high-out]:visible')).to_have_text(['—','—'])
 await expect(p.locator('[data-121-team-high-out]')).to_have_text('—')
 await p.locator('[data-do="redo"]' if v3 else '#redoBtnX01').click();await p.wait_for_timeout(1000)
 await check(126,1,2,0)
 await p.reload()
 if not v3:await p.locator('#resumeGameBtn').first.click()
 await check(126,1,2,0)
 await expect(p.locator('[data-121-high-out]:visible')).to_have_text(['40','—'])
 await expect(p.locator('[data-121-average]:visible')).to_have_text(['48.0','57.0'])
 assert not errors,(path,errors)
 print('PASS',path,'pictured 24/57/40 turns, exact 3-dart averages, team best and resume',flush=True)
 await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  await asyncio.gather(*(run(b,base,path) for path in PATHS));await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
