/* Legacy 121 Duel keeps a shared start. Independent modes track each side's
   target separately; a leg winner ends that leg as in VS. */
export const MODES121 = [['vs','121 Duel'],['split','121 Split'],['highscore','121 HighScore']];
export function mode121(value) {
    const mode=typeof value==='object'&&value?value.mode:value;
    return MODES121.some(([key])=>key===mode)?mode:'vs';
}
export const label121=value=>value?.cooperativeTeam?'121 Co-op':MODES121.find(([key])=>key===mode121(value))[1];
// Custom positive checkout increment; legacy saves use the format default.
export const WIN121_INCREMENTS=Object.freeze([1,2,3,4,5,6,7,8,9,10,12,15,20]);
export const default121WinIncrement=mode=>mode121(mode)==='highscore'?7:5;
export function win121ConfigValue(value) {
    return (typeof value==='number'||typeof value==='string')&&WIN121_INCREMENTS.includes(Number(value))?String(Number(value)):'default';
}
export function win121Increment(state) {
    const selected=win121ConfigValue(state?.legWinIncrement);
    return selected==='default'?default121WinIncrement(state):Number(selected);
}
export function start121For(state,index) {
    return mode121(state)==='vs'?(state.startingScore??121):(state.playerStarts?.[index]??121);
}
export function highest121For(state,index) {
    return mode121(state)==='vs'?(state.highestStart??state.startingScore??121):(state.highestStarts?.[index]??start121For(state,index));
}
export function apply121Outcome(state, sideCount, winner) {
    const mode=mode121(state);
    const before=Array.from({length:sideCount},(_,i)=>start121For(state,i));
    if(mode==='vs') {
        state.highestStart=Math.max(state.highestStart||before[0],before[0]);
        if(winner>=0)state.startingScore=before[0]+win121Increment(state);
        else if(!state.soloMode)state.startingScore=Math.max(121,before[0]-(state.legLossPenalty||1));
        return before.map(()=>state.startingScore);
    }
    const increase=win121Increment(state), penalty=mode==='highscore'?4:state.legLossPenalty||1;
    // Split retains the original 121 floor. HighScore subtracts four
    // below 121, stopping at a legal double-out (2).
    const floor=mode==='highscore'?2:121;
    const after=before.map((n,i)=>i===winner?n+increase:Math.max(floor,n-penalty));
    state.highestStarts=before.map((n,i)=>Math.max(highest121For(state,i),n,after[i]));
    state.playerStarts=after;
    state.startingScore=Math.max(...after); // legacy summary consumers
    state.highestStart=Math.max(...state.highestStarts);
    return after;
}

// Presentation values only: the scorer's existing visit budget and outcome
// transitions remain authoritative. Never count a next target that was merely
// calculated after the last completed leg.
function recorded121Start(state,leg,index) {
    if (!leg) return null;
    const n=mode121(state)==='vs'?leg.startingScore:leg.startingScores?.[index];
    return Number.isFinite(n)?n:null;
}
export function actual121StartFor(state,index) {
    const completed=state.legResults?.[state.currentLeg-1];
    return completed?recorded121Start(state,completed,index):start121For(state,index);
}
export function reached121StartFor(state,index) {
    const starts=(state.legResults||[]).map(leg=>recorded121Start(state,leg,index));
    starts.push(actual121StartFor(state,index));
    const known=starts.filter(Number.isFinite);
    return known.length?Math.max(...known):null;
}
export function display121DartsLeft(game,pending=0) {
    const state=game.game121,players=game.players,side=game.currentPlayer;
    const usedVisits=state.dartsThrown/3,history=players.map(p=>Array.isArray(p.history)?p.history.length:null);
    // History is scoped to the current leg. If an older save does not have
    // a complete history, use the established cyclic-turn budget instead.
    const committed=history.every(Number.isInteger)&&history.reduce((a,n)=>a+n,0)===usedVisits
        ?history[side]*3:Math.floor(usedVisits/Math.max(1,players.length))*3;
    return Math.max(0,state.dartsPerLeg-committed-Math.max(0,Math.min(3,pending)));
}
const escape121=value=>String(value??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Legs left includes the one currently being played. Use completed-leg
// records as well as the current index so a final checkout reads zero.
export function display121LegsLeft(state) {
    const total=state.totalLegs;
    if (total==='infinite'||total===Infinity||total===null||total===undefined) return Infinity;
    const count=Number(total);
    if (!Number.isFinite(count)) return Infinity;
    const completed=Math.max(0,(Number(state.currentLeg)||1)-1,state.legResults?.length||0);
    return Math.max(0,count-completed);
}
// Co-op is one scoring side. These visual slots are named throwers.
export function cooperative121Members(game) {
    return game.game121?.cooperativeTeam && game.teams?.[0]?.members?.length===2
        ?game.teams[0].members:null;
}
export function display121ActiveSide(game) {
    const members=cooperative121Members(game);
    return members?(game.teams[0].rotationIndex||0)%members.length:game.currentPlayer;
}
export function checkout121ByMember(state,members) {
    const counts=members.map(()=>0);
    let unattributed=0;
    const normalize=value=>String(value??'').trim().toLowerCase();
    for (const leg of state.legResults||[]) {
        if (leg?.winner!==0) continue;
        const matches=members.map((member,i)=>({member,i})).filter(({member})=>{
            if(leg.checkoutThrowerId!==undefined&&leg.checkoutThrowerId!==null&&leg.checkoutThrowerId!=='')
                return member.id===leg.checkoutThrowerId;
            return !!normalize(leg.checkoutThrower)&&normalize(member.name)===normalize(leg.checkoutThrower);
        });
        if(matches.length===1) counts[matches[0].i]++;
        else unattributed++;
    }
    return {counts,unattributed};
}
// Co-op visit stats are local to this game and survive undo/resume via game state.
export function record121MemberVisit(game,points,darts=3) {
    const members=cooperative121Members(game);
    if(!members) return;
    const state=game.game121,i=display121ActiveSide(game);
    if(!state.memberVisitStats) {
        state.memberVisitStats={partial:!!(state.legResults?.length||state.dartsThrown),members:members.map(()=>({points:0,darts:0}))};
    }
    const row=state.memberVisitStats.members[i];
    if(!row)return;
    row.points+=Math.max(0,Number(points)||0);
    row.darts+=Number.isInteger(darts)&&darts>=1&&darts<=3?darts:3;
}
export function average121Member(state,i) {
    const row=state.memberVisitStats?.members?.[i];
    return row?.darts?(3*row.points/row.darts).toFixed(1):'—';
}
export function checkout121High(state,member=null,members=null) {
    const legs=(state.legResults||[]).filter(l=>l?.winner===0&&Number.isFinite(l.checkout)&&l.checkout>0);
    if(!member) return legs.length?Math.max(...legs.map(l=>l.checkout)):null;
    const normalized=v=>String(v??'').trim().toLowerCase();
    const known=legs.filter(l=>{
        if(l.checkoutThrowerId!=null&&l.checkoutThrowerId!=='')return member.id===l.checkoutThrowerId;
        const name=normalized(l.checkoutThrower);
        return !!name&&normalized(member.name)===name&&members.filter(m=>normalized(m.name)===name).length===1;
    });
    return known.length?Math.max(...known.map(l=>l.checkout)):null;
}
export function render121SideTargets(state,index,active=false,members=null) {
    const finished=display121LegsLeft(state)===0;
    const side=members?0:index;
    const count=members?checkout121ByMember(state,members).counts[index]:state.legsWon?.[side]||0;
    const avg=average121Member(state,index);
    const partial=!!state.memberVisitStats?.partial||(!state.memberVisitStats&&(state.legResults?.length||state.dartsThrown));
    return `<div class="g121-side-meta" data-121-side="${index}">
      <div class="g121-turn-state">${finished?'Finished':active?'Throwing':'Waiting'} <span${members?' data-121-checkouts':''}>${count} ${members?'checkout':'win'}${count===1?'':'s'}</span></div>
      <div class="g121-side-values">${members?`<span${partial?' title="Average recorded since update"':''}><small>3-dart avg${partial?'*':''}</small><b data-121-average>${avg}</b></span><span><small>Highest out</small><b data-121-high-out>${escape121(checkout121High(state,members[index],members))}</b></span>`:`<span><small>Leg start</small><b data-121-start>${escape121(actual121StartFor(state,side))}</b></span>
        <span><small>Highest start</small><b data-121-high>${escape121(reached121StartFor(state,side))}</b></span>`}</div></div>`;
}
export function render121Readout(game,pending=0) {
    const state=game.game121,darts=display121DartsLeft(game,pending),legs=display121LegsLeft(state);
    const label=legs===Infinity?'Unlimited':legs===0?'Complete':legs===1?'Last leg':`Leg ${state.currentLeg} of ${state.totalLegs}`;
    return `<div class="g121-counter g121-darts${darts<=3?' is-low':''}" data-121-active-side="${display121ActiveSide(game)}">
      <span>Darts left</span><strong data-121-darts-left>${legs===0?'0':darts}</strong><small>${cooperative121Members(game)?'Shared budget':'Active side'}</small></div>
      <div class="g121-counter g121-legs-count${legs===1?' is-last':''}"><span>Legs left</span>
      <strong data-121-legs-left aria-label="${legs===Infinity?'Unlimited':legs}">${legs===Infinity?'∞':legs}</strong><small>${escape121(label)}</small></div>${cooperative121Members(game)?`<div class="g121-counter g121-team-out"><span>Highest out</span><strong data-121-team-high-out>${escape121(checkout121High(state))}</strong><small>Team best</small></div>`:''}`;
}
export function challenge121Title(state,players) {
    const legs=state.legResults||[];
    const wins=players.map((_,i)=>legs.filter(leg=>leg?.winner===i).length);
    const top=Math.max(0,...wins);
    if (!top) return 'No checkout winners';
    if (state.cooperativeTeam) return players[0].name+' · '+top+' team win'+(top===1?'':'s');
    const names=players.filter((_,i)=>wins[i]===top).map(p=>p.name);
    return names.join(' & ')+(names.length>1?' · tied':' wins');
}
export function render121LegResults(state,players,members=null) {
    const legs=Array.isArray(state.legResults)?state.legResults:[],valid=leg=>leg?.winner===-1||Number.isInteger(leg?.winner)&&leg.winner>=0&&leg.winner<players.length;
    const known=legs.filter(valid);
    const rows=players.map((p,i)=>{
        const wins=known.filter(leg=>leg.winner===i).length;
        return `<tr data-121-result-side="${i}"><th scope="row">${escape121(p.name)}</th><td data-121-wins>${wins}</td><td data-121-losses>${known.length-wins}</td><td>${escape121(reached121StartFor(state,i))}</td></tr>`;
    }).join('');
    const attribution=state.cooperativeTeam&&Array.isArray(members)&&members.length===2?checkout121ByMember(state,members):null;
    return `<section class="g121-results" aria-label="Challenge results">
      <h3>Win / loss summary</h3>
      <table><thead><tr><th scope="col">${state.cooperativeTeam?'Team':'Player / side'}</th><th scope="col">Wins</th><th scope="col">Losses</th><th scope="col">Highest start</th></tr></thead>
      <tbody>${rows}</tbody></table>
      <p class="g121-note">Completed legs only. A leg counts as a loss for a side if it didn't win.${state.cooperativeTeam?' Co-op outcomes belong to the shared team, not the individual throwers.':''}</p>
      ${attribution?`<h3>Individual checkouts</h3><table><thead><tr><th scope="col">Thrower</th><th scope="col">Checkouts</th><th scope="col">3-dart avg</th><th scope="col">Highest out</th></tr></thead><tbody>${members.map((member,i)=>`<tr><th scope="row">${escape121(member.name)}</th><td data-121-member-checkouts="${i}">${attribution.counts[i]}</td><td>${average121Member(state,i)}</td><td>${escape121(checkout121High(state,member,members))}</td></tr>`).join('')}</tbody></table>${state.memberVisitStats?.partial?'<p class="g121-note">Averages cover visits recorded after the update.</p>':''}${attribution.unattributed?`<p class="g121-note">Unattributed checkouts: ${attribution.unattributed}</p>`:''}`:''}
      <h3>Leg by leg · ${legs.length} completed</h3>
      ${legs.length?`<ol class="g121-legs">${legs.map((leg,i)=>{
          const starts=players.map((p,j)=>recorded121Start(state,leg,j));
          const startLabel=mode121(state)==='vs'?escape121(starts[0]):starts.map((n,j)=>`${escape121(players[j].name)}: ${escape121(n)}`).join(' · ');
          return `<li data-121-leg="${i+1}"><div><b>Leg ${i+1}</b><strong>${!valid(leg)?'Outcome not recorded':leg.winner===-1?'No checkout':escape121(players[leg.winner].name)+' won'}</strong></div><small>Start: ${startLabel}${leg?.winner>=0&&Number.isFinite(leg.checkout)?` · Checkout: ${leg.checkout}`:''}${state.cooperativeTeam&&leg?.winner===0&&leg.checkoutThrower?` · Checked out by ${escape121(leg.checkoutThrower)}`:''}</small></li>`;
      }).join('')}</ol>`:'<p>No completed legs recorded.</p>'}
      </section>`;
}
