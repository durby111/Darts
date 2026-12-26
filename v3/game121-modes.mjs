/* Legacy 121 VS keeps a shared start. Independent modes track each side's
   target separately; a leg winner ends that leg as in VS. */
export const MODES121 = [['vs','121 VS'],['split','121 Split'],['highscore','121 HighScore']];
export function mode121(value) {
    const mode=typeof value==='object'&&value?value.mode:value;
    return MODES121.some(([key])=>key===mode)?mode:'vs';
}
export const label121=value=>value?.cooperativeTeam?'121 Co-op':MODES121.find(([key])=>key===mode121(value))[1];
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
        if(winner>=0)state.startingScore=before[0]+5;
        else if(!state.soloMode)state.startingScore=Math.max(121,before[0]-(state.legLossPenalty||1));
        return before.map(()=>state.startingScore);
    }
    const increase=mode==='highscore'?7:5, penalty=mode==='highscore'?4:state.legLossPenalty||1;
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
export function render121Readout(game,pending=0) {
    const state=game.game121,left=display121DartsLeft(game,pending),shared=mode121(state)==='vs';
    const sides=shared?[game.currentPlayer]:game.players.map((_,i)=>i);
    return `<div class="g121-left${left<=3?' is-low':''}"><strong data-121-darts-left>${left}</strong><span>Darts left</span></div>
      <div class="g121-targets">${sides.map(i=>`<div class="g121-side${i===game.currentPlayer?' is-active':''}" data-121-side="${i}">
      ${shared?'':`<span class="g121-name">${escape121(game.players[i].name)}</span>`}
      <div class="g121-values"><span><small>Leg start</small><strong data-121-start>${escape121(actual121StartFor(state,i))}</strong></span>
      <span><small>Highest start</small><strong data-121-high>${escape121(reached121StartFor(state,i))}</strong></span></div></div>`).join('')}</div>`;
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
export function render121LegResults(state,players) {
    const legs=Array.isArray(state.legResults)?state.legResults:[],valid=leg=>leg?.winner===-1||Number.isInteger(leg?.winner)&&leg.winner>=0&&leg.winner<players.length;
    const known=legs.filter(valid);
    const rows=players.map((p,i)=>{
        const wins=known.filter(leg=>leg.winner===i).length;
        return `<tr data-121-result-side="${i}"><th scope="row">${escape121(p.name)}</th><td data-121-wins>${wins}</td><td data-121-losses>${known.length-wins}</td><td>${escape121(reached121StartFor(state,i))}</td></tr>`;
    }).join('');
    return `<section class="g121-results" aria-label="Challenge results">
      <h3>Win / loss summary</h3>
      <table><thead><tr><th scope="col">${state.cooperativeTeam?'Team':'Player / side'}</th><th scope="col">Wins</th><th scope="col">Losses</th><th scope="col">Highest start</th></tr></thead>
      <tbody>${rows}</tbody></table>
      <p class="g121-note">Completed legs only. A leg counts as a loss for a side if it didn't win.${state.cooperativeTeam?' Co-op outcomes belong to the shared team, not the individual throwers.':''}</p>
      <h3>Leg by leg · ${legs.length} completed</h3>
      ${legs.length?`<ol class="g121-legs">${legs.map((leg,i)=>{
          const starts=players.map((p,j)=>recorded121Start(state,leg,j));
          const startLabel=mode121(state)==='vs'?escape121(starts[0]):starts.map((n,j)=>`${escape121(players[j].name)}: ${escape121(n)}`).join(' · ');
          return `<li data-121-leg="${i+1}"><div><b>Leg ${i+1}</b><strong>${!valid(leg)?'Outcome not recorded':leg.winner===-1?'No checkout':escape121(players[leg.winner].name)+' won'}</strong></div><small>Start: ${startLabel}${leg?.winner>=0&&Number.isFinite(leg.checkout)?` · Checkout: ${leg.checkout}`:''}${state.cooperativeTeam&&leg?.winner===0&&leg.checkoutThrower?` · Checked out by ${escape121(leg.checkoutThrower)}`:''}</small></li>`;
      }).join('')}</ol>`:'<p>No completed legs recorded.</p>'}
      </section>`;
}
