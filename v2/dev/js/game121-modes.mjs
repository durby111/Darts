/* Legacy 121 VS keeps a shared start. Independent modes track each side's
   target separately; a leg winner ends that leg as in VS. */
export const MODES121 = [['vs','121 VS'],['split','121 Split'],['highscore','121 HighScore']];
export function mode121(value) {
    const mode=typeof value==='object'&&value?value.mode:value;
    return MODES121.some(([key])=>key===mode)?mode:'vs';
}
export const label121=value=>MODES121.find(([key])=>key===mode121(value))[1];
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
