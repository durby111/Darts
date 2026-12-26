import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const paths=['../js/omni/omni-cricket-sound.js','../v2/dev/js/omni/omni-cricket-sound.js','../v3/omni/omni-cricket-sound.js','../v4/js/omni/omni-cricket-sound.js'];
for(const path of paths){
 const source=readFileSync(new URL(path,import.meta.url),'utf8');
 const {cricketDartUseful:good}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const d=(target='18',multiplier=1)=>({target,multiplier});
 const make=(own,opp,pending=[d()],points=true,target='18')=>({currentPlayer:0,players:[own,opp].map(marks=>({cricketData:{[target]:{marks,maxMarks:3,closed:marks>=3}}})),pendingDarts:pending,cricketPoints:points});
 assert.equal(good(make(3,3)),false);
 assert.equal(good(make(3,2)),true);
 assert.equal(good(make(1,3)),true);
 assert.equal(good(make(3,2,[d()],false)),false);
 assert.equal(good(make(2,3,[d(),d()])),false);
 assert.equal(good(make(1,3,[d(),d()])),true);
 assert.equal(good(make(2,3,[d('18',3)])),true);
 assert.equal(good(make(3,2,[d()],true,'18')),true);
 assert.equal(good({...make(3,2),minnesotaPlaces:{order:[1]}}),false);
 assert.equal(good(make(1,2,[{target:'Bed',multiplier:1}],true,'Bed')),true);
 assert.equal(good(make(3,2,[{target:'Bed',multiplier:1,specialScore:54}],true,'Bed')),true);
 assert.equal(good(make(3,3,[{target:'Bed',multiplier:1,specialScore:54}],true,'Bed')),false);
 const team=(own,partner,opp1,opp2,score=0,pending=[d()])=>({teamCricket:{memberMarks:[[{'18':own},{'18':partner}],[{'18':opp1},{'18':opp2}]],spreadLimit:400},currentPlayer:0,teams:[{rotationIndex:0,members:['A','B']}],players:[{score},{score:0}],pendingDarts:pending});
 assert.equal(good(team(3,3,3,3)),false);
 assert.equal(good(team(2,0,3,3)),true);
 assert.equal(good(team(3,0,1,3)),false);
 assert.equal(good(team(3,3,1,3)),true);
 assert.equal(good(team(3,3,1,3,400)),false);
 assert.equal(good(team(3,3,1,3,390,[d(),d()])),false);
 console.log('PASS',path,'18 eligibility cases');
}
