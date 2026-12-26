"""Celebration titles stay readable: nothing is painted over the lettering, nothing is
cropped, and result banners never show in slices around the artwork.
Real scoring UI in isolated contexts; no Firebase or board traffic.
Set CHROMIUM_PATH, and optionally CHEER_SHOT to a folder for screenshots."""
import asyncio,functools,os,threading
from pathlib import Path
from scoring_account import PATHS,Server,Quiet
from playwright.async_api import async_playwright,expect

SIZES=[(820,1180),(390,844),(1180,820),(844,390)]
# Follow each lettering box through the canvases and note any later paint across it.
TRACK='''(()=>{
 const P=CanvasRenderingContext2D.prototype,boxes=new WeakMap(),covered=new WeakMap()
 const at=(m,x,y,w,h)=>{const p=[[x,y],[x+w,y],[x,y+h],[x+w,y+h]].map(([a,b])=>[m.a*a+m.c*b+m.e,m.b*a+m.d*b+m.f]);const X=p.map(q=>q[0]),Y=p.map(q=>q[1]);return [Math.min(...X),Math.min(...Y),Math.max(...X),Math.max(...Y)]}
 const over=(a,b)=>Math.min(a[2],b[2])-Math.max(a[0],b[0])>1&&Math.min(a[3],b[3])-Math.max(a[1],b[1])>1
 const paint=(c,r,what)=>{
  if(r[0]<=0&&r[1]<=0&&r[2]>=c.width&&r[3]>=c.height){boxes.set(c,[]);covered.set(c,[]);return}
  for(const b of boxes.get(c)||[])if(over(r,b.box))covered.get(c).push(what+' over '+b.text)
 }
 const text=P.fillText,rect=P.fillRect,image=P.drawImage
 P.fillText=function(t,x,y,max){
  const m=this.measureText(t),w=Math.min(m.width,max??Infinity),c=this.canvas
  if(!boxes.has(c)){boxes.set(c,[]);covered.set(c,[])}
  boxes.get(c).push({text:t,box:at(this.getTransform(),x-w/2,y-m.actualBoundingBoxAscent,w,m.actualBoundingBoxAscent+m.actualBoundingBoxDescent)})
  return text.apply(this,arguments)
 }
 P.fillRect=function(x,y,w,h){paint(this.canvas,at(this.getTransform(),x,y,w,h),'fill');return rect.apply(this,arguments)}
 P.drawImage=function(s,...a){
  const full=a.length<8,[sx,sy,sw,sh,dx,dy,dw,dh]=full?[0,0,s.width,s.height,a[0],a[1],a[2]??s.width,a[3]??s.height]:a
  const m=this.getTransform();paint(this.canvas,at(m,dx,dy,dw,dh),'image')
  const out=image.apply(this,arguments)
  for(const b of boxes.get(s)||[]){
   const [l,t,r,d]=b.box
   if(r<=sx||l>=sx+sw)continue // the picture half of the frame carries no lettering
   const box=at(m,dx+(l-sx)*dw/sw,dy+(t-sy)*dh/sh,(r-l)*dw/sw,(d-t)*dh/sh)
   if(!boxes.has(this.canvas)){boxes.set(this.canvas,[]);covered.set(this.canvas,[])}
   boxes.get(this.canvas).push({text:b.text,box})
   if(l<sx-1||t<sy-1||r>sx+sw+1||d>sy+sh+1)covered.get(this.canvas).push('crop of '+b.text)
  }
  return out
 }
 window.readCheer=()=>{
  const c=document.querySelector('canvas[data-impact]');if(!c)return null
  const r=c.getBoundingClientRect(),bg=getComputedStyle(c.parentElement).backgroundImage
  const h=document.querySelector('.finish h1')?.getBoundingClientRect()
  const cards=[...document.querySelectorAll('#winnerModal .modal-content,#chicagoLegModal .modal-content')].filter(e=>e.getClientRects().length)
  const found=boxes.get(c)||[]
  return {label:c.dataset.impact,texts:[...new Set(found.map(b=>b.text))],covered:[...new Set(covered.get(c))],
   cropped:found.filter(b=>b.box[0]<-1||b.box[1]<-1||b.box[2]>c.width+1||b.box[3]>c.height+1).map(b=>b.text),
   onScreen:r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,
   headingClear:!h||h.bottom<=r.top||!/rgba/.test(bg),cards:cards.map(e=>getComputedStyle(e).opacity)}
 }
})()'''

async def open_game(b,base,path,size,game,reduced=False,name=None):
    v3=path=='/v3/'
    c=await b.new_context(viewport={'width':size[0],'height':size[1]},service_workers='block',reduced_motion='reduce' if reduced else 'no-preference')
    await c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
    await c.add_init_script(TRACK)
    p=await c.new_page();p.set_default_timeout(9000);p.errors=[];p.on('pageerror',lambda e:p.errors.append(str(e)))
    await p.goto(base+path);await expect(p.locator('#startupNotice')).to_be_hidden(timeout=15000)
    if v3:
        await p.locator(f'[data-do="setup:{game}"]').first.click();await p.locator('[data-do="start"]').click()
    else:
        if path=='/v4/':
            if await p.locator('#changeGameBtn').is_visible():await p.locator('#changeGameBtn').click()
            await p.locator(f'#gameTypeGrid [data-game-value="{game}"]').click()
        else:await p.locator('#gameType').evaluate("(el,g)=>{el.value=g;el.dispatchEvent(new Event('change',{bubbles:true}))}",game)
        if name:await p.locator('#player1').fill(name)
        await p.locator('#startGameBtn').click()
    return c,p

async def check(p,tag,label):
    """Sample the throw, settle and hold phases, not only the final frame."""
    await expect(p.locator('canvas[data-impact]')).to_have_attribute('data-impact',label)
    seen=0
    for wait in (60,120,250,700):
        await p.wait_for_timeout(wait)
        s=await p.evaluate('readCheer()')
        if not s or not s['texts']:continue
        seen+=1
        assert s['label'] in s['texts'] and len(s['texts'])==2,(tag,s)
        assert not s['covered'] and not s['cropped'],(tag,s)
        assert s['onScreen'] and s['headingClear'],(tag,s)
        assert all(o=='0' for o in s['cards']),(tag,s)
    assert seen>=2,(tag,'celebration was not painted')
    if os.environ.get('CHEER_SHOT'):await p.screenshot(path=str(Path(os.environ['CHEER_SHOT'])/(tag.replace(' ','-')+'.png')))

async def x01(b,base,path,size,reduced=False):
    v3=path=='/v3/';tag=f"{path.strip('/').split('/')[0]} x01 {size[0]}x{size[1]}{' reduced' if reduced else ''}"
    c,p=await open_game(b,base,path,size,'301',reduced)
    async def score(n):
        for d in str(n):await p.locator(f'[data-do="key:{d}"]' if v3 else f'[data-digit="{d}"]').first.click()
        await p.locator('[data-do="enter"]' if v3 else '#x01EnterBtn').first.click()
    gone=lambda:expect(p.locator('canvas[data-impact]')).to_have_count(0,timeout=5000)
    await score(180);await check(p,tag+' maximum','MAXIMUM');await gone()
    await score(100);await check(p,tag+' ton','TON');await gone()
    await score(81);await p.wait_for_timeout(800);await gone()
    await score(140);await check(p,tag+' high','HIGH SCORE');await gone()
    await score(40);await check(p,tag+' checkout','CHECKOUT');await gone()
    if v3:await expect(p.locator('[data-do="again"]')).to_be_visible();await p.locator('[data-do="again"]').click()
    else:
        card=p.locator('#winnerModal .modal-content')
        await expect(card).to_have_css('opacity','1')
        await p.locator('#playAgainBtn').click();await expect(p.locator('#winnerModal')).to_be_hidden()
    assert not p.errors,p.errors
    print('PASS',tag,'maximum, ton, high score, checkout, result controls',flush=True);await c.close()

async def cricket(b,base,path,size,name=None):
    v3=path=='/v3/';tag=f"{path.strip('/').split('/')[0]} cricket {size[0]}x{size[1]}{' long' if name else ''}"
    c,p=await open_game(b,base,path,size,'cricket',name=name)
    async def tap(s):await p.locator(s).first.dispatch_event('click' if v3 else 'pointerdown')
    m=lambda t,k:f'[data-do="mark:{t}:{k}"]' if v3 else f'[data-target="{t}"][data-multiplier="{k}"]'
    async def turn(*hits):
        for h in hits:await tap(m(*h))
        await tap('[data-do="enter"]' if v3 else '#enterBtn')
    async def miss():
        await p.wait_for_timeout(1300)
        if v3:await tap('[data-do="dartmiss"]');await tap('[data-do="enter"]')
        else:await tap('#missBtn')
        await p.wait_for_timeout(1300)
    await turn((20,3),(19,3),(18,3));await check(p,tag+' triple','TRIPLE');await miss()
    await turn((17,3),(16,3),(15,3));await miss()
    await turn(('Bull',2),('Bull',1));await check(p,tag+' winner','MATCH WINNER')
    assert not p.errors,p.errors
    print('PASS',tag,'triple, match winner',flush=True);await c.close()

async def bed(b,base,path,size):
    c,p=await open_game(b,base,path,size,'minnesota')
    await p.locator('[data-target="Bed"]:visible').first.click();await p.locator('#enterBtn').click()
    await check(p,f'v2 bed {size[0]}x{size[1]}','THREE IN A BED')
    assert not p.errors,p.errors
    print('PASS v2 three in a bed',size,flush=True);await c.close()

async def plain(b,base,path,size):
    """V4 has no artwork; its result banner must simply be complete and on screen."""
    c,p=await open_game(b,base,path,size,'301')
    for n in (180,100,81,60,40):
        for d in str(n):await p.locator(f'[data-digit="{d}"]').first.click()
        await p.locator('#x01EnterBtn').click();await p.wait_for_timeout(760)
    await expect(p.locator('#winnerName')).to_have_text('Home')
    assert await p.locator('.blake-impact-stage').count()==0
    for s in ('#winnerHeading','#winnerName','#winnerScores','#playAgainBtn'):
        hit=await p.locator(s).evaluate("e=>{e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();const t=document.elementFromPoint(r.left+Math.min(r.width/2,40),r.top+r.height/2);return r.left>=0&&r.right<=innerWidth+1&&(t===e||e.contains(t))}")
        assert hit,(path,size,s)
    assert not p.errors,p.errors
    print('PASS v4 result banner unobstructed',size,flush=True);await c.close()

async def main(base):
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
        jobs=[]
        for size in SIZES:
            for path in PATHS:
                if path=='/v4/':jobs.append(lambda s=size,q=path:plain(b,base,q,s));continue
                jobs.append(lambda s=size,q=path:x01(b,base,q,s));jobs.append(lambda s=size,q=path:cricket(b,base,q,s))
                if path!='/v3/':jobs.append(lambda s=size,q=path:bed(b,base,q,s))
        jobs+=[lambda:x01(b,base,'/v2/dev/',SIZES[0],True),lambda:x01(b,base,'/v3/',SIZES[0],True),
               lambda:cricket(b,base,'/v2/dev/',SIZES[1],'Christopher Montgomery')]
        gate=asyncio.Semaphore(4)
        async def limited(job):
            async with gate:await job()
        results=await asyncio.gather(*(limited(j) for j in jobs),return_exceptions=True)
        bad=[r for r in results if isinstance(r,BaseException)]
        for r in bad:print('FAIL',str(r)[:700],flush=True)
        await b.close()
        assert not bad,f'{len(bad)} of {len(results)} celebration checks failed'
        print('PASS all',len(results),'celebration readability checks')
if __name__=='__main__':
    with Server(('127.0.0.1',0),functools.partial(Quiet,directory=Path(__file__).resolve().parents[1])) as s:
        threading.Thread(target=s.serve_forever,daemon=True).start()
        try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
        finally:s.shutdown()
