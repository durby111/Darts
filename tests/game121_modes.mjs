import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
for(const path of ['../js/game121-modes.mjs','../v2/dev/js/game121-modes.mjs','../v3/game121-modes.mjs','../v4/js/game121-modes.mjs']){
 const source=readFileSync(new URL(path,import.meta.url),'utf8');
 const {apply121Outcome:next,start121For:start,highest121For:best}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 for(const [mode,one,two,loss] of [['vs',[126,126],[131,131],[130,130]],['split',[126,121],[125,126],[124,125]],['highscore',[128,117],[124,124],[120,120]]]){
  const state={mode,startingScore:121,highestStart:121,legLossPenalty:1};
  assert.deepEqual(next(state,2,0),one);
  assert.equal(start(state,0),one[0]);assert.equal(start(state,1),one[1]);
  assert.deepEqual(next(state,2,1),two);
  assert.deepEqual(next(state,2,-1),loss);
  if(mode!=='vs')assert.ok(best(state,0)>=one[0]&&best(state,1)>=two[1]);
 }
 const h={mode:'highscore',startingScore:121};assert.deepEqual(next(h,3,-1),[117,117,117]);assert.deepEqual(next(h,3,2),[113,113,124]);
 for(let i=0;i<40;i++)next(h,3,-1);
 assert.deepEqual(h.playerStarts,[2,2,2]);
 const old={startingScore:125,soloMode:true};assert.deepEqual(next(old,2,-1),[125,125]);
 console.log('PASS',path,'VS legacy, Split, HighScore, three players and legal floor');
}
