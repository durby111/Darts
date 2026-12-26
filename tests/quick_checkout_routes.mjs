import fs from 'node:fs';
import assert from 'node:assert/strict';
const files=['js/x01.js','v2/dev/js/x01.js','v3/app.mjs','v4/js/x01.js'];
// Independent exhaustive sets for exactly 1, 2, or 3 darts. Misses may
// appear before but never as the final dart; final double in double-out.
const ordinary=new Set([0,25,50]);const doubles=new Set([50]);
for(let i=1;i<=20;i++){ordinary.add(i);ordinary.add(2*i);ordinary.add(3*i);doubles.add(2*i)}
let cases=0;
for(const file of files){
 const source=fs.readFileSync(file,'utf8');
 const block=source.slice(source.indexOf('const checkoutSegments = ['),source.indexOf('function quickCheckoutOptions'));
 const options=new Function(block+'\nreturn checkoutOptions')();
 for(const open of [true,false]){
  const finals=open?[...ordinary].filter(n=>n>0):[...doubles];
  let prefix=new Set([0]);
  const sets=[];
  for(let count=1;count<=3;count++){
   sets.push(new Set([...prefix].flatMap(a=>finals.map(b=>a+b))));
   prefix=new Set([...prefix].flatMap(a=>[...ordinary].map(b=>a+b)));
  }
  for(let score=0;score<=181;score++){
   const actual=options(score,open);
   const expected=[1,2,3].filter(n=>sets[n-1].has(score));
   assert.deepEqual(actual.map(o=>o.count),expected,{file,score,open});
   for(const {count,route} of actual){
    let value=label=>label==='Miss'?0:label==='Bull'?50:label==='25'?25:parseInt(label.slice(1))*({S:1,D:2,T:3}[label[0]]);
    assert.equal(route.length,count);
    assert.equal(route.reduce((a,l)=>a+value(l),0),score);
    assert.ok(open||route.at(-1)==='Bull'||route.at(-1).startsWith('D'));
   }
   cases++;
  }
 }
}
console.log('PASS',cases,'score/rule/version combinations');
