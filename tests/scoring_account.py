"""Isolated browser checks for the account/Omni split. No real Firebase or board traffic."""
import asyncio
import functools
import http.server
import json
import os
from pathlib import Path
import threading
from urllib.parse import urlparse
from playwright.async_api import async_playwright, expect

REGISTRY = Path(__file__).resolve().parents[1] / 'release-registry.json'
PATHS = [v['path'] for v in json.loads(REGISTRY.read_text())['versions'] if v['status']=='active'] if REGISTRY.exists() else ['/','/v2/dev/','/v3/','/v4/']
APP = """
const apps=[];
export const getApps=()=>apps;
export const initializeApp=(config,name='[DEFAULT]')=>{const app={name};apps.push(app);return app};
export const getApp=(name='[DEFAULT]')=>apps.find(a=>a.name===name);
"""
AUTH = """
const sessions=new Map(), listeners=new Map();
export const getAuth=app=>app;
function user(email){return {email,isAnonymous:false,reload:async()=>{}}}
function current(auth){return auth.name==='blakeout-omni-access' && localStorage.getItem('qa-omni-email') ? user(localStorage.getItem('qa-omni-email')) : null;}
export const onAuthStateChanged=(auth,cb)=>{listeners.set(auth.name,cb);setTimeout(()=>cb(current(auth)),50);return ()=>listeners.delete(auth.name)};
export const signInWithEmailAndPassword=async(auth,email,password)=>{
  if(auth.name!=='blakeout-omni-access'||password!=='test-only')throw Object.assign(new Error('invalid'),{code:'auth/invalid-credential'});
  localStorage.setItem('qa-omni-email',email);listeners.get(auth.name)?.(current(auth));return {user:current(auth)};
};
export const signOut=async(auth)=>{localStorage.removeItem('qa-omni-email');listeners.get(auth.name)?.(null)};
export const sendPasswordResetEmail=async()=>{};
export const signInAnonymously=async()=>{throw Error('QA anonymous auth disabled')};
"""
class Server(http.server.ThreadingHTTPServer):
    request_queue_size=128
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*_): pass

async def run(browser,base,path,width,game='501',offline=False):
    v3=path=='/v3/'
    ctx=await browser.new_context(viewport={'width':width,'height':844},service_workers='block')
    async def route(r):
        u=urlparse(r.request.url)
        if r.request.url.startswith(base): return await r.continue_()
        if not offline and u.netloc=='www.gstatic.com' and u.path.endswith('/firebase-app.js'): return await r.fulfill(status=200,content_type='text/javascript',body=APP,headers={'Access-Control-Allow-Origin':'*'})
        if not offline and u.netloc=='www.gstatic.com' and u.path.endswith('/firebase-auth.js'): return await r.fulfill(status=200,content_type='text/javascript',body=AUTH,headers={'Access-Control-Allow-Origin':'*'})
        return await r.abort()
    await ctx.route('**/*',route)
    p=await ctx.new_page()
    errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
    await p.goto(base+path)
    await expect(p.locator('#startupNotice')).to_be_hidden(timeout=12000)
    account=p.locator('.blake-account-chip:visible').first
    await expect(account).to_be_visible()
    await expect(account).to_have_attribute('data-account-state','unavailable' if offline else 'out')
    if v3:
        await p.locator(f'[data-do="setup:{game}"]').click()
        await p.locator('[data-do="start"]').click()
    else:
        if game!='501': await p.select_option('#gameType',game,force=True)
        await p.locator('#startGameBtn').click()
    account=p.locator('.blake-account-chip:visible').first
    omni=p.locator('.omni-chip:visible').first
    await expect(account).to_be_visible()
    await expect(omni).to_be_visible()
    score=p.locator('.scoreboard .score strong').first if v3 else p.locator('#homeScore')
    initial=await score.inner_text()
    await account.click()
    modal=p.locator('#blakeAccountPanel')
    await expect(modal).to_be_visible()
    await expect(p.locator('#omniPanel')).not_to_be_visible()
    await expect(p.locator('#omniSignInFields')).to_be_visible()
    if offline:
        await expect(p.locator('#omniSignInNote')).to_contain_text("Can't reach sign-in")
        await p.locator('#omniSignInClose').click()
    else:
        await p.locator('#omniEmail').fill('qa-player-with-long-name@example.test')
        await p.locator('#omniPassword').fill('wrong')
        await p.locator('#omniSignInButton').click()
        await expect(p.locator('#omniSignInProblem')).to_contain_text("don't match")
        await p.locator('#omniPassword').fill('test-only')
        await p.locator('#omniSignInButton').click()
        await expect(p.locator('#omniAccount')).to_be_visible()
        await expect(p.locator('#omniAccountEmail')).to_have_text('qa-player-with-long-name@example.test')
        await p.locator('#omniSignInClose').click()
        await expect(account).to_have_attribute('data-account-state','in')
        await expect(account).to_have_attribute('aria-label','Account: signed in as qa-player-with-long-name@example.test')
        await expect(score).to_have_text(initial)
        await omni.click()
        await expect(p.locator('#omniControls')).to_be_visible()
        await expect(p.locator('#omniSignIn')).not_to_be_visible()
        await p.locator('#omniClose').click()
        out=os.getenv('BLAKEOUT_ACCOUNT_OUTPUT')
        if out:
            await p.screenshot(path=str(Path(out)/(path.replace('/','')+'_signedin_'+str(width)+str(game)+'.png')))
        # Actual reload restores named session independently from any board connection.
        await p.reload()
        if not v3:
            await p.locator('#resumeGameBtn').click()
        await expect(account).to_have_attribute('data-account-state','in')
        await account.click()
        await p.locator('#omniSignOut').click()
        await expect(p.locator('#omniSignIn')).to_be_visible()
        await p.locator('#omniSignInClose').click()
        await expect(account).to_have_attribute('data-account-state','out')
        await expect(score).to_have_text(initial)
        await omni.click()
        await expect(p.locator('#omniLocked')).to_be_visible()
        await expect(p.locator('#omniControls')).not_to_be_visible()
        await p.locator('#omniOpenAccount').click()
        await expect(modal).to_be_visible()
        await expect(p.locator('#omniPanel')).not_to_be_visible()
        await p.locator('#omniSignInClose').click()
    # Compact in-viewport control, no scoring surface horizontal scroll, no score changed.
    rect=await account.bounding_box()
    assert rect and rect['x']>=-1 and rect['x']+rect['width']<=width+1,rect
    assert await p.evaluate('document.documentElement.scrollWidth <= innerWidth+1'), (path,width)
    await expect(score).to_have_text(initial)
    if game == '501':
        if v3:
            await p.locator('[data-do="key:1"]').click()
            await p.locator('[data-do="key:0"]').click()
            await p.locator('[data-do="enter"]').click()
        else:
            await p.locator('[data-digit="1"]').click()
            await p.locator('[data-digit="0"]').click()
            await p.locator('#x01EnterBtn').click()
        await expect(score).to_have_text('491')
    assert not errors,errors
    print('PASS',path,width,game,'offline' if offline else 'sign in → board → restore → sign out',flush=True)
    await ctx.close()

async def main(base):
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
        for path in (os.environ.get('QA_PATHS','').split(',') if os.getenv('QA_PATHS') else PATHS):
            for w in (320,390,1280):
                await run(b,base,path,w)
            await run(b,base,path,390,offline=True)
        await b.close()
if __name__=='__main__':
    handler=functools.partial(Quiet,directory=Path(__file__).resolve().parents[1])
    with Server(('127.0.0.1',0),handler) as s:
        threading.Thread(target=s.serve_forever,daemon=True).start()
        try:asyncio.run(main(f'http://127.0.0.1:{s.server_port}'))
        finally:s.shutdown()
