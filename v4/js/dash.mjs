// Shared pure 100 Meter Dash rules; mirrored byte-identically for offline builds.
export const DASH_ORDER=[20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5];
export const DASH_RINGS={double:[162,170],outer:[107.4,162],triple:[99.4,107.4],inner:[15.9,99.4],outerBull:[6.35,15.9],innerBull:[0,6.35]};
const label=(n,r)=>r==='outerBull'?'Outer bull (25)':r==='innerBull'?'Inner bull (50)':({double:'Double',outer:'Outer single',triple:'Triple',inner:'Inner single'}[r]+' '+n);
export function dashRoute(start){
 const i=DASH_ORDER.indexOf(Number(start));if(i<0)throw RangeError('Choose a number from 1 to 20.');
 const n=DASH_ORDER[i],o=DASH_ORDER[(i+10)%20];
 return [[n,'double'],[n,'outer'],[n,'triple'],[n,'inner'],[25,'outerBull'],[25,'innerBull'],[25,'outerBull'],[o,'inner'],[o,'triple'],[o,'outer'],[o,'double']].map(([n,ring])=>({n,ring,label:label(n,ring)}))
}
export function initDash(mode='random',picked=20,random=Math.random){const start=mode==='pick'?Number(picked):DASH_ORDER[Math.floor(random()*20)];return {mode:mode==='pick'?'pick':'random',start,route:dashRoute(start),winner:null}}
export const nextDashTarget=g=>g.dash.route[g.players[g.currentPlayer].score]||null;
const finite=v=>(typeof v==='number'||typeof v==='string'&&v.trim()!=='')&&Number.isFinite(Number(v));
// Provisional millimetre rho convention matches the existing cork/heatmap path.
// Wire-adjacent or missing single positions are unverified; never infer from points.
export function decodeDashHit(dart,raw){
 const {n,m}=dart||{};if(!n||raw?.isBounceout||raw?.has_exception)return {miss:true,label:'Miss'};
 let ring;
 if(n===25)ring=m===1?'outerBull':m===2?'innerBull':null;
 else if(Number.isInteger(n)&&n>=1&&n<=20){
  if(m===2)ring='double';else if(m===3)ring='triple';
  else if(m===1&&finite(raw?.coordinate_rho)&&finite(raw?.coordinate_theta)){
   const rho=Number(raw.coordinate_rho);
   if(rho>16.4&&rho<98.9)ring='inner';else if(rho>107.9&&rho<161.5)ring='outer';
  }
 }
 if(!ring)return {miss:true,unknown:true,label:'Unverified segment – correct manually'};
 return {n,ring,label:label(n,ring)};
}
export function addDashDart(g,hit){
 if(g.dash.winner!=null||g.pendingDarts.length>=3||!nextDashTarget(g))return false;
 const required=nextDashTarget(g),correct=!hit?.miss&&hit?.n===required.n&&hit?.ring===required.ring;
 g.pendingDarts.push({...hit,miss:!correct,label:correct?'✓ '+required.label:hit?.unknown?hit.label:'Miss · '+(hit?.label||'Wrong segment')});
 if(correct)g.players[g.currentPlayer].score++;return true;
}
export function finishDashVisit(g){
 if(g.dash.winner!=null||!g.pendingDarts.length)return null;
 const i=g.currentPlayer,p=g.players[i],d=g.pendingDarts;p.throws++;
 p.history.push({round:g.completedRounds+1,darts:d.map(x=>({...x})),score:p.score,actualDarts:d.length,sections:d.filter(x=>!x.miss).length});
 g.pendingDarts=[];
 if(p.score===g.dash.route.length){g.dash.winner=i;return i}
 if(g.teamMode&&g.teams?.[i]?.members?.length){const t=g.teams[i];t.rotationIndex=(t.rotationIndex+1)%t.members.length}
 g.currentPlayer=(i+1)%g.players.length;if(!g.currentPlayer)g.completedRounds++;return null;
}
const point=(r,a)=>[r*Math.sin(a),-r*Math.cos(a)];
function sector(r1,r2,a,b){const [x1,y1]=point(r2,a),[x2,y2]=point(r2,b),[x3,y3]=point(r1,b),[x4,y4]=point(r1,a);return `M${x1} ${y1}A${r2} ${r2} 0 0 1 ${x2} ${y2}L${x3} ${y3}A${r1} ${r1} 0 0 0 ${x4} ${y4}Z`}
export function dashBoard(target,start){
 const a=DASH_ORDER.indexOf(start)*Math.PI/10,[sx,sy]=point(178,a),[ex,ey]=point(178,a+Math.PI);
 return `<svg class="dash-board" viewBox="-208 -208 416 416" role="img" aria-label="Dartboard; highlighted target ${target?.label||'finish'}"><circle r="205" fill="#15191d"/>${DASH_ORDER.map((n,i)=>{
 const mid=i*Math.PI/10,lo=mid-Math.PI/20,hi=mid+Math.PI/20,[x,y]=point(187,mid);
 return ['inner','triple','outer','double'].map(r=>{const selected=target?.n===n&&target?.ring===r,fill=selected?'#ffdd42':['triple','double'].includes(r)?i%2?'#24734d':'#a13b43':i%2?'#d8d0ae':'#252a2b';return `<path d="${sector(...DASH_RINGS[r],lo,hi)}" fill="${fill}" stroke="${selected?'#fff':'#888'}" stroke-width="${selected?'2.5':'.6'}"/>`}).join('')+`<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" font-size="14" font-weight="bold" fill="#fff">${n}</text>`
 }).join('')}<circle r="15.9" fill="${target?.ring==='outerBull'?'#ffdd42':'#24734d'}" stroke="#ddd"/><circle r="6.35" fill="${target?.ring==='innerBull'?'#ffdd42':'#a13b43'}" stroke="#ddd"/><path d="M${sx} ${sy}L${ex} ${ey}" stroke="#fff" opacity=".45" stroke-width="1.5" stroke-dasharray="4 5" pointer-events="none"/></svg>`
}
const short=t=>({double:'D',outer:'Outer S',triple:'T',inner:'Inner S',outerBull:'25',innerBull:'50'}[t.ring]+(t.n===25?'':t.n));
export function renderDash(g){const score=g.players[g.currentPlayer].score,target=nextDashTarget(g),route=g.dash.route;
 return `<section class="dash-panel" aria-label="100 Meter Dash route"><div class="dash-target"><small>${score} / ${route.length} sections · ${g.dash.start} → ${route.at(-1).n}</small><strong data-dash-target>${target?.label||'FINISH!'}</strong><span>${target?'Hit the exact highlighted segment':'Route complete — end turn to win'}</span></div>${dashBoard(target,g.dash.start)}<div class="dash-route" aria-label="Route progress">${route.map((step,i)=>`<span class="${i<score?'done':i===score?'next':''}" title="${step.label}">${short(step)}</span>`).join('')}</div></section>`
}
