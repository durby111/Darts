#!/usr/bin/env python3
"""Actual /dev/accounts/ in Chromium with synthetic Auth and Firestore.

Set BLAKEOUT_CHROMIUM to an installed Chromium-compatible browser.
All external traffic is denied or mocked. No email, account, or data leaves the fixture.
"""
import asyncio
import functools
import http.server
import os
from pathlib import Path
import shutil
import threading

from playwright.async_api import async_playwright, expect
from platform_test import APP, AUTH, QuietHandler

ROOT = Path(__file__).resolve().parents[2]
STORE = r"""
const owner='verified_owner';
const score={backendKey:'blakeout-darts-dev:1:901185136996:web:89d4f413520e66ff773271',participantIds:[owner],matchId:'match-stable',gameType:'501',
 createdAt:1700000000000,perPlayer:JSON.stringify([{playerId:owner,gameType:'501',points:501,darts:21,marks:0}]),
 legScores:'[]'};
export const getFirestore=()=>({});
export const doc=(_,collection,id)=>({collection,id});
export const getDocFromServer=async ref=>({exists:()=>ref.id===owner,data:()=>({name:'Same Player'})});
export const collection=(_,name)=>name;
export const where=(field,op,value)=>({field,op,value});
export const orderBy=()=>({});
export const documentId=()=>{};
export const limit=()=>({});
export const query=(name,...filters)=>({name,filters});
export async function getDocsFromServer({name,filters}){
 if(name==='blakeoutDevResults'&&filters[0].field==='participantIds'&&filters[0].value===owner)
  return {docs:[{id:'stable-result',data:()=>score}]};
 return {docs:[]};
}
"""


async def main():
    server = http.server.ThreadingHTTPServer(
        ('127.0.0.1', 0), functools.partial(QuietHandler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{server.server_port}'
    expected_url = f'{base}/dev/accounts/'
    try:
        async with async_playwright() as p:
            executable = os.environ.get('BLAKEOUT_CHROMIUM') or shutil.which('google-chrome') or shutil.which('chromium')
            browser = await p.chromium.launch(executable_path=executable, headless=True)
            for mobile in (False, True):
                for enabled in (False, True):
                    context = await browser.new_context(
                        service_workers='block', viewport={'width': 390 if mobile else 1280, 'height': 844},
                        has_touch=mobile, is_mobile=mobile,
                    )
                    await context.add_init_script("""
                      if (localStorage.getItem('platform-test-auth') === null)
                        localStorage.setItem('platform-test-auth', 'null');
                    """)

                    async def route(r):
                        url = r.request.url
                        name = url.rsplit('/', 1)[-1]
                        modules = {'firebase-app.js': APP, 'firebase-auth.js': AUTH + "\nexport const browserSessionPersistence='SESSION';", 'firebase-firestore.js': STORE}
                        if url.startswith('https://www.gstatic.com/firebasejs/10.13.2/') and name in modules:
                            await r.fulfill(content_type='text/javascript', body=modules[name])
                        elif url == base + '/dev/js/account-provider-config.js' and enabled:
                            source = (ROOT / 'dev/js/account-provider-config.js').read_text()
                            source = source.replace('ACCOUNT_EMAIL_LINK_ENABLED = false', 'ACCOUNT_EMAIL_LINK_ENABLED = true')
                            await r.fulfill(content_type='text/javascript', body=source)
                        elif url.startswith(base + '/'):
                            await r.continue_()
                        else:
                            await r.abort()

                    await context.route('**/*', route)
                    page = await context.new_page()
                    page.set_default_timeout(6000)
                    await page.goto(expected_url)
                    await expect(page.locator('#passwordSignIn')).to_be_enabled()
                    await page.get_by_text('Forgot your password or username?').click()
                    await page.locator('#recoveryEmail').fill('owner@example.com')
                    await expect(page.locator('#accountPassword')).to_have_value('')
                    await page.get_by_role('button', name='Send password reset email').click()
                    await expect(page.locator('#accountStatus')).to_contain_text('If this email has a password account')
                    assert await page.evaluate('sentReset.email') == 'owner@example.com'
                    assert await page.evaluate('sentReset.settings.url') == expected_url
                    await page.evaluate("authFailure='auth/user-not-found'")
                    await page.locator('#recoveryEmail').fill('unknown@example.invalid')
                    await page.get_by_role('button', name='Send password reset email').click()
                    await expect(page.locator('#accountStatus')).to_contain_text('If this email has a password account')
                    await page.evaluate("authFailure=null")

                    await page.locator('#accountEmail').fill('owner@example.com')
                    await page.locator('#accountPassword').fill('Test-only-existing-password!')
                    await page.locator('#passwordSignIn').click()
                    await expect(page.locator('#identity')).to_contain_text('verified_owner')
                    await expect(page.locator('#displayName')).to_have_value('Same Player')
                    await expect(page.locator('#records')).to_contain_text('match-stable')
                    await expect(page.locator('#lifetimeSummary')).to_contain_text('1 matches · 21 actual darts · 501 points')
                    await page.locator('#signOut').click()
                    await expect(page.locator('#recordsPanel')).to_be_hidden()

                    if not enabled:
                        await expect(page.locator('#emailLinkPanel')).to_be_hidden()
                        await page.goto(expected_url + '?mode=signIn&oobCode=fixture-only')
                        await expect(page.locator('#passwordSignIn')).to_be_enabled()
                        await expect(page.locator('#emailLinkPanel')).to_be_hidden()
                        await expect(page.locator('#recordsPanel')).to_be_hidden()
                    else:
                        await page.locator('#emailLinkPanel summary').click()
                        await page.locator('#linkEmail').fill('owner@example.com')
                        await page.get_by_role('button', name='Send sign-in link').click()
                        await expect(page.locator('#accountStatus')).to_contain_text('Check your inbox for a sign-in link')
                        assert await page.evaluate('sentLink.settings.url') == expected_url
                        assert await page.evaluate('sentLink.settings.handleCodeInApp') is True
                        await page.goto(expected_url + '?mode=signIn&oobCode=fixture-only')
                        await expect(page.locator('#linkEmail')).to_have_value('')
                        await expect(page.locator('#completeLink')).to_be_visible()
                        await page.locator('#linkEmail').fill('owner@example.com')
                        await page.get_by_role('button', name='Complete email sign-in').click()
                        await expect(page.locator('#identity')).to_contain_text('verified_owner')
                        await expect(page.locator('#displayName')).to_have_value('Same Player')
                        await expect(page.locator('#records')).to_contain_text('match-stable')
                        await expect(page.locator('#lifetimeSummary')).to_contain_text('1 matches · 21 actual darts · 501 points')
                        assert page.url == expected_url
                        assert await page.evaluate('testPersistence.value') == 'SESSION'
                    assert await page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
                    print(f"PASS {'portrait' if mobile else 'desktop mouse'} reset and email-link {'enabled in fixture' if enabled else 'default-off'}", flush=True)
                    await context.close()
            await browser.close()
    finally:
        server.shutdown()


if __name__ == '__main__':
    asyncio.run(main())
