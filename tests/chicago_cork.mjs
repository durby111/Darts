import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
for(const path of ['../js/omni/omni-cork.js','../v2/dev/js/omni/omni-cork.js','../v3/omni/omni-cork.js','../v4/js/omni/omni-cork.js']){
 const source=readFileSync(new URL(path,import.meta.url),'utf8');
 const {corkReading:r,corkLeaders:leaders}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const raw=(rho,theta=0)=>({coordinate_rho:rho,coordinate_theta:theta,fieldHit:20});
 assert.deepEqual(r(raw(0)),{x:0,y:-0,distance:0,source:'Omni'});
 assert.equal(r(raw(17.29)).distance,17.3);
 assert.ok(Math.abs(r(raw(20,Math.PI/2)).y+20)<.001);
 assert.equal(r(raw(226)),null);
 for(const bad of [undefined,null,'',false,-1,'NaN',Infinity])assert.equal(r(raw(bad)),null);
 assert.equal(r({...raw(10),isBounceout:true}),null);
 assert.equal(r({...raw(10),has_exception:true}),null);
 assert.equal(r({fieldHit:20}),null);
 assert.deepEqual(leaders([r(raw(20)),r(raw(6))],[0,1]),[1]);
 assert.deepEqual(leaders([r(raw(5.04)),r(raw(5.01))],[0,1]),[0,1]);
 assert.deepEqual(leaders([r(raw(20)),null],[0,1]),[]);
 assert.deepEqual(leaders([r(raw(1)),r(raw(40)),r(raw(30))],[1,2]),[2]);
 console.log('PASS',path,'distance, invalid data, ties, participant subset');
}
