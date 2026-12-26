import {isEscalatingShark,renderSharkTank} from './shark-tank.mjs';
import { nextDashTarget, addDashDart, renderDash } from './dash.mjs';
import { render121Heatmaps } from './game121-heatmap.mjs?v=20261226-shark-dash';
import { MODES121, mode121, label121, WIN121_INCREMENTS, default121WinIncrement, win121ConfigValue, win121Increment, reached121StartFor, display121LegsLeft, cooperative121Members, display121ActiveSide, render121SideTargets, render121Readout, render121LegResults, challenge121Title } from './game121-modes.mjs?v=20261226-shark-dash';
import { playX01Darts } from './omni/omni-x01.js';
import * as Impact from './impact.mjs?v=20261226-readable'
import * as Audio from './arcade.mjs?v=20261225-cheer'
import {closedTogether} from './notation.mjs'
import * as E from './entry.mjs'
import {mountMap} from './map.mjs?v=5'
import {layout} from './diagram.mjs?v=5'
import {tagFlags} from './tags.mjs'
import * as R from './rules.mjs?v=20261226-shark-dash'
import * as B from './bracket.mjs?v=5'
import * as Bot from './bot.mjs'
import {games} from './games.mjs?v=20261226-shark-dash'
import {scorer} from './omni/omni-bridge.js'
import {openCork} from './omni/omni-cork.js'

const $=s=>document.querySelector(s),main=$('main'),dlg=$('dialog'),esc=v=>String(v??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k])),id=()=>crypto.randomUUID(),clone=structuredClone,def=R.def
const key='flightlab.6b1c5f76.sandbox.v1', palette={Volt:['#cdfc54','#111319','#1b1e26','#f6f7fa'],Ice:['#63e0ff','#0c1924','#172b3d','#edfaff'],Ember:['#ffa366','#231517','#362124','#fff4e9'],Lilac:['#d0a5ff','#1b1527','#2b223b','#f6ecff'],Day:['#146041','#f1f4ef','#ffffff','#142420']}
let db=JSON.parse(localStorage.getItem(key)||'null')||{pref:{theme:'Volt',scale:100},roster:[],fav:[],saved:[],events:[],sessions:[],records:[],looks:[]}
let page='Play',tab='All',query='',cfg,session,g,t,noticeTimer,missUntil=0,viewOnly=false
const save=()=>{
 try{localStorage.setItem(key,JSON.stringify(db))}
 catch{
  for(let s of db.sessions){s.past=s.past.slice(-10);s.future=s.future.slice(-5)}
  try{localStorage.setItem(key,JSON.stringify(db))}
  catch{toast('Storage full. New changes are in memory only. Remove a photo or preset.',10000)}
 }
}
window.addEventListener('storage',e=>{
 if(e.key!==key||!e.newValue)return
 db=JSON.parse(e.newValue)
 if(page==='Match'){
 session=db.sessions.find(s=>s.id===session.id)
 if(!session)return nav('Play')
 g=R.use(session.g)
 }
 if(page==='Event')t=db.events.find(x=>x.id===t.id)
 if(!dlg.open&&page!=='Setup'&&!['INPUT','SELECT'].includes(document.activeElement.tagName))render(true)
})
function toast(s,ms=2500){clearTimeout(noticeTimer);$('#toast').textContent=s;noticeTimer=setTimeout(()=>$('#toast').textContent='',ms)}
function colors(){
 let p=db.pref,[a,b,c,d]=palette[p.theme],el=document.documentElement
 a=p.accent||a
 let rgb=a.slice(1).match(/../g).map(s=>parseInt(s,16)),bright=rgb[0]*.299+rgb[1]*.587+rgb[2]*.114>147
 for(let [k,v] of Object.entries({acid:a,bg:b,panel:c,ink:d,on:bright?'#101413':'#ffffff',mark:p.mark||a}))el.style.setProperty('--'+k,v)
 el.style.setProperty('--poster',bright?a:'#c9efa4');el.style.setProperty('--tag-alert',p.theme==='Day'?'#a11325':'#ff908b');el.style.fontSize=p.scale+'%';document.body.dataset.depth=p.depth===true;document.body.dataset.day=p.theme==='Day';document.body.dataset.texture=p.texture||''
 document.body.style.backgroundImage=p.photo?`linear-gradient(${b}e6,${b}e6),url("${p.photo}")`:''
}
const paths={Play:'M12 2a10 10 0 1 0 .01 0M12 6a6 6 0 1 0 .01 0M12 10a2 2 0 1 0 .01 0',Players:'M9 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM1 21a8 7 0 0 1 16 0M16 4q7 4 0 8m2 3q4 1 5 6',Tournaments:'M6 3h12v6a6 6 0 0 1-12 0ZM6 5H2q0 7 5 7m11-7h4q0 7-5 7M12 15v6m-5 0h10',History:'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v6l4 2',Settings:'M3 6h5m4 0h9M8 4h4v4H8zM3 17h10m4 0h4m-8-2h4v4h-4z',heart:'M12 21 3 12C-3 4 7-1 12 6c5-7 15-2 9 6Z',search:'M11 3a8 8 0 1 0 .01 0M17 17l5 5',start:'M6 3l14 9-14 9z',close:'M5 5l14 14M5 19 19 5',plus:'M12 4v16M4 12h16',star:'M12 2l3 7 7 .6-5.5 5 1.7 7L12 18l-6.2 3.6 1.7-7-5.5-5L9 9Z',edit:'M4 20l1-5L17 3l4 4L9 19Z',trash:'M3 6h18M9 3h6M5 6l2 15h10l2-15M10 10v7m4-7v7',undo:'M9 4 3 10l6 6M4 10h11a6 6 0 0 1 0 12',shuffle:'M3 6h3c6 0 6 12 12 12h3M3 18h3c6 0 6-12 12-12h3M18 3l3 3-3 3m0 6 3 3-3 3',bolt:'M14 1 3 14h8l-1 9 11-14h-9z',back:'M9 5h13v14H9l-7-7zM12 9l6 6m0-6-6 6'}
const icon=(k,fill=false)=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="${fill?'currentColor':'none'}" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[k]}"/></svg>`
const btn=(a,label,c='',attr='')=>`<button type="button" data-do="${esc(a)}" class="${c}" ${attr}>${label}</button>`,ib=(a,k,title,c='')=>btn(a,icon(k),c+' square',`aria-label="${esc(title)}" title="${esc(title)}"`),on=b=>b?'on':'',dis=b=>b?'disabled':''
const select=(k,v,arr,label)=>`<label>${esc(label)}<select data-field="${k}" aria-label="${esc(label||'Player type and bot level')}">${arr.map(x=>{let [val,l]=Array.isArray(x)?x:[x,x];return `<option value="${esc(val)}" ${String(v)===String(val)?'selected':''}>${esc(l)}</option>`}).join('')}</select></label>`
const input=(k,v,lab,attr='')=>`<label>${esc(lab)}<input data-field="${k}" aria-label="${esc(lab||(k.startsWith('name.')?'Player '+(+k.split('.').at(-1)+1)+' name':k))}" maxlength="32" value="${esc(v)}" ${attr}></label>`
const check=(k,v,l)=>`<label class="check"><input type="checkbox" data-field="${k}" ${v?'checked':''}> ${esc(l)}</label>`
const heading=(title,tag='BlakeOut Darts',action='')=>`<div class="split heading"><div><small>${esc(tag)}</small><h1>${esc(title)}</h1></div>${action}</div>`
const range=(n,b=1)=>Array.from({length:n},(_,i)=>i+b)
const shuffle=a=>{for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function modal(title,html){Impact.stop();dlg.innerHTML=`<div class="split"><h2>${esc(title)}</h2>${ib('close','close','Close','quiet')}</div>${html}`;if(!dlg.open)dlg.showModal()}
function header(){
 $('header').innerHTML=`<div class="bar">${btn('nav:Play',`<svg viewBox="0 0 44 32" aria-hidden="true"><path fill="currentColor" d="M0 30 18 2h10L10 30Zm14 0L32 2h11L25 30Zm16 0 8-13 4 13Z"/></svg><b>BlakeOut</b><em>Temp Dev</em>`,'brand')}<nav>${['Play','Tournaments','Players','History','Settings'].map(k=>btn('nav:'+k,icon(k)+k,on(k===page||k==='Play'&&['Match','Setup'].includes(page)||k==='Tournaments'&&page==='Event'))).join('')}</nav><div class="blake-header-actions">${db.sessions.length&&!viewOnly&&page!=='Match'?btn('resume',icon('start',true)+'Resume','primary compact'):'<span class="device">Local only</span>'}${['Match','Setup'].includes(page)?'':$('#blakeVersionTemplate').innerHTML}</div></div>`
}
function nav(k){
 Impact.stop()
 page=k
 // Scope the marker to this browser history entry, never to the last global save.
 try{history.replaceState({...history.state,flightLabScorer:k==='Match'?session.id:null},'')}catch{}
 dlg.close();viewOnly=false;render();window.scrollTo(0,0);main.setAttribute('tabindex','-1');main.focus({preventScroll:true})}
function render(preserveCamera=false){
 if(page!=='Match'||preserveCamera)Impact.stop()
 if(page==='Match')Impact.prepare(db.celebrations!==false)
 const prior=preserveCamera&&mapController?.snapshot()
 mapController?.destroy()
 mapController=null
 colors();header();document.body.dataset.page=page;document.body.toggleAttribute('data-121-layout',page==='Match'&&!!g?.game121)
 main.innerHTML=({Play:home,Setup:setup,Match:match,Settings:settings,History:historyView,Players:players,Tournaments:events,Event:eventView})[page]()
 if(page==='Match')Impact.reposition()
 if(page==='Event'&&t.status==='registration')reviewTags(t.registrations)
 const view=$('#mapViewport')
 if(view){
  mapController=mountMap(view,prior)
  if(!prior)requestAnimationFrame(()=>{if(view.isConnected)view.scrollIntoView({block:'nearest'})})
 }
 document.dispatchEvent(new CustomEvent('scorerRendered'))
}
function art(){
 let sectors='',nums=[20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5]
 for(let i=0;i<20;i++){
 let a=i*18
 sectors+=`<g transform="rotate(${a})">${[161,151,108,98].map((r,j)=>`<path d="M0 0L${-.156434*r} ${-.98769*r}A${r} ${r} 0 0 1 ${.156434*r} ${-.98769*r}Z" fill="${j%2?i%2?'#dfe1d9':'#1b1d24':i%2?'#8376ff':'#ceff4d'}" stroke="#10121a" stroke-width="1"/>`).join('')}<text y="-169" fill="white" text-anchor="middle" font-size="19" font-family="display">${nums[i]}</text></g>`
 }
 const dart=`<path d="M0 0 52-2V2Z" fill="#fafbe9"/><path d="M40-3L52-8H143L161-4H251V4H161L143 8H52L40 3Z" fill="#e8e9eb" stroke="#12131e" stroke-width="3"/><path d="M48 2H151L142 6H54Z" fill="#83848c"/><path stroke="#1a1925" stroke-width="5" stroke-dasharray="3 4" d="M56 0H140" transform="scale(1 2.5)"/><path d="M213 0Q254-45 276-43L317-35 306 0 317 35 276 43Q254 45 213 0Z" fill="#a397ff" stroke="#12131e" stroke-width="4"/><path d="M213 0 317-35 306 0 317 35Z" fill="#6858d8"/><path d="M274-32 246-16 289-27M284-15 250-6 295-10" fill="#e6e0ff"/><path d="M180 0h126" stroke="#171823" stroke-width="4"/>`
 return `<svg class="art" aria-hidden="true" viewBox="0 0 680 290" preserveAspectRatio="xMidYMid slice"><defs><pattern id="dots" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.45" fill="#101319" opacity=".36"/></pattern></defs><path d="M0 290 510 0H680L250 290Z" fill="url(#dots)"/><path d="M94 290 656 0H680L181 290ZM0 266 523 23 30 264ZM280 290 680 85V100Z" fill="#12141c"/><g transform="translate(382 158) rotate(-16) skewX(-8) scale(1.02 1.05)"><circle r="203" cx="-12" cy="7" fill="#11121c"/><circle r="199" fill="#151721" stroke="#0e1015" stroke-width="5"/><circle r="191" stroke="#737784" fill="none"/>${sectors}<circle r="19" fill="#a095ff" stroke="#16161f" stroke-width="3"/><circle r="9" fill="#cdff49" stroke="#101319" stroke-width="2"/><circle r="162" fill="url(#dots)" opacity=".4"/></g><g transform="translate(382 158) rotate(-24)">${dart}</g><g fill="#f7ffea"><path d="M234 30l5 23 23 5-23 4-5 24-5-24-23-4 23-5ZM556 180l4 15 15 4-15 3-4 16-4-16-15-3 15-4Z"/></g></svg>`
}
const guest=n=>({name:`Player ${n}`})
const variants={tictactoe:[['standard','All dartboard numbers'],['cricket','Cricket numbers'],['minnesota','Minnesota Tic Tac Toe']],baseball:[['standard','Standard'],['extras','Extra innings'],['stretch','7th inning stretch']],bermuda:[['halveit','Halve it'],['classic','Classic'],['simple','Simple']],golf:[['18hole','18 holes'],['9hole','9 holes'],['stableford','Stableford']],shanghai:[['rounds17','1–7'],['rounds120','1–20']],teamcricket:[['traditional','Traditional · both close'],['new','New · one closes']]}
function defaults(type){
 return {type,players:[guest(1),guest(2)],teams:def(type).requiresTeamMode?makeTeams():null,points:true,sharkStrikeLimit:3,finish:'double-out',bull:type==='brisket',start:1,darts:12,length:5,penalty:1,legWinIncrement:'default',dashMode:'random',dashStart:20,game121Mode:'vs',variant:variants[type]?.[0][0],best:1,sets:1}
}
function makeTeams(){return ['A','B'].map((v,i)=>({name:'Team '+v,rotationIndex:0,members:[guest(i*2+1),guest(i*2+2)]}))}
function home(){
 let s=db.sessions[0],q=s?.g.cfg||db.last||defaults('501'),d=def(q.type)
 return `<section class="hero">${art()}<div class="heroText ${d.label.length>7?'long':''}"><small>${icon('bolt',true)}${s?'Match in progress':db.last?'Play again':'Quick start'}</small><h1>${esc(d.label)}</h1><div class="sub">${s?s.g.players.map(p=>esc(p.name)+' '+p.score).join(' · '):`${q.teams?'2 teams':q.players.length+' player'+(q.players.length===1?'':'s')} &nbsp; / &nbsp; ${d.engine==='x01'?q.finish.replaceAll('-',' '):esc(d.sub)}`}</div><div class="row">${btn(s?'resume':'quick',icon('start',true)+(s?'Resume':'Start match'),'dark')}${btn(s?'sessions':'custom',s?'All matches':'Customize','outline')}</div></div></section>
 <div class="split library"><h2>Games</h2><label class="search">${icon('search')}<input type="search" placeholder="Find a game" aria-label="Find a game" id="query" value="${esc(query)}"></label></div>
 <div class="filters">${['All','X01','Cricket','Target','Party','Favorites','Saved'].map(x=>btn('filter:'+x,(x==='Favorites'?icon('heart'):'')+x,on(x===tab))).join('')}</div>
 <div class="catalog" id="catalog">${catalog()}</div><footer class="tip-footer"><a href="https://venmo.com/u/Durby111" target="_blank" rel="noopener noreferrer">Venmo @Durby111</a></footer>`
}
const quickPicks=['chicago','minnesota','cricket','501','301','spanish']
const first=['501','cricket','301','brisket','minnesota','cutthroat','chicago','121','teamcricket','shanghai','tictactoe','baseball']
function catalog(){
 if(tab==='Saved')return db.saved.map((x,i)=>`<div class="box split">${btn('load:'+i,esc(x.name)+' · '+def(x.cfg.type).label,'quiet')}${ib('delcfg:'+i,'trash','Delete setup')}</div>`).join('')||'<p>Save a setup from any game to find it here.</p>'
 const order=tab==='All'&&!query.trim()?[...quickPicks,...first.filter(id=>!quickPicks.includes(id))]:first
 let list=games.slice().sort((a,b)=>(order.includes(a.id)?order.indexOf(a.id):100)-(order.includes(b.id)?order.indexOf(b.id):100)).filter(x=>(tab==='All'||x.category===({Target:'numbers',X01:'x01',Cricket:'cricket',Party:'party'})[tab]||tab==='Favorites'&&db.fav.includes(x.id))&&[x.label,x.sub,x.category,x.id,x.id==='brisket'?'Bert':''].join(' ').toLowerCase().includes(query.toLowerCase()))
 return list.map(({id:k,label,sub,category},i)=>`<article class="card ${category}">${btn('setup:'+k,`<span class="stamp" aria-hidden="true">${stamp(k,category)}</span><span><strong>${label}</strong><span class="muted">${k==='brisket'?'By Bert · 1–6 + Bull':sub}</span></span>`,'pick')}${btn('fav:'+k,icon('heart',db.fav.includes(k)),'fav '+on(db.fav.includes(k)),`aria-label="Favorite ${label}" aria-pressed="${db.fav.includes(k)}"`)}</article>`).join('')||'<p>No matches. Try a different filter or favorite a game.</p>'
}
function stamp(k,cat){
 let a={cricket:'M10 14l32 31M41 11 12 43M48 26a21 21 0 1 1-42 3 21 21 0 0 1 42-3Z',brisket:'M10 18Q15 5 29 12Q42 13 46 30Q46 45 31 44L14 42Q0 40 10 18ZM13 25Q13 13 24 18T36 34Q30 40 22 35T13 25ZM19 12 24 5M31 13 37 6',minnesota:'M9 6 16 9 24 6 29 12 46 15 34 24 32 33 42 42 41 47H12L14 32 11 19Z',chicago:'M6 45V26H16V15H24V7H33V36H40V19H47V45ZM28 7V2',tictactoe:'M18 5V49M36 5V49M4 18H50M4 35H50M6 6l6 6M12 6l-6 6M32 26a5 5 0 1 1-10 0 5 5 0 0 1 10 0',cutthroat:'M7 8 47 46M47 8 7 46M6 17 17 6M37 6 48 17M10 31l13 13M31 44l13-13',teamcricket:'M29 20a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM5 45q3-20 28-10l4 10M34 11q15 4 3 18M40 34q9 2 9 11'}[k]
 return /^\d+$/.test(k)?`<b>${k}</b>`:`<svg viewBox="0 0 54 54" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${a||({numbers:'M48 27a21 21 0 1 1-42 0 21 21 0 0 1 42 0M39 27a12 12 0 1 1-24 0 12 12 0 0 1 24 0M27 27 48 6',party:'M5 17 18 6l31 10-7 32L9 42Z M5 17l28 8 16-9M33 25l-3 20M13 24l1 1m9 10 1 1',cricket:'M8 12l29 30M37 12 8 42M47 9V45'})[cat]}"/></svg>`
}

const finishes=[['double-out','Double out'],['open','Open'],['double-in-out','Double in / out']]
const choices=(l,k,values,v)=>`<div><small>${l}</small><div class="segments">${values.map(([a,b])=>btn(`${k}:${a}`,b,on(a==v))).join('')}</div></div>`
function rulesText(x){return `<p>${esc(x.rules)}</p>`}
function rosterList(){return `<datalist id="names">${db.roster.map(n=>`<option value="${esc(n)}"></option>`).join('')}</datalist>`}
function setup(){
 let c=cfg,x=def(c.type),type=x.id,pair=type==='121'&&c.game121Mode==='coop',f=x.requiresTeamMode,bot=Bot.supportsBot(type),min=c.cut||type==='cutthroat'?2:x.minPlayers||1,max=x.maxPlayers||4
 const winStep=win121Increment({mode:c.game121Mode,legWinIncrement:c.legWinIncrement})
 function person(p,i,a='p'){
 let k=a+'.'+i
 return `<div class="row person"><span class="num">${i+1}</span>${input('name.'+k,p.name,'',`list="names" aria-description="Player ${i+1}" placeholder="Player name"`)}${bot?select('bot.'+k,p.bot?.skill||'off',[['off','Human'],...['auto','easy','medium','hard','expert'].map(x=>[x,'Bot · '+x])],''):''}${ib('swap:'+a+':'+i,'shuffle','Swap with next player','quiet')}${a!=='p'&&!f?ib('remove:'+a+':'+i,'close','Remove member','quiet'):''}</div>`
 }
 return `${heading(x.label,'Match setup',btn('nav:Play','All games'))}<div class="cols"><section class="box stack"><div class="split"><h2>Lineup</h2>${btn('shuffle',icon('shuffle')+'Shuffle','quiet')}</div>
 ${pair?'<b>One cooperative team · two throwers</b>':f?'<b>Two teams of two</b>':choices('Format','teams',[[0,'Individuals'],[1,'Teams']],+!!c.teams)}
 ${c.teams?c.teams.map((t,a)=>`<div class="stack">${input('team.'+a,t.name,'Team '+(a+1))}${t.members.map((p,i)=>person(p,i,a)).join('')}${!f?btn('member:'+a,'Add member'):''}</div>`).join(''):(pair?'':choices('Players','count',range(max-min+1,min).map(n=>[n,n]),c.players.length))+c.players.map((p,i)=>person(p,i)).join('')}
 ${rosterList()}<div class="muted">Throw in the order listed. Choose a saved name or type a guest.${bot?' BotBlake plays locally.':''}</div></section>
 <section class="box stack"><h2>Match rules</h2>
 ${x.engine==='x01'?select('finish',c.finish,finishes,'Finish')+'<div class="muted">Verify doubles at the board. Turn totals use your call.</div>':''}
 ${type==='chicago'?'<div class="muted">Choose 301 and 501 rules separately when you pick each game.</div>':''}
 ${x.engine==='x01'?`<div class="row">${select('best',c.best,[1,3,5,7,9],'Legs · best of')}${select('sets',c.sets,[1,3,5],'Sets · best of')}</div><div class="muted">Multi-leg and set play are experimental.</div>`:''}
 ${type==='minnesota'?check('cut',c.cut,'Cutthroat · lowest wins'):''}
 ${x.engine==='cricket'&&!c.cut&&type!=='cutthroat'?check('points',c.points,'Score excess marks'):''}
 ${type==='brisket'?select('start',c.start,range(15).map(i=>[i,i+' – '+(i+5)]),'Bert’s Brisket · six targets'):''}
 ${['spanish','bullshit','brisket'].includes(type)?check('bull',c.bull,'Include Bull'):''}
 ${type==='121'?select('game121Mode',pair?'coop':mode121(c.game121Mode),[...MODES121,['coop','121 Co-op · 2 people, 1 team']],'121 format')+select('legWinIncrement',win121ConfigValue(c.legWinIncrement),[['default','Default (+'+default121WinIncrement(c.game121Mode)+')'],...WIN121_INCREMENTS.map(n=>[n,'+'+n])],'Points added after checkout')+select('darts',c.darts,[9,12,15],pair?'Total darts shared by both players each leg':'Darts per player, each leg')+select('length',c.length,[5,10,25,['infinite','Unlimited']],'Legs')+(!pair&&mode121(c.game121Mode)==='vs'?check('coop',c.coop,'Solo / co-op · no penalty'):'')+(pair?`<div class="muted">Alternate visits on one shared score and dart budget. Checkout raises the next start by ${winStep}; misses do not lower it.</div>`:mode121(c.game121Mode)==='highscore'?`<div class="muted">Separate targets: winner +${winStep}, losers −4 (minimum 2).</div>`:mode121(c.game121Mode)==='split'?select('penalty',c.penalty,[1,2,3,5],'Loss penalty')+`<div class="muted">Separate targets: winner +${winStep}, others lose the penalty (floor 121).</div>`:(c.coop?'':select('penalty',c.penalty,[1,2,3,5],'Loss penalty'))+`<div class="muted">Duel: shared next-leg starting score; checkout raises it by ${winStep}.</div>`):''}
 ${type==='sharktank'?select('sharkStrikeLimit',c.sharkStrikeLimit||3,[1,2,3,4,5,6],'Strikes to elimination'):''}
 ${type==='100dash'?select('dashMode',c.dashMode||'random',[['random','Random Route'],['pick','Pick Starting Number']],'100 Meter Dash route')+select('dashStart',c.dashStart||20,range(20),'Starting number (when picking)'):''}
 ${variants[type]?select('variant',c.variant,variants[type],type==='tictactoe'?'Tic Tac Toe targets':'Variant'):''}
 ${type==='tictactoe'?'<div class="muted">Cricket numbers: 15–20 and Bull, with two repeated targets. Omni credits one eligible square, closest to four marks first; ties go left-to-right, top-to-bottom. Undo and tap a square to correct. Minnesota adds Doubles, Triples and center Bed; special marks count one and Bed consumes a full three-dart visit.</div>':''}
 <details><summary>How to play</summary>${rulesText(x)}</details>
 <div class="row">${btn('savecfg','Save setup')}${btn('start',icon('start',true)+'Start match','primary grow')}</div></section></div>`
}
function launch(c,event){
 c=clone(c)
 if(c.type==='121'&&c.game121Mode==='coop'){
  if(c.players.length!==2||c.players.some(p=>p.bot))throw Error('Co-op 121 needs two human players.')
  c.teams=null
 }
 let names=(c.teams||c.players).map(p=>p.name.trim().toLowerCase())
 if(new Set(names).size!==names.length||!names.every(Boolean)||c.teams?.some(t=>t.members.some(p=>!p.name.trim())))throw Error('Use distinct side names and fill every player name.')
 let people=c.teams?.flatMap(t=>t.members)||c.players
 people.forEach(p=>p.name=p.name.trim())
 if(new Set(people.map(p=>p.name.toLowerCase())).size!==people.length)throw Error('Give each player a unique name.')
 if(event)c.event=event;else db.last=c
 session={id:id(),g:R.start(c),past:[],future:[]};db.sessions.unshift(session)
 resume(session.id)
}
function resume(key){
 session=db.sessions.find(s=>s.id===key)||db.sessions[0];g=R.use(session.g);db.sessions=[session,...db.sessions.filter(s=>s!==session)];save();nav('Match')
 document.dispatchEvent(new CustomEvent('blakeoutGameStarted'))
}
const scoreNames=x=>x.players.map(p=>`${esc(p.name)} ${p.score}`).join(' · ')
function sessions(){
 modal('In progress',db.sessions.map(s=>`<div class="line">${btn('open:'+s.id,def(s.g.cfg.type).label+' · '+scoreNames(s.g),'grow')}${ib('drop:'+s.id,'trash','Discard match')}</div>`).join(''))
}
function snapshot(){let {log,...state}=g;return {state:clone(state),length:log.length}}
function action(fn,lock=false){
 const before=snapshot()
 try{fn()}catch(e){g=R.use(session.g={...before.state,log:g.log.slice(0,before.length)});throw e}
 session.g=g
 if(lock)session.past=[]
 else {session.past.push(before);if(session.past.length>60)session.past.shift()}
 session.future=[];save()
}
function undo(redo){
 let a=redo?session.future:session.past,b=redo?session.past:session.future
 if(!a.length)return
 let x=a.pop(),cur=snapshot()
 if(!redo)cur.tail=g.log.slice(x.length)
 b.push(cur);g=R.use(session.g={...x.state,log:redo?g.log.concat(x.tail||[]):g.log.slice(0,x.length)})
 save()
}
function archive(){
 if(!g.result||g.result.more||!db.sessions.includes(session)||session.g!==g)return false
 if(g.event){
 const index=db.events.findIndex(x=>x.id===g.event.id)
 t=db.events[index]
 const m=t?.matches.find(m=>m.code===g.event.code)
 if(m?.status!=='ready'||m.teamA!==g.event.teams[0]||m.teamB!==g.event.teams[1])throw Error('Match changed. Check the bracket before saving.')
 const w=g.players.findIndex(p=>p.name===g.result.name)
 const next=B.recordResult(t,g.event.code,{winnerId:g.event.teams[w],scoreA:g.cfg.best===1?+(w===0):g.legs[0],scoreB:g.cfg.best===1?+(w===1):g.legs[1]})
 // Persist the bracket, history and session removal in one local write.
 db.events[index]=t=next
 }
 db.records.unshift({date:Date.now(),cfg:g.cfg,result:g.result,players:g.players.map(p=>({name:p.name,score:p.score})),log:g.log,legs:g.legs,sets:g.sets,places:g.minnesotaPlaces?.order,challenge:g.game121,...(g.game121&&g.teamMode?{teams:clone(g.teams)}:{})})
 db.sessions=db.sessions.filter(s=>s!==session);save();return true
}
const evalInput=()=>g.input.replace(/[+*]+$/,'').split('+').reduce((n,t)=>n+t.split('*').reduce((a,x)=>a*Number(x),1),0)
const numMode=()=>['x01','score'].includes(R.engine())||!!g.game121
const player=()=>g.players[g.currentPlayer]
const darts=()=>g.pendingDarts.reduce((a,x)=>a+(x.target==='Bed'?3:1),0)
const historyLines=(log,n=log.length,coop=false)=>log.slice(-n).reverse().map(x=>`<div class="line"><div><b>${esc(x.name)}</b><div class="muted">${def(x.mode).label} · Leg ${x.leg}</div></div><span>${esc(x.text)} ${esc(x.note)}</span>${coop?'':`<b>${x.score}</b>`}</div>`).join('')||'<p>Throws will appear here.</p>'
const round=()=>R.target()?(g.golf?'Hole '+g.golf.currentHole:g.bermuda?'Stage '+(g.players[0].history.length+(g.currentPlayer?0:1)):R.target().currentTarget()?.label):'Round '+(g.completedRounds+1)
function scoreBoard(middle='',cricketLayout=false){
 let hasLegs=g.chicago||g.event&&g.cfg.best>1||g.cfg.best>1||g.cfg.sets>1
 const members=cooperative121Members(g),displayPlayers=members?members.map(member=>({name:member.name,score:g.players[0].score})):g.players,visualActive=display121ActiveSide(g)
 let extra=R.engine()==='cricket'?R.calculatePendingScoreDeltas():g.teamCricket?g.players.map((_,i)=>i===g.currentPlayer?R.teamcricket.pendingPoints():0):[]
 return `<div class="scoreboard n${displayPlayers.length}${g.game121?' g121-scoreboard':''}" aria-live="polite">${displayPlayers.map((p,i)=>{
 let active=i===visualActive&&!g.result,score=g.dash?p.score+' / 11':g.sharkTank?g.sharkTank.bites[i]+' / 6':g.ticTacToe?g.ticTacToe.cells.filter(c=>c.owner===i).length:g.doubleDown?R.doubledown.completedChallenges(g.doubleDown.progress[i]):p.score
 if(g.game121&&(active||members&&!g.result)&&g.input){
  const typed=evalInput(), projected=g.remaining?typed:p.score-typed
  const omni=g.omniDarts?.length&&!g.remaining?playX01Darts(g.omniDarts,{mode:'x01',score:p.score,doubleOut:true,needsDoubleIn:false}):null
  score=projected<0||typed>180&&!g.remaining||omni?.bust?'BUST':projected
 }
 let meta=g.dash?'Sections':g.sharkTank?(g.sharkTank.eliminated[i]?'Out':'Bites · '+(g.sharkTank.roundScores[i]??'–')):g.game121?g.game121.legsWon[members?0:i]+' wins':hasLegs?`${g.legs[i]} legs${g.cfg.sets>1?' · '+g.sets[i]+' sets':''}`:g.ticTacToe?'Squares':g.doubleDown?'Challenges':g.minnesotaPlaces?.order.includes(i)?'Place '+(1+g.minnesotaPlaces.order.indexOf(i)):active?'Throwing':'Waiting'
 return `<section class="score ${on(active)}"${g.game121?` data-121-player="${i}"`: ''}${cricketLayout?` style="--score-col:${i===0?1:i+2}"`:''}><b>${esc(p.name)}</b><strong>${esc(score)}${extra[i]?'<sup>+'+extra[i]+'</sup>':''}</strong>${g.game121?'':`<span>${g.result&&!hasLegs?'Final':meta}</span>`}${g.teamMode&&!members?`<b>${esc(R.currentThrower(i).name)}</b>`:''}${g.game121?render121SideTargets(g.game121,i,active,members):''}</section>`}).join('')}${middle}</div>`
}
// A checkout count must be possible with real board segments. Misses may
// precede the final dart; a double-out must end on a double (including bull).
const checkoutSegments = [
    ...Array.from({length:20},(_,i)=>({v:3*(20-i),label:'T'+(20-i),double:false})),
    {v:50,label:'Bull',double:true},
    ...Array.from({length:20},(_,i)=>({v:2*(20-i),label:'D'+(20-i),double:true})),
    {v:25,label:'25',double:false},
    ...Array.from({length:20},(_,i)=>({v:20-i,label:'S'+(20-i),double:false})),
    {v:0,label:'Miss',double:false}
];
function checkoutOptions(score, openOut) {
    if (!Number.isInteger(score) || score < 1 || score > (openOut ? 180 : 170)) return [];
    const memo=new Map();
    function route(left, count) {
        if (left < 1 || left > 60*count) return null;
        const key=left+'/'+count;
        if (memo.has(key)) return memo.get(key);
        let result=null;
        if (count===1) {
            const hit=checkoutSegments.find(d=>d.v===left&&(openOut||d.double));
            result=hit ? [hit.label] : null;
        } else {
            for (const hit of checkoutSegments) {
                if (hit.v>=left) continue;
                const rest=route(left-hit.v,count-1);
                if (rest) {result=[hit.label,...rest];break;}
            }
        }
        memo.set(key,result); return result;
    }
    return [1,2,3].map(count=>({count,route:route(score,count)})).filter(out=>out.route);
}
function quickCheckoutOptions(){
 if(!(R.engine()==='x01'||g.game121)||g.result||Bot.activeBot(g))return []
 const p=player(),opened=p.history.some(h=>typeof h==='number'?h>0:!h.bust&&h.score>0)
 if(g.finishType==='double-in-out'&&!opened)return []
 return checkoutOptions(p.score,g.finishType==='open').filter(out=>!g.game121||out.count<=R.darts121Left())
}
function keypad(){
 let x=g.game121,left=player().score,d=R.engine()==='score',options=quickCheckoutOptions(),route=options[0]?.route.join(' '),v=evalInput(),preview=left-v
 let hint=d?def(g.type).sub:x?'Double out':g.finishType==='double-in-out'&&!player().history.some(h=>typeof h==='number'?h>0:!h.bust&&h.score>0)?'Double to open':route?'Out · '+route:finishes.find(a=>a[0]===g.finishType)?.[1]
 const checkout=options.length?`<div class="keys quickkeys checkoutQuick" aria-label="Record actual checkout">${options.map(o=>btn('checkout:'+o.count,'Out · '+o.count+' dart'+(o.count===1?'':'s'),'primary',dis(!!g.input||!!g.omniDarts?.length))).join('')}</div>`:''
 return `<div class="stack pad"><div class="split"><b>${esc(hint)}</b>${d?'':btn('remaining',g.remaining?'Left mode':'Enter remaining','mini '+on(g.remaining))}</div>
 ${checkout}<div class="entry"><div><small>${g.remaining?'Remaining':'Turn total'}</small><strong>${g.input.replaceAll('*','×')||'0'}</strong></div>${g.input?`<b>${d?v:g.remaining?preview+' scored':preview<0?'Bust':preview+' left'}</b>`:''}${ib('erase','back','Backspace','quiet')}</div>
 <div class="keys quickkeys">${[26,41,45,60,100,180].map(n=>btn('q:'+n,n)).join('')}</div>
 <div class="keys">${[1,2,3,'+',4,5,6,'*',7,8,9,'clear'].map(n=>btn(n==='clear'?'clear':'key:'+n,n==='*'?'×':n==='clear'?'C':n,isNaN(n)?'op':'')).join('')}${btn('miss','Miss','miss',dis(g.input))}${btn('key:0','0')}${btn('enter','Enter','primary span2',dis(!g.input))}</div>
 <div class="split">${!d?btn('bust','Bust','mini'):''}${!d?`<div class="row muted">Darts ${[1,2,3].map(n=>btn('used:'+n,n,'mini '+on(g.count===n))).join('')}</div>`:''}</div></div>`
}
function marks(n){return `<b class="mark" aria-label="${n} marks">${['·','╱','×','⊗'][Math.min(n,3)]}</b>`}
function shortName(n){return n.trim().split(/\s+/).map(w=>w[0]).join('').substring(0,3).toUpperCase()}
function boardMark(n,together=false,glint=false){
 const count=Math.min(3,n)
 const symbol=count===3&&together?'<circle cx="23" cy="23" r="19.5" stroke-width="5.6"/>':['<circle cx="23" cy="23" r="3" fill="currentColor" stroke="none" opacity=".55"/>','<path d="M10 36 36 10"/>','<path d="M10 36 36 10M10 10 36 36"/>','<circle cx="23" cy="23" r="19.5" stroke-width="4.6"/><path d="M13 33 33 13M13 13 33 33" stroke-width="4.6"/>'][count]
 return `<svg class="boardMark" role="img" aria-label="${count} mark${count===1?'':'s'}${count===3?(together?' · closed in one turn':' · closed'):''}" viewBox="0 0 46 46" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round">${symbol}${glint?'<path class="mark-glint" d="M37 3 L38.2 7.8 L43 9 L38.2 10.2 L37 15 L35.8 10.2 L31 9 L35.8 7.8 Z" fill="#fffbe6" stroke="none" aria-hidden="true"/>':''}</svg>`
}
const cricketBoardSizes=[['standard','Standard'],['large','Large'],['fill','Fill screen']]
const cricketBoardSize=()=>cricketBoardSizes.some(([key])=>key===db.pref.cricketBoardSize)?db.pref.cricketBoardSize:'standard'
function cricket(){
 const team=g.teamCricket,targets=team?team.targets:g.cricketTargets,credits=team?[]:R.pendingCricketCredits()
 function side(i,n){if(team)return g.teams[i].members.map((m,j)=>{
 if(!n)return `<span title="${esc(m.name)}">${esc(shortName(m.name))}</span>`
 const stored=team.memberMarks[i][j][n],effective=R.teamcricket.effectiveMarks(i,j,n)
 return boardMark(effective,closedTogether(g,i,n,j),i===g.currentPlayer&&j===g.teams[i].rotationIndex%g.teams[i].members.length&&stored>0&&effective===stored)
 }).join('')
 let p=g.players[i],stored=n?p.cricketData[n].marks:0,pending=n&&i===g.currentPlayer?g.pendingDarts.reduce((a,d,j)=>a+(d.target===n?credits[j]:0),0):0;return n?boardMark(stored+pending,closedTogether(g,i,n),i===g.currentPlayer&&stored>0&&!pending):`<span data-number="P${i+1}" title="${esc(p.name)}">${esc((i+1)+' · '+shortName(p.name))}</span>`}
 const wing=(i,n)=>`<div class="wing ${on(i===g.currentPlayer)}" role="group" aria-label="${esc(g.players[i].name)} · ${n||'Players'}">${side(i,n)}</div>`
 function hits(n){
  if(['Bed','Triples','Doubles'].includes(n))return btn('mark:'+n+':1',n,'specialTarget',dis(n==='Bed'&&darts()||darts()>=3))
  const shot=(m,label)=>btn('mark:'+n+':'+m,label,m===1?'singleHit':'',`aria-label="${['','Single','Double','Triple'][m]} ${n}" ${dis(darts()>=3)}`)
  return shot(2,'D')+shot(1,n)+(n==='Bull'?'<span aria-hidden="true"></span>':shot(3,'T'))
 }
 const row=(center,n)=>`<div class="duelRow ${n?'':'memberNames'}">${wing(0,n)}${center}${g.players.slice(1).map((_,j)=>wing(j+1,n)).join('')}</div>`
 const heads=row('<span class="targetHeading">Target</span>')
 return `<div class="cricket duelBoard" style="--target-rows:${targets.length}">${heads}${targets.map(n=>row(`<div class="hitSet">${hits(n)}</div>`,n)).join('')}</div>`
}
function specials(){
 let full=darts()>=3,mult=choices('Multiplier','mult',[[1,'Single'],[2,'Double'],[3,'Triple']],g.mult)
 if(g.ticTacToe)return (R.tictactoe.minnesotaMode()?choices('Omni preference','ticpriority',[['number','Number first'],['special','Doubles / Triples first']],g.ticTacToe.priority)+(R.tictactoe.canCountBed()?btn('ticbed','Count Bed instead (all 3 darts)','primary')+btn('tickeep','Keep the darts'):''):'')+mult+`<div class="grid3">${g.ticTacToe.cells.map((c,i)=>btn('cell:'+i,`${c.target}<span>${c.owner!=null?esc(g.players[c.owner].name):[0,1].map(p=>R.tictactoe.displayMarks(c,i,p)).join(' / ')}</span>`,'big',dis(full||!R.tictactoe.manualCellEligible(c,i,g.mult)))).join('')}</div>`
 if(g.doubleDown){
 let p=R.doubledown.effectiveProgress(g.currentPlayer),phase=R.doubledown.phaseFor(p)
 if(phase==='double-in')return '<h2>Hit both doubles</h2><div class="row">'+g.doubleDown.requiredDoubles.map((n,i)=>btn('dd:'+i,'D'+n,'big grow',dis(full||p.doubles[i]))).join('')+'</div>'
 if(phase==='cricket')return mult+`<div class="grid3">${Object.entries(p.cricket).map(([n,v])=>btn('dd:'+n,n+marks(v),'big',dis(full||v>=3))).join('')}</div>`
 return btn('dd:one','Double 1','big',dis(full||p.doubleOne))
 }
 const e=R.target(),x=e.currentTarget(),b=e.describeHitButtons()
 return `<div class="focus${g.hammer?' hammer-target':''}"><small>${esc(g.hammer?(g.hammer.tiebreaker?'Tiebreak':'Round '+g.hammer.round):x.label)}</small><strong>${esc(x.value)}</strong><b>Turn total ${R.targetTotal()}</b></div>${x.kind==='ring'?`<div class="grid5">${range(20).map(n=>btn('hit:single:'+n,x.value+n,'',dis(full))).join('')}</div>`:`<div class="row">${['single','double','triple'].filter(k=>b[k+'Enabled']!==false).map(k=>btn('hit:'+k,esc(b[k]),'grow hit',dis(full))).join('')}</div>`}`
}
function hammerDartTile(hit, i, count, hammer) {
    const weight = (hammer.round === 8 || hammer.tiebreaker ? [1, 3, 5] : [1, 2, 3])[i];
    const miss = hit?.kind === 'miss';
    const label = miss ? 'MISS' : `×${weight}`;
    const face = Number(hit?.points || 0) / ({single:1,double:2,triple:3}[hit?.kind] || 1);
    const detail = !hit ? '' : miss ? '0 pts' : `${face===25?(hit.kind==='double'?'Bull 50':'Bull 25'):hit.kind[0].toUpperCase()+face} · ${hit.points * weight} pts`;
    const cls = hit ? (miss ? 'used miss' : 'used') : (i === count ? 'empty next' : 'empty');
    return {label, detail, cls, aria:`Dart ${i+1}: ${label}${detail ? ', '+detail : i === count ? ', next to throw' : ', waiting'}`};
}

function inputArea(){
 if(Bot.activeBot(g))return `<div class="focus"><small>Practice · ${esc(Bot.activeBot(g).skill)}</small><h2>${esc(R.currentThrower().name)}</h2>${btn('bot','Throw with BotBlake','primary')}</div>`
 if(numMode())return keypad()
 if(g.dash){const target=nextDashTarget(g),full=darts()>=3||!target;return `<div class="stack">${renderDash(g)}<div class="dash-darts">${3-darts()} darts left · ${g.pendingDarts.map(d=>esc(d.label)).join(' · ')||'Ready'}</div><div class="row">${btn('dashhit',target?'Hit '+esc(target.label):'Finish','primary grow',dis(full))}${btn('dashmiss','Miss / wrong segment','grow',dis(full))}</div>${btn('enter','End turn','primary',dis(!darts()))}</div>`}
 return `<div class="stack">${g.teamCricket||R.engine()==='cricket'?cricket():specials()}<div class="turn">${g.hammer?`<div class="hammer-readout" role="status" aria-label="${darts()} of 3 darts">${Array.from({length:3},(_,i)=>{const d=hammerDartTile(g.pendingDarts[i],i,g.pendingDarts.length,g.hammer);return `<b class="${d.cls}" aria-label="${esc(d.aria)}"><span class="hammer-primary">${esc(d.label)}</span>${d.detail?`<small>${esc(d.detail)}</small>`:''}</b>`}).join('')}</div>`:`<div class="row">${g.pendingDarts.map(d=>`<b>${esc(d.label)}</b>`).join('')||'<span class="muted">No darts yet</span>'}<small>${darts()} / 3</small></div>`}<div class="row">${btn('dartmiss','Miss dart','grow',dis(darts()>=3))}${btn('enter','End turn','primary grow',dis(!darts()))}</div></div></div>`
}
function result(){
 let r=g.result,x=g.game121
 return `<div class="finish stack">${icon('Tournaments')}<small>${r.blake?'BlakeOut · Double Bull':r.more?'Leg complete':x?'Challenge complete':'Match complete'}</small><h1>${esc(x?challenge121Title(x,g.players):r.name+' wins')}</h1>${scoreBoard()}${x&&display121LegsLeft(x)===0?`<div id="game121Readout" class="g121-readout" aria-live="polite">${render121Readout(g)}</div>`:''}${x?render121LegResults(x,g.players,g.teams?.[0]?.members):''}
 ${x?render121Heatmaps(g):''}
 ${g.minnesotaPlaces?.phase==='offered'?btn('places','Play for places'):''}${g.minnesotaPlaces?.phase==='complete'?g.minnesotaPlaces.order.map((i,n)=>`<b>${n+1}. ${esc(g.players[i].name)}</b>`).join(''):''}
 ${r.more?btn('nextleg','Next leg','primary')+btn(g.event?'backToEvent':'nav:Play',g.event?'Return to tournament':'Return to games'):btn('finish',g.event?'Record and return to bracket':'Save result','primary')+(!g.event?btn('again','Save & play again')+btn('another','Save & new match'):'')}
 ${btn('undo','Correct last turn','quiet',dis(!session.past.length))}${btn('log','View turns','quiet')}</div>`
}
function menuButton(){
 return btn('pause','<svg viewBox="0 0 20 20" aria-hidden="true" fill="currentColor"><path d="M4 3h4v14H4zM12 3h4v14h-4z"/></svg>Menu','mini','title="Pause and open match menu"')
}
// Browser chrome belongs to the browser. Only request fullscreen on a deliberate tap.
const isFull=()=>!!(document.fullscreenElement||document.webkitFullscreenElement)
const fullLabel=()=>isFull()?'Exit full screen':'Full screen'
const syncFull=()=>document.querySelectorAll('[data-do="toggleFull"]').forEach(b=>b.textContent=fullLabel())
document.addEventListener('fullscreenchange',syncFull)
document.addEventListener('webkitfullscreenchange',syncFull)
async function toggleFull(){
 const el=document.documentElement, active=isFull()
 const fn=active?(document.exitFullscreen||document.webkitExitFullscreen):(el.requestFullscreen||el.webkitRequestFullscreen)
 if(!fn)return toast('This browser controls its own title bar. Full screen is unavailable here.',5000)
 try{await fn.call(active?document:el);syncFull()}catch{toast('This browser did not allow full screen. Your game is unchanged.',5000)}
}
function matchMenu(){
 return modal('Match paused',`${btn('close','Resume','primary')}
 ${btn('toggleFull',fullLabel())}
 ${btn('nav:Play','Back to Home <span class="muted">Game kept</span>')}
 ${g.event?btn('event:'+g.event.id,'Tournament matches')+btn('showMap:'+g.event.id,'Bracket view'):''}
 <p>Resume from Home on this browser to continue at the same turn.</p>
 <button type="button" id="gameMenuUpdateBtn">Check for updates</button><p id="gameMenuUpdateStatus" role="status" aria-live="polite"></p>
 <details><summary>${g.game121?'Finish or discard challenge':'Discard options'}</summary>
 <div class="stack">${g.game121?btn('end121','Finish challenge'):''}${btn('drop:'+session.id,'Discard match','danger')}</div></details>`)
}
function recentX01(){
 const rows=g.log.slice(-8).reverse()
 if(g.players.length===2&&g.log.every(turn=>turn.side===0||turn.side===1)){
  const latest=g.log.at(-1)
  const columns=g.players.map((p,side)=>{
   const turns=[]
   for(let i=g.log.length-1;i>=0&&turns.length<4;i--){
    if(g.log[i].side===side)turns.push(g.log[i])
   }
   return `<div class="x01-recent-side" data-score-side="${side}"><h4 id="x01-recent-side-${side}" title="${esc(p.name)}">${esc(p.name)}</h4>${turns.length?`<ol class="x01-recent-list" aria-labelledby="x01-recent-side-${side}">${turns.map(entry=>`<li><strong>${entry.bust?'Bust':entry.text==='Miss'?'Miss':esc(entry.points??entry.text)}</strong><span class="x01-turn-left">${Number.isFinite(entry.score)?esc(entry.score)+' left':''}</span>${entry===latest?'<span class="x01-last-flag" aria-label="Latest turn">Last</span>':''}</li>`).join('')}</ol>`:'<p>No turns yet</p>'}</div>`
  }).join('')
  return `<section class="x01-recent" aria-labelledby="x01-recent-title"><div class="split"><h3 id="x01-recent-title">Recent turns</h3>${rows.length?btn('log','Full history','mini quiet'):''}</div><div class="x01-recent-sides">${columns}</div></section>`
 }
 return `<section class="x01-recent" aria-labelledby="x01-recent-title"><div class="split"><h3 id="x01-recent-title">Recent turns</h3>${rows.length?btn('log','Full history','mini quiet'):''}</div>
 ${rows.length?`<ol class="x01-recent-list">${rows.map((entry,index)=>`<li><span class="x01-turn-player">${esc(entry.name)}</span><strong>${entry.bust?'Bust':entry.text==='Miss'?'Miss':esc(entry.points??entry.text)}</strong><span class="x01-turn-left">${Number.isFinite(entry.score)?esc(entry.score)+' left':''}</span>${index===0?'<span class="x01-last-flag" aria-label="Latest turn">Last</span>':''}</li>`).join('')}</ol>`:'<p>No turns yet. Your first score will show here.</p>'}
 </section>`
}
function canEditChicagoSides(){
 return g?.type==='chicago'&&g.leg===1&&!g.event&&!g.teamMode&&g.chicago.left.length===3&&g.players.length===2&&g.players.every(p=>!p.bot&&!p.id&&!p.playerId&&!p.rosterEmail)
}
function editChicagoSides(){
 if(!canEditChicagoSides())return
 return `<div class="chicago-sides"><div class="chicago-side-fields">${input('chicagoHome',g.players[0].name,'Home')}${input('chicagoAway',g.players[1].name,'Away')}</div><div class="chicago-side-actions">${btn('chicagoNames','Apply names','', 'disabled')}${btn('chicagoSwap','⇄ Swap Home/Away')}</div></div>`
}
function applyChicagoNames(){
 if(!canEditChicagoSides())return
 const names=[val('chicagoHome'),val('chicagoAway')]
 if(!names.every(Boolean)||names[0].toLowerCase()===names[1].toLowerCase())throw Error('Enter two different player names.')
 if(names.every((n,i)=>n===g.players[i].name))return
 const hadCork=g.chicago.cork?.leg===g.leg
 action(()=>{g.players.forEach((p,i)=>p.name=g.cfg.players[i].name=names[i]);delete g.chicago.cork;delete g.chicago.pendingStarter},true)
 if(hadCork)toast('Names changed. Cork cleared; throw again to decide the starter.')
}
function match(){
 R.use(g)
 if(g.result)return result()
 if(g.type==='chicago'){
  const cork=g.chicago.cork?.leg===g.leg?g.chicago.cork.winner:null
  const pending=g.chicago.pendingStarter?.leg===g.leg?g.chicago.pendingStarter.index:null
  const chosen=Number.isInteger(pending)&&pending>=0&&pending<g.players.length?pending:cork??0
  return `<div class="chicago-picker" data-cork-complete="${cork!=null}">
    <div class="chicago-picker-head"><div><small>CHICAGO · LEG ${g.leg}</small><h1>Choose a game</h1></div>${btn('chicagoBack','✕ Cancel','chicago-back','aria-label="Cancel game selection and return to home"')}</div>
    <p class="chicago-picker-owner">${esc(g.players[g.chicago.picker].name)} chooses.</p>
    <p class="chicago-match-record" aria-label="Leg wins">${g.players.map((p,i)=>esc(p.name)+' '+g.legs[i]).join(' · ')}</p>
    <p class="chicago-next-prompt" role="status">${cork!=null?'Next: choose a game to begin.':'Cork is optional. Throw for the starter, or skip cork and choose a game to begin.'}</p>
    ${cork!=null?`<p class="chicago-cork-result">${esc(g.players[cork].name)} won the cork.</p>`:''}
    ${btn('cork',cork!=null?'🎯 Cork for starter again':'🎯 Cork for starter (optional)','blake-cork-button chicago-cork-action')}
    ${g.leg>1||cork!=null?select('chicagoStarter',chosen,g.players.map((p,i)=>[i,p.name]),'Who throws first?'):''}
    <section class="chicago-game-choices" aria-label="Choose a game to begin">${g.chicago.left.map(k=>['301','501'].includes(k)?`<div class="chicago-game-option">${btn('choose:'+k,def(k).label,'chicago-game-choice')}${select('chicagoFinish.'+k,R.chicagoFinish(k,g.chicago.finishByGame?.[k]),finishes,k+' rules')}</div>`:btn('choose:'+k,def(k).label,'chicago-game-choice')).join('')}</section>
    ${editChicagoSides()||''}<p class="chicago-kept-note">Cancel keeps the match for Resume. Unapplied name edits are not kept on cancel.</p></div>`

 }
 let last=g.log.at(-1)
 const x01=R.engine()==='x01'&&!g.game121
 const detected=g.game121&&g.omniDarts?.length&&!g.remaining&&playX01Darts(g.omniDarts,{mode:'x01',score:player().score,doubleOut:true,needsDoubleIn:false}).values.join('+')===g.input?g.omniDarts.length:0
 const top=`<div class="split matchtop"><h2>${g.chicago?'Chicago / ':''}${esc(g.game121?label121(g.game121):def(g.type).label)}</h2><div class="row">${btn('rules','Rules','mini')}${btn('log','Turns','mini')}${menuButton()}</div></div>`
 if(g.teamCricket||R.engine()==='cricket'){
  const middle=`<div class="duelInfo"><b>${esc(round())}</b><span class="muted">${g.cfg.cut?'Cutthroat':g.cfg.best>1?'Best of '+g.cfg.best:'Cricket'}</span><div class="row">${btn('undo','Undo','mini',dis(!session.past.length))}${btn('redo','Redo','mini',dis(!session.future.length))}</div><span class="muted">${last?esc(last.text):'First turn'}</span></div>`
  return `<div class="duel${g.players.length>2?' cricketMulti':''}" data-board-size="${cricketBoardSize()}" style="--right-count:${Math.max(1,g.players.length-1)}">${top}${scoreBoard(middle,true)}<div class="box controls">${inputArea()}</div><div class="desktoplog"><small>Recent turns</small>${historyLines(g.log,4,!!g.game121?.cooperativeTeam)}</div></div>`
 }
 return `${top}<div class="playgrid"><div class="stack side">${isEscalatingShark(g.sharkTank)?'<div class="shark-board">'+renderSharkTank(g)+'</div>':scoreBoard()}${g.game121?`<div id="game121Readout" class="g121-readout" aria-live="polite">${render121Readout(g,detected)}</div>`:''}${g.game121||g.hammer||isEscalatingShark(g.sharkTank)?'':`<div class="split"><b>${esc(round())}</b><span class="muted">${g.cfg.cut?'Cutthroat':g.event||g.cfg.best>1?'Best of '+g.cfg.best:esc(R.currentThrower().name)}</span></div>`}
 <div class="split">${btn('undo',icon('undo')+'Undo','mini',dis(!session.past.length))}${btn('redo','Redo','mini',dis(!session.future.length))}${x01?'':`<span class="muted last">${last?`${esc(last.name)} · ${esc(last.text)} ${esc(last.note)}`:'First turn'}</span>`}</div>
 ${isEscalatingShark(g.sharkTank)?'':x01?recentX01():`<div class="desktoplog"><small>Recent turns</small>${historyLines(g.log,4,!!g.game121?.cooperativeTeam)}</div>`}</div><div class="box controls">${inputArea()}</div></div>`
}

const archive121High=r=>Math.max(...r.players.map((_,i)=>reached121StartFor(r.challenge,i)??0))
function historyView(){
 return heading('History','Local match records')+`<div class="cols"><section class="box stack"><h2>Results</h2>${db.records.map((r,i)=>`<div class="line"><div><small>${def(r.cfg.type).label} · ${new Date(r.date).toLocaleDateString()}</small><h3>${esc(r.result.name)}</h3>${scoreNames(r)}</div>${btn('record:'+i,'Details')}</div>`).join('')||'<p>Save a result after your first match to see it here.</p>'}</section><section class="box stack"><h2>Player stats</h2>${stats()}<h2>121 leaders</h2>${db.records.filter(r=>r.challenge).sort((a,b)=>archive121High(b)-archive121High(a)).slice(0,10).map(r=>`<div class="line">${esc(r.result.name)}<b>${archive121High(r)}</b></div>`).join('')||'<p>Complete a challenge to post a score.</p>'}</section></div>`
}
function stats(){
 const map=new Map()
 for(let r of db.records){
 if(r.challenge?.cooperativeTeam)continue
 for(let side of r.cfg.teams||r.cfg.players)for(let p of side.members||[side]){
 let x=map.get(p.name)||{wins:0,matches:0,total:0,darts:0,marks:0,visits:0}
 x.wins+=+(r.result.name===side.name);x.matches++
 for(let h of r.log.filter(l=>l.name===p.name)){
 if(def(h.mode).engine==='x01'){x.total+=h.points;x.darts+=h.darts}
 if(h.marks!=null){x.marks+=h.marks;x.visits++}
 }
 map.set(p.name,x)
 }}
 return [...map].sort((a,b)=>b[1].wins-a[1].wins).map(([name,x])=>`<div class="line"><div><b>${esc(name)}</b><div class="muted">${x.darts?'X01 avg '+(3*x.total/x.darts).toFixed(1):''} ${x.visits?'Cricket MPR '+(x.marks/x.visits).toFixed(1):''}</div></div>${x.wins} wins / ${x.matches}</div>`).join('')||'<p>Your local stats will appear here.</p>'
}
function players(){
 return heading('Players','On this device')+`<div class="cols"><section class="box stack"><h2>Roster</h2><div class="row">${input('roster','','Player name','placeholder="Add a name"')}${btn('add','Add','primary')}</div>${db.roster.map((n,i)=>`<div class="line"><b class="grow">${esc(n)}</b>${ib('edit:'+i,'edit','Rename '+n)}${ib('delete:'+i,'trash','Remove '+n)}</div>`).join('')}<p>Type any guest name in match setup. Saved names appear as suggestions. Renaming a player leaves previous match records intact.</p></section><section class="box"><h2>Standings</h2>${stats()}</section></div>`
}
function settings(){
 let p=db.pref
 return heading('Settings','On this device')+`<div class="cols"><section class="box stack"><h2>Appearance</h2>${btn('toggleFull',fullLabel())}<div class="themes">${Object.entries(palette).map(([k,v])=>btn('theme:'+k,`<i style="background:${v[0]}"></i>${k}`,on(k===p.theme))).join('')}</div>
 <div class="row"><label>Custom accent<input type="color" data-field="accent" value="${p.accent||palette[p.theme][0]}"></label>${select('mark',p.mark||'',[['','Theme'],['#ff8872','Red'],['#6ecbff','Blue'],['#ffd658','Yellow'],['#73ef98','Green'],['#bf93ff','Purple'],['#ffffff','White']],'Cricket marks')}</div>
 <label class="depthOption"><span>Depth<span class="muted">Raised buttons and layered shadows</span></span><input type="checkbox" data-field="depth" aria-label="Depth" ${p.depth===true?'checked':''}></label>
 <label class="depthOption"><span>Scoring celebrations<span class="muted">Dart effects for triples, big scores and checkouts. Reduced motion keeps the image still.</span></span><input type="checkbox" data-field="celebrations" aria-label="Scoring celebrations" ${db.celebrations!==false?'checked':''}></label>
 <label class="depthOption"><span>Scoring sounds<span class="muted">Short arcade cues with a dartboard strike and a cheer on big scores. Works independently of the visuals.</span></span><input type="checkbox" data-field="sounds" aria-label="Scoring sounds" ${db.sounds===true?'checked':''}></label>
 <div class="row">${select('sample','max',[['triple','Triple / 85–99'],['ton','100–139'],['high','140–179'],['max','180'],['out','Checkout']],'Sound preview')}${btn('previewCue','Try sound','compact',dis(db.sounds!==true))}</div>
 ${select('scale',p.scale,[[95,'Compact'],[100,'Standard'],[110,'Large'],[120,'Extra large']],'Text size')}
 <div class="stack cricketSizeSetting">${select('cricketBoardSize',cricketBoardSize(),cricketBoardSizes,'Cricket board size')}<small class="muted">Large and Fill screen make scores, marks and buttons bigger on roomy screens. Smaller screens keep the compact layout.</small></div>
 ${select('texture',p.texture||'',[['','Solid'],['grid','Grid'],['dots','Dots']],'Backdrop')}
 <label>Wallpaper photo<input type="file" accept="image/png,image/jpeg,image/webp" id="photo"></label>${p.photo?btn('nophoto','Remove photo'):''}
 </section><section class="box stack"><h2>My presets</h2><div class="row">${input('look','','Preset name')}${btn('savelook','Save','primary')}</div>${db.looks.map((x,i)=>`<div class="line">${btn('look:'+i,esc(x.name),'grow')}${ib('delLook:'+i,'trash','Remove preset')}</div>`).join('')}
 <h2>App updates</h2><button type="button" id="updateAppBtn">Check for updates</button><p id="updateStatus" role="status" aria-live="polite"></p><h2>This device</h2><p>Matches, rosters and preferences stay in this browser. No cloud sync or payments. Only the optional Omni board uses an account. Clearing site data removes these local records.</p>${btn('sessions','Paused matches · '+db.sessions.length,'',dis(!db.sessions.length))}</section></div>`
}
const eventGames=['301','501','cricket','spanish','minnesota','chicago'].map(k=>[k,def(k).label]).concat([['cut','Minnesota Cutthroat']])
function format(x={}){
 return `<div class="row">${select('format',x.minnesotaCutthroat?'cut':x.gameType||'501',eventGames,'Game')}${select('bo',x.bestOf||3,[1,3,5,7,9],'Best of')}</div>`
}
function val(k){return (dlg.open?dlg:main).querySelector(`[data-field="${k}"]`).value.trim()}
function readFormat(){let k=val('format');return {gameType:k==='cut'?'minnesota':k,bestOf:k==='chicago'?3:+val('bo'),minnesotaCutthroat:k==='cut'}}
function events(){
 return heading('Tournaments','Doubles · double elimination')+`<div class="cols"><div class="box stack"><h2>New tournament</h2>${input('title','','Event name','placeholder="Friday doubles"')}${input('date',new Date().toISOString().slice(0,10),'Date','type="date"')}${format()}${btn('create','Create tournament','primary')}</div><div class="box stack"><h2>My events</h2>${db.events.map(x=>btn('event:'+x.id,`${esc(x.title)} · ${x.status} · ${x.date}`)).join('')||'<p>Register 4–64 players, pair teams or run a blind draw, then score each match here.</p>'}</div></div>`
}
function replaceEvent(x){db.events[db.events.findIndex(y=>y.id===x.id)]=t=x;save()}
const teamName=k=>t.teams.find(x=>x.id===k)?.name||'TBD'
const teamLine=k=>t.teams.find(x=>x.id===k)?.memberIds.map(id=>esc(t.registrations.find(p=>p.id===id).name)).join(' + ')||''
const running=m=>db.sessions.find(s=>s.g.event?.id===t.id&&s.g.event?.code===m.code)
const formatName=f=>def(f.gameType).label+(f.minnesotaCutthroat?' CT':'')+' · Best of '+f.bestOf
const members=k=>t.teams.find(x=>x.id===k)?.memberIds.map(id=>esc(t.registrations.find(p=>p.id===id).name))||[]
const who=(k)=>'<b>'+teamLine(k)+'</b> <span>'+esc(teamName(k))+'</span>'
function outcome(m,k){
 if(m.status!=='complete')return ''
 return k===m.winnerId?'<em class="winTag">✓ WIN</em>':'<em class="lossTag">╱ LOSS</em>'
}
function matchButtons(m){
 if(viewOnly)return ''
 const k=m.id
 if(m.status==='complete')return btn('matchInfo:'+k,'View result','mini')
 if(m.status!=='ready')return m.status==='pending'?btn('override:'+k,'Format','mini'):''
 if(running(m))return '<div class="liveNotice">Live scoring in progress. Result entry and format are locked.</div>'+btn('playevent:'+k,'Resume Live','primary')
 return '<div class="eventActions">'+btn('manual:'+k,'Enter Result','primary')+btn('playevent:'+k,'Score Live')+'</div>'+btn('override:'+k,'Format','mini')
}
function matchInfo(m){
 const f=B.matchFormat(t,m),done=m.status==='complete'
 const teams=['A','B'].map(side=>{
  const id=m['team'+side]
  return `<div class="resultSide ${done&&id===m.winnerId?'won':''}">${outcome(m,id)}<div>${who(id)}</div><strong>${m['score'+side]??''}</strong></div>`
 }).join('')
 const games=m.offApp?.map(p=>'<div class="line"><span>'+esc(def(p.game).label)+'</span><b>'+teamLine(p.winnerId)+'</b></div>').join('')||''
 const controls=done?(B.canCorrect(t,m)?btn('correct:'+m.id,'Correct result','mini'):'<p>Result locked. A later match has been recorded.</p>'):matchButtons(m)
 modal(m.code+(done?' · Result':''),'<small>'+esc(formatName(f))+(m.forfeit?' · Forfeit':'')+'</small>'+teams+games+controls)
}
let draftResult
function destinations(p){
 const describe=(to,otherwise)=>to?(to.startsWith('L')?'Losers · ':to.startsWith('W')?'Winners · ':'Final · ')+to:otherwise
 return `<div class="routeNote"><div><b>${teamLine(p.winnerId)}</b> → ${describe(p.winTo,'Champions')}</div><div><b>${teamLine(p.loserId)}</b> → ${describe(p.lossTo,'Eliminated')}</div></div>`
}
function startEntry(m,correct){
 if(running(m))throw Error('Resume the live match to finish it.')
 if(correct?!B.canCorrect(t,m):m.status!=='ready')throw Error('This match is locked.')
 draftResult={event:t.id,revision:t.revision,code:m.code,correct,picks:[],walkover:false,forfeit:null}
 showEntry()
}
function showEntry(focus){
 const d=draftResult,m=t.matches.find(x=>x.code===d.code),f=B.matchFormat(t,m)
 const {score,games,winner,need}=E.tally(f,d.picks)
 const complete=winner||d.forfeit
 const old=d.correct?`<div class="prior">Current result · ${teamLine(m.winnerId)} won ${m.forfeit?'by forfeit':Math.max(m.scoreA,m.scoreB)+'–'+Math.min(m.scoreA,m.scoreB)}. Confirming will replace it.</div>`:''
 const options=(i,selected,disabled)=>['A','B'].map(side=>{
  const id=m['team'+side],active=side===selected
  const text=`<span>${active?'✓ ':''}${esc(teamName(id))}</span><b>${teamLine(id)}</b>`
  return btn('pickGame:'+i+':'+side,text,'legChoice '+on(active),`aria-pressed="${active}" ${dis(disabled)}`)
 }).join('')
 const lines=d.walkover?'<div class="legRow"><b>Who won by forfeit?</b><div>'+options(-1,d.forfeit,false)+'</div></div>':games.map((game,i)=>{
  const choice=d.picks.find(p=>p.index===i)?.side
  const skip=!choice&&!!winner,locked=skip||(f.gameType!=='chicago'&&i>d.picks.length)
  const label=(f.gameType==='chicago'?'':'Leg '+(i+1)+' · ')+def(game).label+(f.minnesotaCutthroat?' CT':'')
  return `<div class="legRow" role="group" aria-label="${label}"><b>${label}${skip?' · Not needed':''}</b><div>${options(i,choice,locked)}</div></div>`
 }).join('')
 const title=d.correct?'Correct '+m.code:'Enter Result · '+m.code
 const summary=d.walkover?'Forfeit':score.A+' – '+score.B
 let review='',valid=false
 if(complete){
  try{const p=E.preview(t,db.sessions,d)
   review='<b class="resultWin">✓ '+teamLine(p.winnerId)+' win'+(d.walkover?' by forfeit':'')+'</b>'+destinations(p)
   valid=true
  }catch(err){review='<div class="error">'+esc(err.message)+'</div>'}
 }
 const scroll=dlg.open?dlg.scrollTop:0
 const tip=d.walkover?'Select the winner.':f.gameType==='chicago'?'Tap each game’s winner in played order. First to 2.':'Tap each leg’s winner. First to '+need+'.'
 const nav=btn('close','Cancel')+btn('confirmResult',d.correct?'Replace result':'Confirm result','primary grow',dis(!valid))
 const mode=d.picks.length?'':btn('toggleForfeit',d.walkover?'Back to games':'Record a forfeit','quiet mini')
 modal(title,old+`<div class="seriesHeader"><div><b>${formatName(f)}</b><div class="muted">${tip}</div></div><strong aria-live="polite">${summary}</strong></div><div class="seriesRows">${lines}</div>`+review+'<div class="row confirmEntry">'+nav+'</div>'+mode)
 dlg.scrollTop=scroll
 if(focus)dlg.querySelector('[data-do="'+focus+'"]')?.focus({preventScroll:true})
}
function entryAction(a,k,j){
 const d=draftResult
 if(!d||viewOnly||d.event!==t.id||d.revision!==t.revision)throw Error('The draw changed. Reopen the match.')
 const m=t.matches.find(x=>x.code===d.code),f=B.matchFormat(t,m)
 if(a==='confirmResult'||a==='replaceResult'){
  const proposal=E.preview(t,db.sessions,d)
  if(d.correct&&a!=='replaceResult'){
   d.reviewed=true
   return modal('Replace '+m.code+'?',`<p>This replaces the recorded result and updates the draw.</p>`+destinations(proposal)+btn('close','Cancel')+btn('replaceResult','Replace recorded result','danger'))
  }
  if(d.correct&&!d.reviewed)throw Error('Review the change first.')
  if(localStorage.getItem(key)!==JSON.stringify(db))throw Error('Saved games changed. Reopen the tournament.')
  const events=db.events.map(x=>x.id===t.id?proposal.next:x)
  localStorage.setItem(key,JSON.stringify({...db,events}))
  db.events=events;t=proposal.next;draftResult=null;dlg.close();render(true)
  const {winTo,lossTo}=proposal
  toast(m.code+' saved · '+(winTo?'Winner → '+winTo:'Champions decided')+(lossTo?' · Loser → '+lossTo:''),3200)
  return
 }
 if(a==='toggleForfeit'){d.walkover=!d.walkover;d.forfeit=null;d.picks=[];return showEntry()}
 if(d.walkover)d.forfeit=j
 else {
  const index=+k,at=d.picks.findIndex(p=>p.index===index)
  if(at<0)d.picks.push({side:j,index})
  else if(d.picks[at].side===j)d.picks.splice(at,1)
  else d.picks[at].side=j
  if(f.gameType!=='chicago'&&at>=0&&!d.picks.some(p=>p.index===index))d.picks.length=at
  for(let n=1;n<=d.picks.length;n++)if(E.tally(f,d.picks.slice(0,n)).winner){d.picks.length=n;break}
 }
 showEntry('pickGame:'+k+':'+j)
}

function bracket(ms,preview=false){
 let champion=ms.find(m=>m.code==='GF2'&&m.status==='complete')||ms.find(m=>m.code==='GF1')
 let display=m=>{let f=B.matchFormat(t,m),active=running(m)
 return `<div class="box stack fixture"><div class="split"><small>${m.code} · ${active?'In progress':m.status}</small><span class="muted">${def(f.gameType).label}${f.minnesotaCutthroat?' CT':''} · BO${f.bestOf}</span></div>${['A','B'].map(a=>{let k=m['team'+a],s=m['source'+a];return `<div class="split"><div><b class="fixtureNames ${k&&k===m.winnerId?'won':''}">${k?teamLine(k):s?esc(s.outcome+' '+s.matchCode):'Bye'}</b><div class="fixtureMeta">${outcome(m,k)}${k?esc(teamName(k)):''}</div></div><strong>${m['score'+a]??(m.forfeit&&m.winnerId===k?'W':'')}</strong></div>`}).join('')}
 ${preview?'':matchButtons(m)}</div>`}
 let list=ms.filter(m=>!['void','bye'].includes(m.status)).sort((a,b)=>(b.status==='ready')-(a.status==='ready'))
 return (t.status==='complete'?`<div class="champ"><small>Champions</small><h2>${esc(teamName(champion.winnerId))}</h2>${teamLine(champion.winnerId)}</div>`:'')+`<div class="fixtures">${list.map(display).join('')}</div>`
}

const approvedTags=new Set()
function reviewTags(roster){
 const flags=tagFlags(roster)
 const prompt=main.querySelector('[data-field="tag"]')
 const proposed=tagFlags([...roster,{name:'',tag:prompt.value}]).at(-1)
 function paint(el,label,flag){
  const acknowledged=flag&&approvedTags.has(flag.signature)
  el.classList.toggle('duplicate',!!flag)
  el.classList.toggle('overCap',!!flag?.over)
  el.setAttribute('aria-describedby',label.id)
  label.textContent=flag?flag.message+(acknowledged?' Confirmed.':''):''
  label.classList.toggle('overCap',!!flag?.over)
 }
 paint(prompt,$('#entryWarning'),proposed)
 flags.forEach((flag,i)=>paint(main.querySelector(`[data-field="tag.${i}"]`),$('#tagNote'+i),flag))
 $('#reviewTags').hidden=!flags.some(f=>f&&!approvedTags.has(f.signature))
}

function startReview(flags,unpaid){
 const money=unpaid.length?`<section><h3>Not marked paid (${unpaid.length})</h3><ul>${unpaid.map(p=>`<li>${esc(p.name)}${p.standby?' · standby':''}</li>`).join('')}</ul><p>Starting now leaves these local payment flags unchanged.</p></section>`:''
 const dup=flags.length?`<section><h3>Review duplicate tags</h3>${flags.map(f=>`<p class="tagWarning">${esc(f.message)}</p>`).join('')}<p>Starting confirms the current pairings.</p></section>`:''
 modal('Before you start',money+dup+`<div class="row">${btn('close','Go back','grow')}${btn('acceptTags:startEvent',unpaid.length?'Start anyway':'Continue anyway','primary grow')}</div>`)
}

function tagDialog(flags,operation){
 const blocked=flags.some(f=>f.blocked)
 const instructions=operation==='blind'?'Blind draw clears tags and randomly pairs all active players.':blocked?'Continue anyway adds the extra player without a team tag for blind draw. Choose standby to keep the tag and leave them out of the draw.':'Continue anyway keeps the current tags. Exact matches pair two active players.'
 modal(flags.some(f=>f.over)?'Tag limit exceeded':'Duplicate tag',
  flags.map(f=>`<p class="tagWarning">${esc(f.message)}</p>`).join('')+
  `<p>${instructions}</p>`+btn('acceptTags:'+operation,'Continue anyway','primary')+
  (blocked&&operation!=='blind'?btn('standbyTags:'+operation,'Keep tag on standby'):'')+btn('close','Cancel and edit'))
}
function acceptRoster(){
 tagFlags(t.registrations).forEach(f=>{if(f)approvedTags.add(f.signature)})
}

function pairPreview(){
 return t.teams.length>32?'':bracket(B.createPreview(t).matches,true)
}
// Preserve every native form control when a field changes. Android can dispatch
// change on the old tag before it transfers focus to the next tag.
function readRegistration(){
 const rows=Array.from(main.querySelectorAll('.registration'))
 return t.registrations.map((p,i)=>{
  const row=rows[i]
  const read=k=>row.querySelector('[data-field="'+k+'.'+i+'"]')
  return {...p,tag:read('tag').value.trim(),paid:read('paid').checked,
   checkedIn:read('checkedIn').checked,standby:read('standby').checked}
 })
}
function updateRegistration(){
 const roster=readRegistration()
 reviewTags(roster)
 if(roster.every((p,i)=>['tag','paid','checkedIn','standby'].every(k=>p[k]===t.registrations[i][k]))&&!main.querySelector('[data-invalid-tags]'))return
 const start=main.querySelector('[data-do="startEvent"]')
 const notice=$('#registrationNotice')
 let next
 try{next=B.saveRoster(t,roster)}
 catch(error){
  // Keep a temporarily invalid partner assignment editable during swaps.
  notice.dataset.invalidTags='true'
  notice.textContent=error.message
  start.disabled=true
  $('#pairPreview').replaceChildren()
  $('#teamCount').textContent=roster.length+' players · review tags'
  return
 }
 replaceEvent(next)
 delete notice.dataset.invalidTags
 const blockers=B.readiness(t)
 $('#teamCount').textContent=roster.length+' players · '+t.teams.length+' teams'
 notice.textContent=blockers[0]||''
 start.disabled=!!blockers.length
 $('#pairPreview').innerHTML=pairPreview()
}

let diagram=false,mapController
function bracketMap(){
 const grid=layout(t.matches)
 const champion=(t.matches.find(m=>m.code==='GF2'&&m.status==='complete')||t.matches.find(m=>m.code==='GF1'))?.winnerId
 const leader=t.status==='complete'?`<div class="champ"><small>Champions</small><h2>${esc(teamName(champion))}</h2>${teamLine(champion)}</div>`:''
 function node({m,x,join,cy,a,b,jump}){
  const format=B.matchFormat(t,m)
  const active=db.sessions.some(s=>s.g.event?.id===t.id&&s.g.event?.code===m.code)
  const ready=m.status==='ready',edit=(ready||m.status==='complete')&&!viewOnly
  const status=active?(viewOnly?'Live':'Resume'):ready?(edit?'Enter Result':'Ready'):m.status==='complete'?'Final':m.status==='void'?'Unused':m.code==='GF2'?'If needed':'BO'+format.bestOf
  function line(side,{s,y}){
   const id=m['team'+side],win=!!id&&id===m.winnerId
   const origin=s?.matchCode?(s.outcome==='winner'?'Winner ':'Loser ')+s.matchCode:''
   const text=id?teamName(id):m.status==='void'?'—':origin||'TBD'
   const score=m['score'+side]??(win?'W':'')
   const bye=s?.bye&&s.teamId
   if(m.status==='complete'&&id)return `<div class="seedLine finished ${win?'won':'lost'}" style="left:${x}px;top:${y-72}px" title="${esc(text)} · ${teamLine(id)}"><div>${outcome(m,id)}<i>${esc(text)}</i></div>${members(id).map(name=>`<span>${name}</span>`).join('')}<strong>${esc(score)}</strong></div>`
   const hint=bye?s.bye+' · Bye':s?.teamId?m.code+' '+side:s?.outcome==='loser'&&id?'From '+s.matchCode:''
   return `<div class="seedLine ${win?'won':id?'':'awaiting'}" style="left:${x}px;top:${y-51}px" title="${esc(text)} ${id?teamLine(id):''}"><div><b>${esc(text)}</b>${hint?`<i>${esc(hint)}</i>`:''}</div><span>${id?teamLine(id):''}</span><strong>${esc(score)}</strong></div>`
  }
  const labels=line('A',a)+line('B',b)
  const title=m.code+' · '+status+' · '+def(format.gameType).label+' BO'+format.bestOf
  const attrs=`style="left:${join+10}px;top:${cy-23}px" data-code="${esc(m.code)}" data-jump="${jump||''}" title="${esc(title)}" aria-label="${esc(title)} ${esc(teamName(m.teamA))} vs ${esc(teamName(m.teamB))}"`
  const body=`<b>${esc(m.code)}</b><span>${status}</span>`
  return labels+(edit?btn('matchInfo:'+m.id,body,'mapGame '+m.status,attrs):`<article class="mapGame ${m.status}" ${attrs}>${body}</article>`)
 }
 return `${leader}<div class="mapToolbar"><div class="row">${btn('jump:upper','Winners','mini')}${grid.nodes.some(n=>n.m.bracket==='losers')?btn('jump:lower','Losers','mini'):''}${btn('jump:final','Finals','mini')}</div><div class="row">${btn('zoom:fit','Fit','mini','title="Show the full bracket (0)"')}${btn('zoom:out','−','mini','aria-label="Zoom out"')}${btn('zoom:reset','100%','mini mapPercent','aria-label="Reset zoom to 100%" title="Actual size (1)"')}${btn('zoom:in','+','mini','aria-label="Zoom in"')}</div></div>
 <div id="mapViewport" tabindex="0" aria-label="Tournament bracket" aria-describedby="mapHelp" role="region"><div class="mapCanvas" style="width:${grid.width}px;height:${grid.height}px">
 <svg width="${grid.width}" height="${grid.height}" aria-hidden="true">${grid.edges.map(e=>`<path class="${e.reset?'reset':''}" d="${e.path}"/>`).join('')}</svg>
 ${grid.titles.map(({x,y,text})=>`<small style="left:${x}px;top:${y}px">${text}</small>`).join('')}${grid.nodes.map(node).join('')}</div></div>
 <div class="muted" id="mapHelp">Pinch or use + / − to zoom. Drag or use arrow keys to pan. Fit (0) shows all rounds. Follow the lines to the right. Loser references show where teams enter the lower draw. The dashed reset is only played if needed.</div>`
}

// Selection is ephemeral. Confirm against the current saved revision and active sessions.
let pendingSwap
function swapDialog(action,k){
 if(viewOnly||t.status!=='live')throw Error('Only the organizer can change a live draw.')
 const slots=B.seedSlots(t,db.sessions)
 if(action==='swapTeams')pendingSwap={event:t.id,revision:t.revision,picks:[]}
 const state=pendingSwap
 if(!state||state.event!==t.id||state.revision!==t.revision)throw Error('The draw changed. Close this window and select the teams again.')
 const picks=state.picks
 const label=s=>esc(teamName(s.teamId))+' · '+teamLine(s.teamId)
 const position=s=>s.position+(s.bye?' · Bye':'')
 if(action==='pickSeed'){
  const slot=slots[+k]
  if(!slot||slot.lock)throw Error(slot?.lock||'Choose a listed team.')
  const index=picks.indexOf(slot.position)
  if(index!==-1)picks.splice(index,1)
  else if(picks.length<2)picks.push(slot.position)
 }
 const [a,b]=picks.map(p=>slots.find(s=>s.position===p))
 if(action==='confirmSeeds'){
  if(!a||!b||!state.review)throw Error('Select two positions and review the swap.')
  const next=B.swapSeeds(t,db.sessions,a.position,b.position)
  const events=db.events.map(event=>event.id===t.id?next:event)
  if(localStorage.getItem(key)!==JSON.stringify(db))throw Error('Saved data changed. Reopen the tournament and try again.')
  // An unsuccessful write must leave both the live draw and undo history intact.
  localStorage.setItem(key,JSON.stringify({...db,events}))
  db.events=events;t=next;pendingSwap=null
  dlg.close();render(true);toast('Teams swapped · '+a.position+' ↔ '+b.position)
  return
 }
 const cancel=btn('close','Cancel','grow')
 if(action==='changeSeeds')picks.pop()
 if(picks.length===2){
  B.swapSeeds(t,db.sessions,a.position,b.position)
  state.review=true
  const move=(from,to)=>`<div class="box"><b>${label(from)}</b><p>${position(from)} → ${position(to)}</p></div>`
  modal('Confirm swap',move(a,b)+move(b,a)+'<div>Partners stay together. Byes stay with their positions.</div>'+btn('changeSeeds','Change selection')+'<div class="row">'+cancel+btn('confirmSeeds','Confirm swap','primary grow')+'</div>')
 }else{
  state.review=false
  const count=slots.filter(s=>!s.lock).length
  const hint=count<2?'Fewer than two positions are available.':a?'Choose a second team.':'Choose two teams to trade starting positions.'
  const rows=slots.map((s,i)=>btn('pickSeed:'+i,`<b>${position(s)}</b><span>${label(s)}${s.lock?`<em>Locked · ${esc(s.lock)}</em>`:''}</span>`,'swapRow '+on(s===a),`aria-pressed="${s===a}" ${dis(!!s.lock||count<2)}`)).join('')
  modal('Swap teams',`<div>${a?'<b>'+position(a)+' · '+label(a)+'</b><br>':''}${hint}</div><div class="swapList">${rows}</div>`+cancel)
 }
 dlg.scrollTop=0
 dlg.querySelector('.swapList')?.querySelector('button:not(:disabled)')?.focus({preventScroll:true})
}

function eventView(){
 let draft=t.status==='registration',r=t.registrations
 return heading(t.title,`${t.date} · ${t.status} · ${def(t.gameType).label} BO${t.bestOf}`,btn('nav:Tournaments','Events'))+`<div class="stack">${draft?`<section class="box stack"><div class="split"><h2>Registration</h2>${btn('blind','Blind draw')}</div>
 <div class="row">${input('entry','','Player','list="names" placeholder="Name"')}${input('tag','','Team tag','placeholder="A, B, …"')}${btn('register','Add','primary')}</div><div class="tagWarning" role="status" id="entryWarning"></div>${rosterList()}
 <p>Use the same tag for two partners or leave tags blank for a blind draw. Paid and check-in flags are for tracking only.</p>
 ${r.map((p,i)=>`<div class="registration"><b>${esc(p.name)}</b>${input('tag.'+i,p.tag,'Tag')}${check('paid.'+i,p.paid,'Paid')}${check('checkedIn.'+i,p.checkedIn,'In')}${check('standby.'+i,p.standby,'Standby')}${ib('delreg:'+i,'close','Remove '+p.name)}<div class="tagWarning" role="status" id="tagNote${i}"></div></div>`).join('')}
 <button type="button" data-do="reviewTags" id="reviewTags" hidden>Review duplicate tags</button>
 <div class="split"><b id="teamCount">${r.length} players · ${t.teams.length} teams</b>${btn('startEvent','Draw bracket & start','primary',dis(!!B.readiness(t).length))}</div>
 <div id="registrationNotice" role="status">${esc(B.readiness(t)[0]||'')}</div></section><h2>Bracket preview</h2><div id="pairPreview">${pairPreview()} </div>`:`<div class="split switchMap"><div class="segments">${btn('cards','Matches',on(!diagram))}${btn('map','Bracket view',on(diagram))}</div><div class="row">${!viewOnly&&t.status==='live'?btn('swapTeams','Swap teams','mini'):''}${btn('viewer',viewOnly?'Organizer':'Spectator preview','mini')}</div></div>${!viewOnly?`<details><summary>Player payment tracker</summary>${r.map((p,i)=>`<div class="line">${esc(p.name)}${check('paid.'+i,p.paid,'Paid')}</div>`).join('')}</details>`:'<p>Spectator preview · Read-only on this device.</p>'}${diagram?bracketMap():bracket(t.matches)}`}</div>`
}
function eventAction(a,k,j){
 if(['swapTeams','pickSeed','changeSeeds','confirmSeeds'].includes(a))return swapDialog(a,k)
 if(a==='zoom'||a==='jump')return mapController?.command(a,k)
 if(a==='map'||a==='cards'){diagram=a==='map';render();return}
 if(a==='event'||a==='create'){diagram=false}
 let m=t?.matches.find(x=>x.id===k),s=db.sessions.find(s=>s.g.event?.id===t?.id&&s.g.event?.code===k),f=m&&B.matchFormat(t,m)
 if(a==='create'){t=B.createTournament({id:id(),ownerId:'flight-lab',title:val('title'),date:val('date'),...readFormat()});db.events.unshift(t);save();return nav('Event')}
 if(a==='event'){t=db.events.find(x=>x.id===k);return nav('Event')}
 if(a==='viewer'){viewOnly=!viewOnly;if(viewOnly)diagram=true;return render()}

 const approved=a==='acceptTags'||a==='standbyTags',standby=a==='standbyTags'
 if(approved){a=k;dlg.close()}
 if(t?.status==='registration'&&['register','blind','startEvent','reviewTags'].includes(a)){
  const roster=readRegistration(),flags=tagFlags(roster)
  const unapproved=flags.filter(f=>f&&!approvedTags.has(f.signature))
  if(a==='register'){
   if(flags.some(f=>f?.blocked))throw Error('Review the existing tags first.')
   const name=val('entry')
   if(!name)throw Error('Enter a player name.')
   if(roster.some(r=>r.name.toLowerCase()===name.toLowerCase()))throw Error('Give each player a unique name.')
   const person={id:id(),name,tag:val('tag'),paid:false,checkedIn:false,standby:false}
   const flag=tagFlags([...roster,person]).at(-1)
   if(flag&&!approved)return tagDialog([flag],a)
   if(flag?.blocked){if(standby)person.standby=true;else person.tag=''}
   replaceEvent(B.saveRoster(t,[...roster,person]))
   const accepted=tagFlags(t.registrations).at(-1)
   if(approved&&accepted)approvedTags.add(accepted.signature)
  }else{
   if(!approved&&a==='startEvent'){
    const unpaid=roster.filter(p=>!p.paid)
    if(unpaid.length||unapproved.length)return startReview(unapproved,unpaid)
   }
   if(unapproved.length&&!approved)return tagDialog(unapproved,a)
   if(a==='reviewTags'){
    for(const f of unapproved.filter(f=>f.blocked)){
     const control=main.querySelector(`[data-field="${standby?'standby':'tag'}.${f.i}"]`)
     if(standby)control.checked=true;else control.value=''
    }
    updateRegistration();acceptRoster();reviewTags(t.registrations);return
   }
   if(a==='blind'){replaceEvent(B.blindDraw({...t,registrations:roster}));acceptRoster()}
   if(a==='startEvent')replaceEvent(B.startTournament(t,roster))
  }
 }
 if(a==='delreg')replaceEvent(B.saveRoster(t,readRegistration().filter((_,i)=>i!=k)))

 if(viewOnly)throw Error('Switch to Organizer to edit a match.')
 if(['pickGame','toggleForfeit','confirmResult','replaceResult'].includes(a))return entryAction(a,k,j)
 if(a==='matchInfo')return matchInfo(m)
 if(a==='manual'||a==='correct')return startEntry(m,a==='correct')
 if(a==='playevent'){
 if(!m||m.status!=='ready')throw Error('This match is no longer available.')
 if(s)return resume(s.id)
 let teams=[m.teamA,m.teamB]
 return launch({...defaults(f.gameType),cut:f.minnesotaCutthroat,best:f.bestOf,teams:teams.map(k=>({name:teamName(k),members:t.teams.find(x=>x.id===k).memberIds.map(id=>({name:t.registrations.find(p=>p.id===id).name})),rotationIndex:0}))},{id:t.id,code:k,teams})
 }
 if(a==='override'){
 if(s)throw Error('Resume or discard the active match before editing.')
 return modal('Game format',format(f)+select('scope','matches',[['matches',m.code],['rounds',m.bracket+' round '+m.round],['brackets',m.bracket]],'Apply to')+btn('setformat:'+k,'Apply','primary'))
 }
 if(a==='setformat'){
 let scope=val('scope'),target=scope==='matches'?m.id:scope==='rounds'?m.bracket+':'+m.round:m.bracket
 if(db.sessions.some(s=>s.g.event?.id===t.id))throw Error('Finish or discard running matches before format changes.')
 replaceEvent(B.setFormat(t,scope,target,readFormat()));dlg.close()
 }
 render();if(a==='register')$('[data-field=entry]').focus()
}

function lineup(a){return a==='p'?cfg.players:cfg.teams[a].members}
function field(e){
 let el=e.target
 if(el.id==='photo'){
 let f=el.files[0];if(!f||!/^image\/(png|jpeg|webp)$/.test(f.type)||f.size>600000)return toast('Choose a JPG, PNG or WebP under 600 KB.')
 let reader=new FileReader();reader.onload=()=>{db.pref.photo=reader.result;save();render()};reader.readAsDataURL(f);return
 }
 if(!el.dataset.field)return
 let [k,a,i]=el.dataset.field.split('.'),v=el.type==='checkbox'?el.checked:el.value
 if(page==='Match'&&g?.type==='chicago'&&k==='chicagoStarter'){
  const index=Number(v)
  if(Number.isInteger(index)&&index>=0&&index<g.players.length){g.chicago.pendingStarter={leg:g.leg,index};save()}
  return
 }
 if(page==='Match'&&g?.type==='chicago'&&k==='chicagoFinish'&&['301','501'].includes(a)){
  g.chicago.finishByGame||={};g.chicago.finishByGame[a]=R.chicagoFinish(a,v);save();return
 }
 if(page==='Settings'&&k==='sounds'){
  db.sounds=el.checked;save()
  $('[data-do="previewCue"]').disabled=!db.sounds
  if(db.sounds)Audio.wake(e)
  else Audio.silence()
  return
 }
 if(page==='Settings'&&k==='celebrations'){db.celebrations=el.checked;save();return}
 if(page==='Settings'&&k==='depth'){db.pref.depth=el.checked;save();colors();return}
 if(k==='format'){let b=(dlg.open?dlg:main).querySelector('[data-field=bo]');b.disabled=v==='chicago';if(b.disabled)b.value=3;return}
 if(page==='Setup'&&!dlg.open){
 if(k==='team')return cfg.teams[a].name=v
 if(k==='name')return lineup(a)[i].name=v
 if(k==='bot'){lineup(a)[i].bot=v==='off'?null:{skill:v};return}
 cfg[k]=['length','best','sets','start','penalty','darts'].includes(k)&&v!=='infinite'?+v:v
 if(k==='cut'&&v&&cfg.players.length===1)cfg.players.push(guest(2))
 if(k==='game121Mode')cfg.legWinIncrement='default'
 if(k==='game121Mode'&&v==='coop'){
  const people=cfg.teams?.flatMap(t=>t.members)||cfg.players
  cfg.players=[people[0]||guest(1),people[1]||guest(2)]
  cfg.teams=null
 }
 if(!['cut','coop','game121Mode','legWinIncrement'].includes(k))return
 }else if(page==='Settings'&&['scale','texture','accent','mark','cricketBoardSize'].includes(k)){db.pref[k]=v;if(k==='texture')delete db.pref.photo;save()}
 else if(page==='Event'&&a!==undefined){
 if(t.status==='registration'){
  return updateRegistration()
 }
 replaceEvent(B.setPlayerPaid(t,t.registrations[a].id,v))
 return
 }else return
 render()
}
function addMark(k,m,special){
 if(darts()>=3)return
 if(k==='Bed'&&darts())throw Error('A Bed uses all three darts.')
 if(['Triples','Doubles','Bed'].includes(k)&&special===undefined&&g.cricketPoints&&player().cricketData[k].marks+g.pendingDarts.filter(x=>x.target===k).length>=3&&g.players.some((p,i)=>i!==g.currentPlayer&&!g.minnesotaPlaces?.order.includes(i)&&!p.cricketData[k].closed)){
 modal(k+' points',input('special','','Score','type="number" min="0" max="180"')+btn('special:'+k,'Add points','primary'));return
 }
 action(()=>g.pendingDarts.push({target:k,multiplier:+m,specialScore:special,label:special!==undefined?k+' '+special:['Triples','Doubles','Bed'].includes(k)?k:['','S','D','T'][m]+k}))
}
function play(a,k,j){
 // Only X01 presets are one-touch turns. Other keypads keep their entry behavior.
 const checkout=a==='checkout',quick=checkout||a==='q'&&R.engine()==='x01'
 if(quick){
  if(g.result||Bot.activeBot(g)||dlg.open||Date.now()<(session.quickUntil||0))return
  if(checkout){
   if(g.input||g.omniDarts?.length||!quickCheckoutOptions().some(out=>out.count===+k))return
  }else if(!['26','41','45','60','100','180'].includes(k))return
  a='enter'
 }
 const wasLogged=g.log.length,hadResult=!!g.result,legs121=g.game121?.legResults.length
 let confirmedDarts=[]
 if(['undo','redo','nextleg','places','choose','end121'].includes(a))Impact.stop()
 if(['key','erase','clear','q','remaining'].includes(a))delete g.omniDarts
 if(a==='undo'||a==='redo'){undo(a==='redo');document.dispatchEvent(new CustomEvent('scorerRestored'))}
 else if(a==='finish'||a==='again'||a==='another'){
 if(g.event&&a!=='finish'||!archive())return
 if(a==='again')return launch(g.cfg)
 if(g.event)return nav('Event')
 tab='All';query=''
 nav('Play')
 if(a==='another')$('.library').scrollIntoView({block:'center'})
 return
 }else if(a==='backToEvent'&&g.event){
 t=db.events.find(e=>e.id===g.event.id)
 return nav('Event')
 }else if(a==='nextleg'&&g.result?.more)action(()=>g=R.start(g.cfg,g))
 else if(a==='places')action(()=>R.places(),true)
 else if(a==='chicagoBack'&&g.type==='chicago'){save();return nav('Play')}
 else if(a==='chicagoNames'&&canEditChicagoSides()){applyChicagoNames();render();return}
 else if(a==='chicagoSwap'&&canEditChicagoSides()){
  applyChicagoNames()
  action(()=>{g.players.reverse();g.cfg.players.reverse();g.legs.reverse();g.sets.reverse();if(g.chicago.cork?.leg===g.leg)g.chicago.cork.winner=1-g.chicago.cork.winner;if(g.chicago.pendingStarter?.leg===g.leg)g.chicago.pendingStarter.index=1-g.chicago.pendingStarter.index},true)
  toast('Home and Away swapped.');render();return
 }
 else if(a==='cork'&&g.type==='chicago'){
  applyChicagoNames()
  render()
  const leg=g.leg
  return openCork(g.players,winner=>{if(g?.type==='chicago'&&g.leg===leg){action(()=>{g.chicago.cork={leg,winner};g.chicago.pendingStarter={leg,index:winner}});save();render()}})
 }
 else if(a==='choose'&&g.type==='chicago'){applyChicagoNames();action(()=>R.begin(k,g.leg>1||g.chicago.cork?.leg===g.leg?+val('chicagoStarter'):0,['301','501'].includes(k)?val('chicagoFinish.'+k):undefined))}
 else if(a==='log')return modal('Turn history',historyLines(g.log,g.log.length,!!g.game121?.cooperativeTeam))
 else if(a==='pause')return matchMenu()
 else if(a==='rules')return modal(def(g.type).label,rulesText(def(g.type))+(g.teamMode?g.teams.map(t=>'<p>'+esc(t.name)+' · '+t.members.map(p=>esc(p.name)).join(', ')+'</p>').join(''):'')+(g.cfg.variant?`<b>Variant · ${esc(variants[g.type]?.find(v=>v[0]===g.cfg.variant)?.[1]||g.cfg.variant)}</b>`:'')+(numMode()&&R.engine()!=='score'?'<p>Confirm the opening and finish at the board. Use Bust if the last dart was invalid. Enter the actual number of darts for accurate averages.</p>':''))
 else if(a==='end121'){dlg.close();action(()=>g.result={name:Math.max(...g.game121.legsWon)>0?g.players.filter((p,i)=>g.game121.legsWon[i]===Math.max(...g.game121.legsWon)).map(p=>p.name).join(' & '):'No checkouts'})}
 else if(g.result)return
 else if(a==='ticpriority'&&R.tictactoe.minnesotaMode())action(()=>g.ticTacToe.priority=k==='special'?'special':'number')
 else if(['ticbed','tickeep'].includes(a)&&R.tictactoe.canCountBed()){action(()=>a==='ticbed'?R.tictactoe.chooseBed():R.tictactoe.keepBedDarts());document.dispatchEvent(new CustomEvent('blakeoutTicBedChoice'))}
 else if(a==='dashhit'&&g.dash&&nextDashTarget(g))action(()=>addDashDart(g,nextDashTarget(g)))
 else if(a==='dashmiss'&&g.dash)action(()=>addDashDart(g,{miss:true,label:'Wrong segment / miss'}))
 else if(a==='mult')g.mult=+k
 else if(a==='remaining'){g.remaining=!g.remaining;g.input=''}
 else if(a==='used')g.count=+k
 else if(a==='clear')g.input=''
 else if(a==='erase')g.input=g.input.slice(0,-1)
 else if(a==='key'){if(g.input.length<17&&(!['*','+'].includes(k)||/\d$/.test(g.input)))g.input+=k}
 else if(a==='q'){g.input=k;g.remaining=false}
 else if(a==='bot'){
 action(()=>{if(R.engine()==='cricket'){g.pendingDarts=Bot.cricketTurn(g);confirmedDarts=g.pendingDarts.filter((_,i)=>R.pendingCricketCredits()[i]>0);R.submit()}else{let b=Bot.x01Turn(g);g.count=b.darts.length;R.submit(b)}})
 }else if(['enter','miss','bust'].includes(a)){
 if(a==='miss'){if(k!=='omni'&&(g.input||Date.now()<Math.max(missUntil,session.missUntil||0)))return;missUntil=session.missUntil=Date.now()+1500}
 if(a==='enter'&&!quick&&(numMode()?!g.input:!darts()))return
 action(()=>{
  // Capture undo before replacing any draft, then use the ordinary Enter path.
  if(quick){g.input=checkout?String(player().score):k;g.remaining=false;if(checkout)g.count=+k}
  let score=0
  if(a==='enter'&&numMode()){
   score=g.remaining?player().score-evalInput():evalInput()
   if(score<0||score>180)throw Error('Enter a throw of 0–180.')
  }
  if(a==='enter'&&!numMode())confirmedDarts=R.engine()==='cricket'?g.pendingDarts.filter((_,i)=>R.pendingCricketCredits()[i]>0):g.pendingDarts.slice()
  R.submit({score,bust:a==='bust',miss:a==='miss'})
  if(quick)session.quickUntil=Date.now()+700
 })
 document.dispatchEvent(new CustomEvent('blakeoutTurnEntered'))
 }else if(a==='mark')addMark(k,j)
 else if(a==='special'){
 if(!val('special')||!Number.isInteger(+val('special'))||+val('special')<0||+val('special')>180)throw Error('Enter 0–180.')
 addMark(k,1,+val('special'));dlg.close()
 }else if(darts()<3){
 if(a==='hit')action(()=>R.hit(k,j))
 if(a==='dartmiss')action(()=>R.target()?R.hit('miss'):g.pendingDarts.push({target:'MISS',miss:true,multiplier:0,label:'Miss'}))
 if(a==='cell'&&R.tictactoe.manualCellEligible(g.ticTacToe.cells[k],+k,g.mult))action(()=>{const target=g.ticTacToe.cells[k].target; if(R.tictactoe.minnesotaMode()&&target==='Bed')g.pendingDarts=R.tictactoe.bedDarts(+k);else g.pendingDarts.push({cellIndex:+k,multiplier:R.tictactoe.minnesotaMode()&&['Doubles','Triples'].includes(target)?1:g.mult,playerIndex:g.currentPlayer,label:R.tictactoe.minnesotaMode()&&['Doubles','Triples'].includes(target)?target+' +1':g.mult+'×'+target})})
 if(a==='dd')action(()=>g.pendingDarts.push(k==='one'?{kind:'double-one',label:'D1'}:+k<2?{kind:'double-in',index:+k,label:'D'+g.doubleDown.requiredDoubles[k]}:{kind:'cricket',marks:g.mult,target:k,label:g.mult+'×'+k}))
 }
 save();render()
 if(['nextleg','choose'].includes(a))document.dispatchEvent(new CustomEvent('blakeoutGameStarted'))
 if(g.result||['enter','bot','nextleg','places','again'].includes(a))window.scrollTo(0,0)
 // A new accepted input is the only source of feedback, after saving and advancing.
 if(db.celebrations===false&&db.sounds!==true)return
 let effect
 if((quick||['enter','bot','miss'].includes(a))&&g.log.length===wasLogged+1){
  const x01=R.engine()==='x01'||!!g.game121
  const checkout=g.game121?g.game121.legResults.length>legs121&&g.game121.legResults.at(-1).checkout>0:x01&&!!g.result
  effect=Impact.scoreEffect(g.log.at(-1),{x01,checkout,blake:g.result?.blake})
  if(!hadResult&&g.result&&!g.result.more&&!effect&&(!g.game121||g.game121.legsWon.some(n=>n>0)))effect=Impact.winEffect(g.result.name)
  if(!effect)effect=Impact.committedTriple(confirmedDarts)
 }
 if(!effect&&['places','end121'].includes(a)&&!hadResult&&g.result&&!g.result.more&&(!g.game121||g.game121.legsWon.some(n=>n>0)))effect=Impact.winEffect(g.result.name)
 Impact.celebrate(effect,db.celebrations!==false,db.sounds===true)
}
function dispatch(cmd){
 let [a,k,j]=cmd.split(':')
 if(a==='toggleFull')return toggleFull()
 if(a==='previewCue'&&page==='Settings'&&db.sounds===true)return Audio.play(val('sample'))
 if(a==='nav')return nav(k)
 if(a==='close')return dlg.close()
 if(a==='resume'||a==='open')return resume(k)
 if(a==='sessions')return sessions()
 if(a==='drop')return modal('Discard this match?',`<p>This removes only the selected temporary match.</p>${btn('discard:'+k,'Discard','danger')}${btn('close','Keep playing')}`)
 if(a==='discard'){db.sessions=db.sessions.filter(s=>s.id!==k);save();return nav('Play')}
 if(a==='showMap'){t=db.events.find(x=>x.id===k);diagram=true;return nav('Event')}
 if(a==='event'||page==='Event'||page==='Tournaments')return eventAction(a,k,j)
 if(page==='Match')return play(a,k,j)
 if(a==='filter'){tab=k;query=''}
 if(a==='fav'){db.fav=db.fav.includes(k)?db.fav.filter(x=>x!==k):db.fav.concat(k)}
 if(a==='setup'||a==='custom'||a==='load'){cfg=a==='load'?clone(db.saved[k].cfg):a==='custom'?clone(db.last||defaults('501')):defaults(k);return nav('Setup')}
 if(a==='quick')return launch(db.last||defaults('501'))
 if(a==='start')return launch(cfg)
 if(a==='count')cfg.players=range(+k).map(i=>cfg.players[i-1]||guest(i))
 if(a==='teams')cfg.teams=+k?makeTeams():null
 if(a==='shuffle'){
 if(cfg.teams){let all=shuffle(cfg.teams.flatMap(x=>x.members));cfg.teams.forEach(t=>t.members=all.splice(0,t.members.length))}
 else shuffle(cfg.players)
 }
 if(a==='swap'){let l=lineup(k),i=(+j+1)%l.length;[l[i],l[j]]=[l[j],l[i]]}
 if(a==='member'){let n=1;while(cfg.teams.flatMap(t=>t.members).some(p=>p.name===guest(n).name))n++;lineup(k).push(guest(n))}
 if(a==='remove'&&lineup(k).length>1)lineup(k).splice(+j,1)
 if(a==='savecfg')return modal('Save setup',input('cfgname',def(cfg.type).label,'Name')+btn('docfg','Save','primary'))
 if(a==='docfg'){if(!val('cfgname'))throw Error('Enter a name.');db.saved.push({name:val('cfgname'),cfg:clone(cfg)});dlg.close();toast('Added to Saved games')}
 if(a==='delcfg')db.saved.splice(k,1)
 if(a==='add'||a==='rename'){
 let n=val('roster');if(!n||db.roster.some((x,i)=>x.toLowerCase()===n.toLowerCase()&&i!=k))throw Error('Use a new player name.')
 if(a==='add')db.roster.push(n);else db.roster[k]=n;dlg.close()
 }
 if(a==='edit')return modal('Rename',input('roster',db.roster[k],'Player name')+btn('rename:'+k,'Save','primary'))
 if(a==='delete')db.roster.splice(k,1)
 if(a==='record'){let r=db.records[k];return modal(def(r.cfg.type).label+' · '+r.result.name,`<p>${scoreNames(r)}</p>${r.places?r.places.map((x,i)=>`${i+1}. ${esc(r.players[x].name)}`).join(' · '):''}${r.challenge?render121LegResults(r.challenge,r.players,r.teams?.[0]?.members)+(r.challenge.heatmap?render121Heatmaps({game121:r.challenge,players:r.players,teamMode:!!r.teams,teams:r.teams}):''):''}${!r.cfg.event?btn('replay:'+k,'Play again','primary'):''}${historyLines(r.log,r.log.length,!!r.challenge?.cooperativeTeam)}`)}
 if(a==='replay')return launch(db.records[k].cfg)
 if(a==='theme'){db.pref.theme=k;delete db.pref.accent;delete db.pref.mark}
 if(a==='nophoto')delete db.pref.photo
 if(a==='savelook'){let name=val('look');if(!name)throw Error('Name your preset.');db.looks=db.looks.filter(x=>x.name!==name);db.looks.push({name,p:clone(db.pref)})}
 if(a==='look')db.pref=clone(db.looks[k].p)
 if(a==='delLook')db.looks.splice(k,1)
 save();render()
}
function run(cmd,focus=false){
 try{
 dispatch(cmd)
 if(focus&&!dlg.open){
 const prev=Array.from(document.querySelectorAll('[data-do]')).find(b=>b.dataset.do===cmd&&!b.disabled)
 if(page==='Match'&&!prev)main.setAttribute('tabindex','-1')
 ;(prev||main).focus({preventScroll:true})
 }
 }catch(e){if(dlg.open){let p=dlg.querySelector('.error')||dlg.appendChild(document.createElement('p'));p.className='error';p.textContent=e.message}else toast(e.message)}
}
// Only trusted gestures may unlock optional audio, including keyboard scoring.
function unlock(e){
 if(db.sounds===true&&(page==='Match'||e.target.closest?.('button[data-do]')))Audio.wake(e)
}
document.addEventListener('click',unlock,true)
document.addEventListener('keydown',unlock,true)
document.addEventListener('click',e=>{let b=e.target.closest('button[data-do]');if(b&&!b.disabled)run(b.dataset.do,e.detail===0)})
document.addEventListener('change',e=>{try{field(e)}catch(e){toast(e.message);render()}})
document.addEventListener('input',e=>{
 if(page==='Match'&&canEditChicagoSides()&&['chicagoHome','chicagoAway'].includes(e.target.dataset.field)){
  const apply=$('[data-do="chicagoNames"]')
  if(apply){const dirty=['chicagoHome','chicagoAway'].some((k,i)=>val(k)!==g.players[i].name);apply.disabled=!dirty;apply.classList.toggle('chicago-dirty',dirty)}
 }
 if(page==='Event'&&t.status==='registration'&&!e.isComposing){
  if(e.target.dataset.field==='tag')return reviewTags(readRegistration())
  if(e.target.dataset.field?.startsWith('tag.'))return updateRegistration()
 }
 if(e.target.id==='query'){query=e.target.value;$('#catalog').innerHTML=catalog()}})
document.addEventListener('keydown',e=>{
 if(e.repeat&&e.key==='Enter'){e.preventDefault();return}
 if(e.altKey||e.metaKey||e.ctrlKey||e.repeat)return
 if(document.querySelector('#corkDialog[open]'))return
 if(!dlg.open&&e.key==='Escape'&&page==='Match'&&g?.type==='chicago'&&!e.target.closest('input,select')){e.preventDefault();run('chicagoBack');return}
 if(dlg.open||/INPUT|SELECT/.test(e.target.tagName))return
 if(e.key==='Enter'&&e.target.closest('button'))return
 if(e.key==='Enter'&&page==='Match'&&g?.result)return
 if(page!=='Match'||g.result||g.type==='chicago')return
 let cmd=({u:'undo',r:'redo',Escape:'pause'})[e.key]
 if(!Bot.activeBot(g)&&numMode())cmd=cmd||(/^[0-9+*]$/.test(e.key)?'key:'+e.key:({Enter:'enter',Backspace:'erase',m:'miss',b:'bust'})[e.key])
 if(cmd){e.preventDefault();run(cmd)}
})
// The optional Omni board (omni/) scores through these and nothing else.
Object.assign(scorer,{
 R,Bot,darts,
 game:()=>g,
 onMatch:()=>page==='Match',
 setupType:()=>page==='Setup'?cfg.type:null,
 dart(fn){action(()=>fn(g));render()},
 turn(kind){
  // A half-typed Triples/Doubles/Bed score belongs to the turn that is ending.
  if(dlg.open&&dlg.querySelector('[data-field="special"]'))dlg.close()
  play(kind,'omni')
 }
})
// Refresh is read-only. A fresh launch or a marker with no saved match goes home.
if(performance.getEntriesByType('navigation')[0]?.type==='reload'&&history.state?.flightLabScorer){
 const found=db.sessions.find(s=>s.id===history.state.flightLabScorer)
 if(found?.g?.players?.length&&found.g.players[found.g.currentPlayer]&&def(found.g.type)){
  session=found
  g=R.use(found.g)
  page='Match'
 }
}
render()
document.addEventListener("DOMContentLoaded", () => window.BlakeOutStartup?.ready(), { once: true })
