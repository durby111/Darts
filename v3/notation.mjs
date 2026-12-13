// Display only. Don't reconstruct a turn from the score or the last dart.
const marksOn=(darts,target)=>darts.reduce((sum,d)=>sum+(d.target===target?d.multiplier:0),0)

export function closedTogether(game,side,target,member){
 const player=game.players[side]
 if(!game.teamCricket){
  const cell=player.cricketData[target]
  if(cell.closed)return cell.closedInOneTurn===true&&!(cell.marksBeforeClose>0)
  return cell.marks===0&&side===game.currentPlayer&&marksOn(game.pendingDarts,target)>=3
 }
 const team=game.teams[side],base=game.teamCricket.memberMarks[side][member][target]
 if(base===0)return side===game.currentPlayer&&team.rotationIndex%team.members.length===member&&marksOn(game.pendingDarts,target)>=3
 if(base!==3)return false
 // Team Cricket/400 records actual hits per member. Use only a complete history
 // and the FIRST turn contributing marks, so later scoring triples can't change it.
 const history=player.history,names=team.members.map(p=>p.name)
 if(!Array.isArray(history)||player.throws!==history.length||new Set(names).size!==names.length)return false
 for(const turn of history){
  if(!turn?.thrower||!names.includes(turn.thrower)||!Array.isArray(turn.hits))return false
  if(turn.thrower!==names[member])continue
  if(turn.hits.some(d=>!d?.target||![1,2,3].includes(d.multiplier)))return false
  const contribution=marksOn(turn.hits,target)
  if(contribution)return contribution>=3
 }
 return false
}
