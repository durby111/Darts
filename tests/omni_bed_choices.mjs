import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const paths=['../js/omni/omni-minnesota.js','../v2/dev/js/omni/omni-minnesota.js','../v3/omni/omni-minnesota.js','../v4/js/omni/omni-minnesota.js'];
for(const path of paths){
 const source=readFileSync(new URL(path,import.meta.url),'utf8');
 const {buildTurn,DEFAULT_SETTINGS,choices,needsChoice,pickBed,addDart}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const targets=['15','16','17','18','19','20','Bull','Triples','Doubles','Bed'];
 const ctx=(own,open,points=true)=>({targets,marks:Object.fromEntries(targets.map(t=>[t,own[t]??3])),opponentOpen:Object.fromEntries(targets.map(t=>[t,open.includes(t)])),points,thrower:null});
 const shots=(n=18,m=1)=>Array.from({length:3},()=>({omni:{n,m}}));
 const forced=(c,settings=DEFAULT_SETTINGS,ds=shots())=>{
   const result=buildTurn(ds,c,settings);
   assert.equal(result.length,1);assert.equal(result[0].target,'Bed');
   assert.equal(result[0].omni.darts.length,3);assert.equal(needsChoice(result),false);assert.deepEqual(choices(result),[]);
   assert.deepEqual(buildTurn(result,c,settings),result);
   assert.equal(pickBed(result,'numbers',c,settings)[0].target,'Bed');
   return result[0];
 };
 for(const bed of ['ask','bed','numbers']){
   const settings={...DEFAULT_SETTINGS,bed};
   // Mike's scenario: both players closed 18, Bed still open.
   forced(ctx({Bed:1},[]),settings);
   assert.equal(forced(ctx({},['Bed']),settings).specialScore,54);
   forced(ctx({Bed:1},['18'],false),settings);
   forced(ctx({Bed:1},[]),settings,shots(18,3));
 }
 for(const c of [ctx({18:2,Bed:1},[]),ctx({Bed:1},['18']),ctx({Triples:1,Bed:1},[])]){
   const m=c.marks.Triples===1?3:1;
   const result=buildTurn(shots(18,m),c);
   assert.equal(needsChoice(result),true);assert.equal(choices(result)[0].options.length,2);
   assert.equal(pickBed(result,'bed',c,DEFAULT_SETTINGS)[0].target,'Bed');
   const numbers=pickBed(result,'numbers',c,DEFAULT_SETTINGS);
   assert.equal(numbers.length,3);assert.ok(numbers.every(d=>d.target!=='Bed'));
 }
 const closed=buildTurn(shots(),ctx({},[]));
 assert.equal(closed.length,3);assert.equal(needsChoice(closed),false);assert.deepEqual(choices(closed),[]);
 const mixed=buildTurn([ {omni:{n:18,m:1}}, {omni:{n:18,m:2}}, {omni:{n:18,m:3}} ],ctx({Bed:1},[]));
 assert.equal(mixed.length,3);assert.deepEqual(choices(mixed),[]);
 const mixedForced=forced(ctx({Bed:1},[]),{...DEFAULT_SETTINGS,bedRule:'number'},[{omni:{n:18,m:1}},{omni:{n:18,m:2}},{omni:{n:18,m:3}}]);
 assert.equal(mixedForced.omni.darts.length,3);
 const c=ctx({Bed:1},[]);let pending=[];
 for(let i=0;i<3;i++)pending=addDart(pending,{n:18,m:1},c,DEFAULT_SETTINGS);
 assert.equal(pending[0].target,'Bed');
 console.log('PASS',path,'forced Bed, closed Bed, legitimate choice, no-score/mixed-ring and sequential darts');
}
