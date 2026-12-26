import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
for (const path of ['../v2/dev/js/game121-modes.mjs','../v3/game121-modes.mjs','../v4/js/game121-modes.mjs']) {
 const s=readFileSync(new URL(path,import.meta.url),'utf8');
 const {actual121StartFor:actual,reached121StartFor:high,display121DartsLeft:left,render121LegResults:results,challenge121Title:title,apply121Outcome:next}=await import('data:text/javascript;base64,'+Buffer.from(s).toString('base64'));
 const players=[{name:'A <&"X>',history:[0,120]},{name:'B',history:[0]}];
 for (const mode of ['vs','split','highscore']) {
  const x={mode,currentLeg:1,dartsPerLeg:12,dartsThrown:0,startingScore:121,highestStart:121,legResults:[]};
  for (let i=0;i<2;i++){
   const starts=players.map((_,j)=>actual(x,j));
   x.legResults.push({winner:0,startingScore:starts[0],startingScores:starts,checkout:starts[0]});
   next(x,2,0);
   if(i===0)x.currentLeg++;
  }
  assert.equal(actual(x,0),mode==='highscore'?128:126);
  assert.equal(high(x,0),mode==='highscore'?128:126);
  assert.equal(high(x,1),mode==='vs'?126:121);
  assert.match(results(x,players),/A &lt;&amp;&quot;X&gt; won/);
  assert.match(results(x,players),/data-121-wins>2<\/td><td data-121-losses>0<\/td>/);
  assert.match(results(x,players),/data-121-wins>0<\/td><td data-121-losses>2<\/td>/);
 }
 const x={mode:'vs',currentLeg:1,dartsPerLeg:12,dartsThrown:9,startingScore:121,legResults:[]};
 assert.equal(left({game121:x,players,currentPlayer:1},2),7); // side B used one visit + two live darts
 assert.equal(left({game121:x,players,currentPlayer:0},1),5); // side A used two visits + one live dart
 assert.equal(title(x,players),'No checkout winners');
 x.legResults.push({winner:-1,startingScore:121});
 assert.equal(title(x,players),'No checkout winners');
 assert.match(results(x,players),/No checkout/);
 const coop={...x,cooperativeTeam:true,legResults:[{winner:0,startingScore:121,checkout:32,checkoutThrower:'Alice <&>'}]};
 assert.match(results(coop,[{name:'Alice & Bob'}]),/Checked out by Alice &lt;&amp;&gt;/);
 assert.match(results(coop,[{name:'Alice & Bob'}]),/outcomes belong to the shared team/);
 assert.match(title(coop,[{name:'Alice & Bob'}]),/1 team win/);
 console.log('PASS',path,'actual final start, peak, escaped names, committed + pending side count, no winner, co-op checkout');
}
