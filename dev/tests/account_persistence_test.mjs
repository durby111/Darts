import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const calls=[],auth={currentUser:null};let fail=false;
const config={apiKey:'synthetic',projectId:'blakeout-darts-dev',appId:'1:901185136996:web:89d4f413520e66ff773271',authDomain:'blakeout-darts-dev.firebaseapp.com'};
const sdk={getAuth:()=>auth,browserLocalPersistence:'local',browserSessionPersistence:'session',setPersistence:async(_,p)=>{calls.push(p);if(fail)throw Error('Storage unavailable');},onAuthStateChanged:(_,fn)=>fn(auth.currentUser),signInWithEmailAndPassword:async()=>{calls.push('login');auth.currentUser={uid:'synthetic'};return {user:auth.currentUser};}};
const fixtures={'./firebase-config.js':{firebaseConfig:config},'firebase-app.js':{getApps:()=>[],initializeApp:options=>({options})},'firebase-auth.js':sdk,'firebase-firestore.js':{getFirestore:()=>({})}};
const context=vm.createContext({console,URL,TextEncoder}),cache=new Map();
async function load(spec){
 const key=spec.startsWith('https:')?spec.split('/').at(-1):spec;if(cache.has(key))return cache.get(key);
 const value=fixtures[key];
 const mod=value?new vm.SyntheticModule(Object.keys(value),function(){for(const[k,v]of Object.entries(value))this.setExport(k,v);},{context}):new vm.SourceTextModule(fs.readFileSync(new URL('../js/'+key.replace(/^\.\//,''),import.meta.url),'utf8'),{context,importModuleDynamically:load,initializeImportMeta(meta){meta.url=new URL('../js/'+key.replace(/^\.\//,''),'https://example.invalid/dev/tests/test.mjs').href;}});
 cache.set(key,mod);await mod.link(load);await mod.evaluate();return mod;
}
const api=(await load('./platform.js')).namespace;
await api.initPlatform();assert.deepEqual(calls,[],'Loading home must not promote persistence');
await api.signInAccount('synthetic@example.invalid','synthetic',{remember:false});assert.deepEqual(calls,['session','login']);calls.length=0;
await api.initPlatform();assert.deepEqual(calls,[]);
await api.signInAccount('synthetic@example.invalid','synthetic',{remember:true});assert.deepEqual(calls,['local','login']);calls.length=0;
fail=true;await assert.rejects(api.signInAccount('synthetic@example.invalid','synthetic',{remember:false}),/Storage unavailable/);assert.deepEqual(calls,['session']);
console.log('PASS restored sessions unchanged, explicit session/local choices precede sign-in, failed persistence prevents authentication');

// Password reset neither prompts for a password nor exposes whether a user
// exists. The default-off email-link code has no provider side effects.
fail=false;auth.currentUser=null;calls.length=0;
const email='synthetic@example.invalid';
await assert.rejects(api.sendAccountLink(email),/unavailable/);
await assert.rejects(api.completeAccountLink(email),/unavailable/);
assert.deepEqual(calls,[]);
sdk.sendPasswordResetEmail=async(_,address,settings)=>{
 assert.equal(settings.handleCodeInApp,false);
 assert.equal(settings.url,'https://example.invalid/dev/accounts/');
 calls.push(address);
 if(address!==email)throw Object.assign(new Error('Account not found'),{code:'auth/user-not-found'});
};
// Synthetic module exports are fixed at construction, so build a fresh fixture.
cache.clear();
const standard=(await load('./platform.js')).namespace;
await standard.resetAccountPassword(email);
await standard.resetAccountPassword('unknown@example.invalid');
assert.deepEqual(calls,[email,'unknown@example.invalid']);
console.log('PASS reset sends the approved return URL and normalizes unknown-email outcome');

cache.clear();calls.length=0;
auth.app={options:config};
fixtures['./account-provider-config.js']={ACCOUNT_PROVIDERS:{},ACCOUNT_PROVIDER_PROJECT:config.projectId,ACCOUNT_EMAIL_LINK_ENABLED:true};
const location={href:'https://example.invalid/dev/accounts/'};
context.location=location;
context.history={state:null,replaceState:(_,__,path)=>{location.href=new URL(path,location.href).href;}};
const existing={uid:'original-record-owner',email,emailVerified:true,isAnonymous:false};
Object.assign(sdk,{
 sendSignInLinkToEmail:async(_,address,settings)=>{
   assert.equal(address,email);
   assert.equal(settings.url,'https://example.invalid/dev/accounts/');
   assert.equal(settings.handleCodeInApp,true);calls.push('send-link');
 },
 isSignInWithEmailLink:(_,url)=>new URL(url).searchParams.get('mode')==='signIn',
 signInWithEmailLink:async(_,address,link)=>{
   assert.equal(address,email);assert.equal(link,location.href);
   auth.currentUser=existing;calls.push('sign-in-link');return {user:existing};
 }
});
const link=(await load('./platform.js')).namespace;
await link.sendAccountLink(email);
location.href+='?mode=signIn&oobCode=synthetic-only';
assert.equal(link.isAccountLink(),true);
assert.equal((await link.completeAccountLink(email,{remember:false})).uid,existing.uid);
assert.equal(link.requireVerifiedAccount().uid,existing.uid);
assert.equal(location.href,'https://example.invalid/dev/accounts/');
await assert.rejects(link.completeAccountLink(email),/No usable sign-in link/);
assert.deepEqual(calls,['send-link','session','sign-in-link']);
console.log('PASS synthetic passwordless completion reuses UID, honors session mode and clears the redeemed URL');
