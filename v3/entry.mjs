import {matchFormat,recordResult,canCorrect} from './bracket.mjs?v=5'
import {layout} from './diagram.mjs?v=5'

// Chicago games may be chosen in any order. Other formats play successive legs.
export const series=f=>f.gameType==='chicago'?['cricket','301','501']:Array(f.bestOf).fill(f.gameType)
export function tally(f,picks){
 const games=series(f),need=Math.floor(f.bestOf/2)+1
 const score={A:0,B:0},played=new Set()
 let winner=null
 for(const {index,side} of picks){
  if(winner||!Number.isInteger(index)||index<0||index>=games.length||played.has(index)||
     (f.gameType!=='chicago'&&index!==played.size)||!['A','B'].includes(side))throw Error('Review the game winners.')
  played.add(index)
  if(++score[side]===need)winner=side
 }
 return {games,score,need,winner}
}

export function preview(t,sessions,draft){
 const {event,revision,code,correct,picks,forfeit}=draft
 const m=t.matches.find(x=>x.code===code)
 if(!m||t.id!==event||revision!==t.revision||(!correct?m.status!=='ready':!canCorrect(t,m)))
  throw Error('The match has changed. Close this window and check the draw.')
 const active=sessions.map(s=>s.g.event).filter(e=>e?.id===t.id)
 if(active.some(e=>e.code===code))throw Error('Resume the live match to finish it.')
 const affected=new Set([code])
 if(correct)for(const other of t.matches){
  if([other.sourceA,other.sourceB].some(s=>affected.has(s?.matchCode)))affected.add(other.code)
  if(affected.has(other.code)&&active.some(e=>e.code===other.code))throw Error(other.code+' is in progress. This result is locked.')
 }
 const f=matchFormat(t,m)
 const {winner,games,score}=tally(f,picks)
 if(forfeit&&(!['A','B'].includes(forfeit)||picks.length))throw Error('Choose the winning team for the forfeit.')
 if(!forfeit&&!winner)throw Error('Finish choosing game winners first.')
 const winnerId=m['team'+(forfeit||winner)],loserId=m.teamA===winnerId?m.teamB:m.teamA
 const next=recordResult(t,code,forfeit?{winnerId,forfeit:true}:{winnerId,scoreA:score.A,scoreB:score.B})
 for(const e of active){
  const live=next.matches.find(x=>x.id===e.code)
  if(!live||live.status!=='ready'||live.teamA!==e.teams[0]||live.teamB!==e.teams[1])throw Error('A dependent match is active. No data changed.')
 }
 const result=next.matches.find(x=>x.code===code)
 result.offApp=picks.map(({side,index})=>({game:games[index],index,winnerId:m['team'+side]}))
 // Follow any automatic byes to the next game displayed on the sheet.
 const draw=layout(next.matches)
 function route(outcome){
  return draw.nodes.find(n=>n.m.status!=='void'&&[n.a,n.b].some(p=>p.s?.matchCode===code&&p.s.outcome===outcome))?.m.code
 }
 return {next,winnerId,loserId,winTo:route('winner'),lossTo:route('loser')}
}
