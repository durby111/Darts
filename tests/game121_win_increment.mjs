import assert from 'node:assert/strict';
for(const path of ['../v2/dev/js/game121-modes.mjs','../v3/game121-modes.mjs','../v4/js/game121-modes.mjs']){
 const {apply121Outcome:next,win121Increment:inc,win121ConfigValue:value}=await import(path);
 for(const mode of ['vs','split','highscore']){
  assert.equal(inc({mode}),mode==='highscore'?7:5);
  for(const invalid of ['default',undefined,null,0,21,1.5,true,'bad'])assert.equal(inc({mode,legWinIncrement:invalid}),mode==='highscore'?7:5);
  const state={mode,startingScore:121,legWinIncrement:8,legLossPenalty:1};
  assert.deepEqual(next(state,2,0),mode==='vs'?[129,129]:mode==='split'?[129,121]:[129,117]);
  assert.deepEqual(next(state,2,-1),mode==='vs'?[128,128]:mode==='split'?[128,121]:[125,113]);
 }
 assert.equal(value('8'),'8'); assert.equal(value('8x'),'default');
 const coop={mode:'vs',soloMode:true,cooperativeTeam:true,startingScore:121,legWinIncrement:8};
 assert.deepEqual(next(coop,1,0),[129]);assert.deepEqual(next(coop,1,-1),[129]);
 console.log('PASS',path,'legacy defaults, bounded values, custom increments, loss unchanged');
}
