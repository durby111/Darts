// Old round-based saves have no rulesVersion. Keep their original rules.
export const isEscalatingShark = s => s?.rulesVersion === 2;
export function initSharkTank(count,strikes=3){
 const limit=Number(strikes);
 return {rulesVersion:2,strikeLimit:Number.isInteger(limit)&&limit>=1&&limit<=6?limit:3,round:1,bites:Array(count).fill(0),eliminated:Array(count).fill(false),roundScores:Array(count).fill(null),standing:null,leader:null,lastVisit:null,winner:null};
}
export function sharkVisit(s,p,score){
 if(s.winner!=null||s.eliminated[p]||!Number.isInteger(score)||score<0||score>180)throw Error('Invalid Shark Tank visit');
 const previous=s.standing,failed=previous!==null&&score<=previous;
 s.roundScores[p]=score;s.lastVisit={player:p,score,previous,failed};
 if(failed){s.bites[p]++;s.eliminated[p]=s.bites[p]>=s.strikeLimit;s.standing=null;s.leader=null;s.round++;s.roundScores.fill(null);}
 else{s.standing=score;s.leader=p;}
 const survivors=s.eliminated.map((out,i)=>out?-1:i).filter(i=>i>=0),winner=survivors.length===1?survivors[0]:null;
 s.winner=winner;
 let next=p;if(winner===null)for(let step=1;step<=s.bites.length;step++){const i=(p+step)%s.bites.length;if(!s.eliminated[i]){next=i;break;}}
 return {failed,winner,next};
}
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderSharkTank(g){
 const s=g.sharkTank,active=g.currentPlayer,last=s.lastVisit;
 return `<section class="shark-target" aria-live="polite"><span>${s.winner!=null?'WINNER':s.standing===null?'SET THE TARGET':'BEAT THE TARGET'}</span><strong>${s.winner!=null?'✓':s.standing===null?'—':s.standing}</strong><span>${s.winner!=null?escape(g.players[s.winner]?.name):s.standing===null?'Open visit':escape(g.players[s.leader]?.name)+' set the score'} · Challenge ${s.round}</span><small>${last?escape(g.players[last.player]?.name)+' · '+last.score+(last.failed?' · STRIKE':''):'Bulls score 0'}</small></section><div class="shark-grid" data-shark-count="${g.players.length}">${g.players.map((p,i)=>`<section class="shark-player ${s.winner==null&&i===active&&!s.eliminated[i]?'throwing':''} ${s.eliminated[i]?'out':''}" data-shark-player="${i}"><b>${escape(p.name)}</b><span class="shark-strikes" aria-label="${s.bites[i]} of ${s.strikeLimit} strikes">${Array.from({length:s.strikeLimit},(_,j)=>`<i class="${j<s.bites[i]?'hit':''}">${j<s.bites[i]?'×':'·'}</i>`).join('')}</span><small>${s.eliminated[i]?'OUT':s.winner===i?'WINNER':i===active?'THROWING':i===s.leader?'LEADING':'WAITING'}</small></section>`).join('')}</div>`;
}
