import {game,saveGameState,saveActiveGame,undoLastAction,redoLastAction} from './state.js';
import {updatePlayerHeaders,updateRoundBadge,showWinner} from './ui.js';
import {addDashDart,decodeDashHit,finishDashVisit,nextDashTarget,renderDash} from './dash.mjs';
const el=id=>document.getElementById(id);
export function updateDashDisplay(){
 el('dashMain').innerHTML=renderDash(game);
 game.players.forEach((p,i)=>{el(['homeScore','awayScore','player3Score','player4Score'][i]).textContent=p.score+' / 11'});
 ['homeMPR','homeMPR2','awayMPR','awayMPR2','player3MPR','player4MPR'].forEach(id=>{if(el(id))el(id).style.display='none'});
 el('dashDarts').textContent=(3-game.pendingDarts.length)+' darts left · '+(game.pendingDarts.map(d=>d.label).join(' · ')||'Ready');
 const t=nextDashTarget(game),full=game.pendingDarts.length>=3||!t||game.dash.winner!=null;
 el('dashHit').textContent=t?'Hit '+t.label:'Finish';el('dashHit').disabled=el('dashMiss').disabled=full;
 el('dashEnter').disabled=!game.pendingDarts.length||game.dash.winner!=null;el('dashUndo').disabled=!game.undoHistory.length;el('dashRedo').disabled=!game.redoHistory.length;
 updatePlayerHeaders();updateRoundBadge();
 if(game.dash.winner!=null&&getComputedStyle(el('winnerModal')).display==='none'){
   const w=game.dash.winner;showWinner(game.players[w].name,false,false,w,false)
 }
}
function enterDart(hit){
 if(!nextDashTarget(game)||game.pendingDarts.length>=3||game.dash.winner!=null)return 'over';
 saveGameState();addDashDart(game,hit);saveActiveGame();updateDashDisplay();
 if(!nextDashTarget(game))return 'finish';
}
export function omniDashDart({n,m,dashRaw}){return enterDart(decodeDashHit({n,m},dashRaw))}
export function commitDash(){
 if(!game.pendingDarts.length||game.dash.winner!=null)return;
 document.dispatchEvent(new CustomEvent('blakeoutTurnEntered'));saveGameState();const winner=finishDashVisit(game);saveActiveGame();
 if(winner!=null)showWinner(game.players[winner].name,false,false,winner);
 updateDashDisplay();
}
export function initDashControls(){
 el('dashHit').addEventListener('click',()=>enterDart(nextDashTarget(game)));el('dashMiss').addEventListener('click',()=>enterDart({miss:true,label:'Wrong segment / miss'}));
 el('dashEnter').addEventListener('click',commitDash);el('dashUndo').addEventListener('click',()=>undoLastAction(updateDashDisplay));el('dashRedo').addEventListener('click',()=>redoLastAction(updateDashDisplay));
}
