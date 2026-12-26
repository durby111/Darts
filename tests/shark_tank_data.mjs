import assert from 'node:assert/strict';
for(const location of ['../v2/dev/js/shark-tank.mjs','../v3/shark-tank.mjs','../v4/js/shark-tank.mjs']){
 const {initSharkTank,sharkVisit,isEscalatingShark}=await import(location);
 assert.equal(isEscalatingShark({round:1,bites:[0,0]}),false);
 const two=initSharkTank(2);assert.equal(two.strikeLimit,3);
 assert.equal(sharkVisit(two,0,21).next,1);
 assert.equal(sharkVisit(two,1,22).next,0);
 assert.equal(sharkVisit(two,0,22).failed,true);
 assert.deepEqual(two.bites,[1,0]);assert.equal(two.standing,null);
 for(let i=0;i<2;i++){sharkVisit(two,1,180);sharkVisit(two,0,180);}
 assert.equal(two.winner,1);assert.throws(()=>sharkVisit(two,1,10));
 const eight=initSharkTank(8,6);
 for(let i=0;i<8;i++)assert.equal(sharkVisit(eight,i,21+i).next,(i+1)%8);
 assert.equal(sharkVisit(eight,0,28).next,1);
 for(let i=0;i<5;i++){for(let j=1;j<8;j++)sharkVisit(eight,j,20+j);sharkVisit(eight,0,20);}
 assert.equal(eight.bites[0],6);assert.equal(eight.eliminated[0],true);assert.equal(eight.winner,null);
 for(let j=1;j<=7;j++)assert.equal(sharkVisit(eight,j,30+j).next,j===7?1:j+1);
 console.log('PASS',location);
}
