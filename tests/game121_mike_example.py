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
  await p.locator('[data-field="darts"]').select_option('9')
  for i,n in enumerate(['Alice','Bob']):
   await p.locator(f'[data-field="name.p.{i}"]').fill(n);await p.locator(f'[data-field="name.p.{i}"]').press('Tab')
  await p.locator('[data-do="start"]').click()
 else:
  if path=='/v4/':
   await p.locator('#changeGameBtn').click();await p.locator('#gameTypeGrid [data-game-value="121"]').click()
  else:await p.locator('#gameType').evaluate("el=>{el.value='121';el.dispatchEvent(new Event('change',{bubbles:true}))}")
  await p.locator('#game121Mode').select_option('coop')
  await p.locator('#dartsPerLeg').evaluate("el=>{el.value='9';el.dispatchEvent(new Event('change',{bubbles:true}))}")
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
 # Mike's exact example: Alice/Home enters 21 manually; both sides see 100.
 for digit in '21':await p.locator(f'[data-do="key:{digit}"]' if v3 else f'[data-digit="{digit}"]').click()
 await p.locator('[data-do="enter"]' if v3 else '#x01EnterBtn').click();await p.wait_for_timeout(1700)
 await check(100,1,1,3)
 if not v3:
  await expect(p.locator('#p1HistoryCol .score-history-entry').first).to_have_text('21');await expect(p.locator('#p3HistoryCol')).not_to_contain_text('21')
 else:
  await expect(p.locator('.last')).to_contain_text('Alice · 21')
 await visit([(20,3),(20,2)]);await check(126,0,2,0)
 await expect(p.locator('[data-121-checkouts]:visible')).to_have_text(['0 checkouts','1 checkout'])
 await expect(p.locator('[data-121-high-out]:visible')).to_have_text(['—','100']);await expect(p.locator('[data-121-team-high-out]')).to_have_text('100')
 await expect(p.locator('[data-121-average]:visible')).to_have_text(['21.0','150.0'])
 await visit([(12,3)]);await check(90,1,2,3)
 await visit([(25,1)]);await check(65,0,2,6)
 if not v3: await expect(p.locator('#p1HistoryCol')).to_contain_text('36');await expect(p.locator('#p3HistoryCol')).to_contain_text('25')
 await visit([(25,1),(20,2)]);s=await check(131,1,3,0)
 await expect(p.locator('[data-121-checkouts]:visible')).to_have_text(['1 checkout','1 checkout'])
 await expect(p.locator('[data-121-high-out]:visible')).to_have_text(['65','100']);await expect(p.locator('[data-121-team-high-out]')).to_have_text('100')
 await expect(p.locator('[data-121-average]:visible')).to_have_text(['45.8','75.0'])
 assert [r['checkoutThrower'] for r in s['game121']['legResults']]==['Bob','Alice'] and s['game121']['legsWon']==[2]
 if v3:
  await p.locator('[data-do="pause"]').click();await p.get_by_text('Finish or discard challenge',exact=True).click();await p.locator('[data-do="end121"]').click()
 else:
  await p.locator('#menuBtn').click();await p.locator('#gameMenuEnd121Btn').click()
  if path=='/v2/dev/':await p.get_by_role('button',name='End & Show Stats').click()
 await expect(p.locator('.g121-results [data-121-wins]')).to_have_text('2')
 await expect(p.locator('.g121-results [data-121-member-checkouts]')).to_have_text(['1','1'])
 await expect(p.locator('.heat121-summary article')).to_have_count(2)
 assert not errors,(path,errors)
 print('PASS',path,'exact 21,100,36,25,65 shared score and individual checkouts, dual history rows',flush=True)
 await c.close()
async def main(base):
 async with async_playwright() as pw:
  b=await pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
  await asyncio.gather(*(run(b,base,path) for path in PATHS));await b.close()
with Server(('127.0.0.1',0),functools.partial(Quiet,directory=ROOT)) as s:
 threading.Thread(target=s.serve_forever,daemon=True).start()
 try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
 finally:s.shutdown()
