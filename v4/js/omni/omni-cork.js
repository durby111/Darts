/* One dart per player to determine the Chicago starter. Cork readings never
   enter the normal scoring engine. The board is drawn to millimeter scale. */
const ORDER = [20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5];
const COLORS = ['#e8d65a','#54d7ff','#ff759e','#a4f396'];
const BOARD_RADIUS = 225.5;
const DISTANCE_PRECISION = 10;
let state = null, dialog = null, connected = false;
const svgNS = 'http://www.w3.org/2000/svg';

function point(r, angle) { return [r*Math.sin(angle), -r*Math.cos(angle)]; }
function wedge(r1,r2,start,end) {
    const [x1,y1]=point(r2,start),[x2,y2]=point(r2,end),[x3,y3]=point(r1,end),[x4,y4]=point(r1,start);
    return `M${x1} ${y1} A${r2} ${r2} 0 0 1 ${x2} ${y2} L${x3} ${y3} A${r1} ${r1} 0 0 0 ${x4} ${y4} Z`;
}
function boardMarkup() {
    return '<svg id="corkBoard" viewBox="-228 -228 456 456" role="img" aria-label="Dartboard showing cork distances"><circle r="225.5" fill="#16191a" stroke="#697a77" stroke-width="1.5"/>'+
        ORDER.map((n,i)=>{
            const mid=i*Math.PI/10,start=mid-Math.PI/20,end=mid+Math.PI/20,[x,y]=point(195,mid);
            const field=i%2?'#e8d9b9':'#292d2d', ring=i%2?'#227a52':'#bf363c';
            return `<path d="${wedge(15.9,170,start,end)}" fill="${field}" stroke="#8f9590" stroke-width=".6"/><path d="${wedge(99.4,107.4,start,end)}" fill="${ring}" stroke="#b9b6a9" stroke-width=".6"/><path d="${wedge(162,170,start,end)}" fill="${ring}" stroke="#b9b6a9" stroke-width=".6"/><text x="${x}" y="${y}" fill="#fff" text-anchor="middle" dominant-baseline="central" font-size="16" font-weight="800">${n}</text>`;
        }).join('')+'<circle r="15.9" fill="#227a52" stroke="#b9b6a9" stroke-width=".7"/><circle r="6.35" fill="#bf363c" stroke="#b9b6a9" stroke-width=".7"/><g id="corkMarkers"></g></svg>';
}
const roundDistance=r=>Math.round(r*DISTANCE_PRECISION)/DISTANCE_PRECISION;
const validCoordinate=v=>typeof v==='number'||(typeof v==='string'&&v.trim()!=='');
export function corkReading(raw) {
    if (!raw || raw.isBounceout || raw.has_exception || !validCoordinate(raw.coordinate_rho) || !validCoordinate(raw.coordinate_theta)) return null;
    const r=Number(raw.coordinate_rho),theta=Number(raw.coordinate_theta);
    if (!Number.isFinite(r)||!Number.isFinite(theta)||r<0||r>BOARD_RADIUS||(!r&&!Number(raw.fieldHit)))return null;
    return {x:r*Math.cos(theta),y:-r*Math.sin(theta),distance:roundDistance(r),source:'Omni'};
}
export function corkLeaders(hits, contenders) {
    if (!contenders.length||contenders.some(i=>!hits[i]))return [];
    const min=Math.min(...contenders.map(i=>hits[i].distance));
    return contenders.filter(i=>hits[i].distance===min);
}
export const corkActive=()=>!!state&&!!dialog?.open;
const el=id=>document.getElementById(id);
const notify=()=>document.dispatchEvent(new CustomEvent('blakeoutCorkState'));
export function setCorkConnection(on) {
    connected=!!on;
    if(corkActive())el('corkConnection').textContent=connected?'Omni connected · ready for readings':'Omni not detecting · connect or tap the board manually';
}
function element(name,attrs={},value) {
    const node=document.createElementNS(svgNS,name);
    for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
    if(value!==undefined)node.textContent=value;
    return node;
}
function markers() {
    const host=el('corkMarkers');
    host.replaceChildren();
    state.hits.forEach((hit,i)=>{
        if(!hit)return;
        const color=COLORS[i%COLORS.length],angle=2*Math.PI*i/state.players.length-Math.PI/2;
        // Keep the dot at the real hit, offset numbered labels so close bulls
        // remain distinguishable. Lines join the centre, hit and label.
        const lx=Math.max(-213,Math.min(213,hit.x+32*Math.cos(angle)));
        const ly=Math.max(-213,Math.min(213,hit.y+32*Math.sin(angle)));
        host.append(element('line',{x1:0,y1:0,x2:hit.x,y2:hit.y,stroke:color,'stroke-width':1.7,'stroke-dasharray':'4 3'}),
            element('circle',{cx:hit.x,cy:hit.y,r:3.2,fill:color,stroke:'#111','stroke-width':.8}),
            element('line',{x1:hit.x,y1:hit.y,x2:lx,y2:ly,stroke:color,'stroke-width':1.5}),
            element('circle',{cx:lx,cy:ly,r:11,fill:color,stroke:'#111','stroke-width':1}),
            element('text',{x:lx,y:ly,fill:'#101414','text-anchor':'middle','dominant-baseline':'central','font-size':13,'font-weight':900},String(i+1)));
    });
}
function render() {
    if(!corkActive())return;
    const s=state,who=s.contenders[s.position],leaders=corkLeaders(s.hits,s.contenders);
    el('corkTurn').textContent=s.phase==='result'?(leaders.length===1?`${s.players[leaders[0]]} starts!`:'Tie — throw again'):
        s.phase==='clear'?`${s.players[who]} recorded`:`${s.players[who]} — throw one dart`;
    el('corkNote').textContent=s.message|| (s.phase==='result'?(leaders.length===1?'Closest to the centre of the bull. Confirm the starter.':'Only the tied players throw again.') :
        s.phase==='clear'?'Remove the dart before the next player throws.':'Aim for bull. A missed or fallen dart must be rethrown.');
    el('corkConnection').textContent=connected?'Omni connected · ready for readings':'Omni not detecting · connect or tap the board manually';
    el('corkNext').hidden=s.phase!=='clear';
    el('corkNext').textContent=s.position+1===s.contenders.length?'Board clear · show result':'Board clear · next player';
    el('corkAccept').hidden=s.phase!=='result'||leaders.length!==1;
    el('corkTie').hidden=s.phase!=='result'||leaders.length<2;
    el('corkUndo').disabled=!s.hits.some(Boolean);
    el('corkBoard').classList.toggle('armed',s.phase==='throw');
    el('corkList').replaceChildren(...s.players.map((name,i)=>{
        const row=document.createElement('div'),badge=document.createElement('b'),body=document.createElement('div'),title=document.createElement('strong'),distance=document.createElement('span'),hit=s.hits[i];
        row.className='cork-row'+(s.phase==='throw'&&who===i?' active':'')+(s.phase==='result'&&leaders.includes(i)?' leader':'');
        badge.className='cork-badge';badge.style.background=COLORS[i%COLORS.length];badge.textContent=String(i+1);
        title.textContent=name;body.append(title);
        if(hit){const source=document.createElement('small');source.textContent=hit.source==='Omni'?'Omni reading':'Manual estimate';body.append(source)}
        distance.textContent=hit?`${hit.distance.toFixed(1)} mm`:'—';distance.className='cork-distance';
        row.append(badge,body,distance);return row;
    }));
    markers();
}
function record(hit) {
    if(!corkActive()||state.phase!=='throw')return false;
    state.hits[state.contenders[state.position]]=hit;
    state.phase='clear';state.message='';render();return true;
}
function advance() {
    if(!corkActive()||state.phase!=='clear')return;
    state.position++;state.lastSignature=null;
    state.phase=state.position===state.contenders.length?'result':'throw';
    state.message='';render();
}
function rethrow() {
    if(!corkActive()||state.phase!=='result')return;
    const leaders=corkLeaders(state.hits,state.contenders);
    if(leaders.length<2)return;
    state.contenders=leaders;state.position=0;state.phase='throw';state.message='';
    leaders.forEach(i=>state.hits[i]=null);render();
}
function undo() {
    if(!corkActive())return;
    // Undo the most recently recorded dart in this round, rather than an
    // eliminated player's earlier tie-round measurement.
    const s=state;
    let pos=s.phase==='clear'?s.position:s.position-1;
    if(pos<0)return;
    s.hits[s.contenders[pos]]=null;s.position=pos;s.phase='throw';s.lastSignature=null;s.message='Correct the dart position or have this player throw again.';render();
}
function finish(useWinner) {
    if(!corkActive())return;
    const s=state,leaders=corkLeaders(s.hits,s.contenders);
    if(useWinner&&(s.phase!=='result'||leaders.length!==1))return;
    state=null;dialog.close();notify();
    if(useWinner)s.onComplete(leaders[0]);
}
function openOmni() {
    document.querySelector('.omni-chip')?.click();
}
function ensureDialog() {
    if(dialog)return;
    dialog=document.createElement('dialog');dialog.id='corkDialog';dialog.setAttribute('aria-labelledby','corkTitle');
    dialog.innerHTML=`<header><div><small>CHICAGO · STARTER</small><h2 id="corkTitle">Cork-off</h2></div><button type="button" id="corkClose" aria-label="Cancel cork-off">✕</button></header>
    <h3 id="corkTurn" role="status"></h3><p id="corkNote"></p>
    <div class="cork-layout"><div class="cork-board-wrap">${boardMarkup()}<p class="cork-manual">Manual fallback: tap the board at the dart tip to estimate distance.</p></div><section id="corkList" aria-label="Player distances"></section></div>
    <div class="cork-status"><span id="corkConnection"></span><button type="button" id="corkOmni">Omni settings</button></div>
    <div class="cork-actions"><button type="button" id="corkUndo">Undo dart</button><button type="button" id="corkNext" class="cork-primary" hidden>Board clear · next player</button><button type="button" id="corkTie" class="cork-primary" hidden>Re-throw tied players</button><button type="button" id="corkAccept" class="cork-primary" hidden>Use closest player</button></div>`;
    document.body.append(dialog);
    el('corkClose').addEventListener('click',()=>finish(false));
    el('corkNext').addEventListener('click',advance);
    el('corkUndo').addEventListener('click',undo);
    el('corkTie').addEventListener('click',rethrow);
    el('corkAccept').addEventListener('click',()=>finish(true));
    el('corkOmni').addEventListener('click',openOmni);
    dialog.addEventListener('cancel',e=>{e.preventDefault();finish(false)});
    dialog.addEventListener('keydown',e=>e.stopPropagation());
    el('corkBoard').addEventListener('click',e=>{
        if(!corkActive()||state.phase!=='throw')return;
        const svg=el('corkBoard'),matrix=svg.getScreenCTM();
        if(!matrix)return;
        const location=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
        const r=Math.hypot(location.x,location.y);
        if(r>BOARD_RADIUS)return;
        record({x:location.x,y:location.y,distance:roundDistance(r),source:'Manual'});
    });
}
export function openCork(players,onComplete) {
    if(corkActive()||!Array.isArray(players)||players.length<2)return;
    ensureDialog();
    state={players:players.map(p=>String(p.name)),hits:players.map(()=>null),contenders:players.map((_,i)=>i),position:0,phase:'throw',message:'',onComplete,lastSignature:null};
    dialog.showModal();render();notify();
}
/** Return non-null for cork events so they never reach normal turn scoring. */
export function handleCorkMessage(data,paused=false) {
    if(!corkActive())return null;
    const s=state,type=data.responseType;
    if(type==='throw'){
        if(paused||s.phase!=='throw')return 'cork-ignored';
        const signature=JSON.stringify([data.dartIndex,data.coordinate_rho,data.coordinate_theta,data.fieldHit,data.multiplier]);
        if(signature===s.lastSignature)return 'cork-duplicate';
        const hit=corkReading(data);
        if(!hit){s.message='Dart not measured. Remove it and throw again, or tap the board manually.';render();return 'cork-rethrow'}
        s.lastSignature=signature;record(hit);return 'cork-recorded';
    }
    if(type==='playerchange'||type==='board_empty_state'){
        if(!paused&&type==='playerchange'&&s.phase==='clear')advance();
        return 'cork-clear';
    }
    return null;
}
