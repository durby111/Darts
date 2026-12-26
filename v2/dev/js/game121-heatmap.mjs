// Match-local 121 dart density. Coordinates are the board's reported rho/theta,
// using the same provisional millimetre/radian convention as the cork screen.
// A manually entered score never invents a position or physical dart count.
const RADIUS = 225.5, CELL = 10;
const finiteInput = v => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v));
export function read121Dart(raw, dart) {
    if (!raw || !dart) return { unlocated: true };
    const miss = !dart.n;
    if (raw.isBounceout) return { miss: true, bounce: true };
    if (raw.has_exception) return { miss, unlocated: true };
    if (![raw.coordinate_rho, raw.coordinate_theta].every(finiteInput)) return { miss, unlocated: true };
    const r = Number(raw.coordinate_rho), theta = Number(raw.coordinate_theta);
    // A zero radius without a bull hit is the board's missing-reading sentinel.
    if (r < 0 || (!r && dart.n !== 25) || (r > 170 && dart.n)) return { miss, unlocated: true };
    if (r > RADIUS) return { miss: true, offboard: true };
    // Keep actual non-scoring positions that are still on the physical board.
    if (miss && r <= 170) return { miss, unlocated: true };
    const x = r * Math.cos(theta), y = -r * Math.sin(theta);
    return { x, y, miss };
}

function participants(game) {
    return game.players.flatMap((p, side) => {
        const members = game.teamMode && game.teams?.[side]?.members;
        return members?.length
            ? members.map((m, member) => ({ key: side + ':' + member, name: m.name, team: p.name, number: member + 1 }))
            : [{ key: side + ':solo', name: p.name, number: side + 1 }];
    });
}

function activeKey(game) {
    const side = game.currentPlayer, team = game.teamMode && game.teams?.[side];
    const members = team?.members;
    return members?.length ? side + ':' + ((team.rotationIndex || 0) % members.length) : side + ':solo';
}

// The ledger belongs to game121, which every scorer already snapshots, restores,
// saves and archives. Add once on accepted commit, before the thrower rotates.
// Bounded density cells avoid quadratic storage of raw dart lists in undo copies.
export function record121HeatVisit(game, darts, actualManualCount) {
    const challenge = game.game121;
    if (!challenge) return;
    const all = challenge.heatmap ||= {};
    const entry = all[activeKey(game)] ||= { cells: {}, mapped: 0, detected: 0, misses: 0, bounce: 0, offboard: 0, unknown: 0, manualVisits: 0, manualDarts: 0 };
    if (!Array.isArray(darts) || !darts.length) {
        entry.manualVisits++;
        if (Number.isInteger(actualManualCount) && actualManualCount > 0 && actualManualCount <= 3) entry.manualDarts += actualManualCount;
        return;
    }
    for (const dart of darts.slice(0, 3)) {
        const reading = dart.heat;
        entry.detected++;
        if (reading?.miss || !dart.n) entry.misses++;
        if (reading?.bounce) { entry.bounce++; continue; }
        if (reading?.offboard) { entry.offboard++; continue; }
        if (!Number.isFinite(reading?.x) || !Number.isFinite(reading?.y) || Math.hypot(reading.x, reading.y) > RADIUS + .000001) { entry.unknown++; continue; }
        const key = Math.round(reading.x / CELL) + ',' + Math.round(reading.y / CELL);
        entry.cells[key] = (entry.cells[key] || 0) + 1;
        entry.mapped++;
    }
}

const ORDER = [20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function point(r, angle) { return [r*Math.sin(angle), -r*Math.cos(angle)]; }
function wedge(r1,r2,start,end) {
    const [x1,y1]=point(r2,start),[x2,y2]=point(r2,end),[x3,y3]=point(r1,end),[x4,y4]=point(r1,start);
    return 'M'+x1+' '+y1+' A'+r2+' '+r2+' 0 0 1 '+x2+' '+y2+' L'+x3+' '+y3+' A'+r1+' '+r1+' 0 0 0 '+x4+' '+y4+' Z';
}
const face = '<circle r="225.5" fill="#16191a" stroke="#697a77" stroke-width="1.5"/>' + ORDER.map((n,i) => {
    const mid=i*Math.PI/10,start=mid-Math.PI/20,end=mid+Math.PI/20,[x,y]=point(195,mid);
    const field=i%2?'#e8d9b9':'#292d2d', ring=i%2?'#227a52':'#bf363c';
    return '<path d="'+wedge(15.9,170,start,end)+'" fill="'+field+'" stroke="#8f9590" stroke-width=".6"/><path d="'+wedge(99.4,107.4,start,end)+'" fill="'+ring+'" stroke="#b9b6a9" stroke-width=".6"/><path d="'+wedge(162,170,start,end)+'" fill="'+ring+'" stroke="#b9b6a9" stroke-width=".6"/><text x="'+x+'" y="'+y+'" fill="#fff" text-anchor="middle" dominant-baseline="central" font-size="17" font-weight="800">'+n+'</text>';
}).join('') + '<circle r="15.9" fill="#227a52" stroke="#b9b6a9" stroke-width=".7"/><circle r="6.35" fill="#bf363c" stroke="#b9b6a9" stroke-width=".7"/>';
function validCells(entry) {
    return Object.entries(entry?.cells || {}).flatMap(([key,count]) => {
        if (!/^-?\d+,-?\d+$/.test(key) || !Number.isInteger(count) || count < 1) return [];
        const [x,y] = key.split(',').map(v=>Number(v)*CELL);
        return Math.hypot(x,y) <= RADIUS + CELL ? [{x,y,count}] : [];
    });
}
// All players use the same physical scale: each accumulated dart contributes
// one unit at the center of its existing 10 mm cell, weighted down with a
// 12 mm Gaussian. Nearby cells add together before the weather color is chosen.
// No normalized-to-own-peak color: a sparse map never looks as hot as a crowd.
const GRID_MIN = -228, GRID_STEP = 4, GRID_SIZE = 115, SIGMA = 12;
const BASE_SIZE = 456, MAX_ZOOM = 5;
export const DENSITY_LEVELS = Object.freeze([
    [.10,'#c8ffb9'], [.30,'#90f76a'], [.60,'#42d74a'],
    [1.25,'#d3ef42'], [1.8,'#fff044'], [2.5,'#ffcc37'],
    [3.5,'#ff9e28'], [5,'#fa6a21'], [7.5,'#f0442e'],
    [10,'#cf263e'], [15,'#aa1937'], [20,'#740f2c']
].map(Object.freeze));
export function build121Density(cells) {
    const values = new Float64Array(GRID_SIZE * GRID_SIZE);
    const span = SIGMA * 3;
    for (const {x,y,count} of cells) {
        const minX = Math.max(0, Math.ceil((x - span - GRID_MIN)/GRID_STEP));
        const maxX = Math.min(GRID_SIZE-1, Math.floor((x + span - GRID_MIN)/GRID_STEP));
        const minY = Math.max(0, Math.ceil((y - span - GRID_MIN)/GRID_STEP));
        const maxY = Math.min(GRID_SIZE-1, Math.floor((y + span - GRID_MIN)/GRID_STEP));
        const r2 = span * span;
        for (let j=minY; j<=maxY; j++) {
            const dy = GRID_MIN + j*GRID_STEP - y;
            for (let i=minX; i<=maxX; i++) {
                const dx = GRID_MIN + i*GRID_STEP - x, d2 = dx*dx + dy*dy;
                if (d2 <= r2) values[j*GRID_SIZE+i] += count * Math.exp(-d2/(2*SIGMA*SIGMA));
            }
        }
    }
    let peak=0;
    for (let j=0; j<GRID_SIZE; j++) for (let i=0; i<GRID_SIZE; i++) {
        if (Math.hypot(GRID_MIN+i*GRID_STEP,GRID_MIN+j*GRID_STEP) <= RADIUS)
            peak=Math.max(peak,values[j*GRID_SIZE+i]);
    }
    return {values, size:GRID_SIZE, min:GRID_MIN, step:GRID_STEP, peak};
}
const fmt=n=>Number(n.toFixed(2));
function polygonAbove(vertices, level) {
    // Clip the triangle to this interpolated contour level, eliminating the
    // diagonal ambiguity of marching squares. Contours are sub-grid smooth.
    const points=[];
    for (let i=0; i<vertices.length; i++) {
        const a=vertices[i], b=vertices[(i+1)%vertices.length];
        if (a[2]>=level) points.push(a);
        if ((a[2]>=level)!==(b[2]>=level)) {
            const f=(level-a[2])/(b[2]-a[2]);
            points.push([a[0]+f*(b[0]-a[0]),a[1]+f*(b[1]-a[1])]);
        }
    }
    if (points.length<3) return '';
    return 'M'+points.map(([x,y])=>fmt(x)+' '+fmt(y)).join('L')+'Z';
}
function contourPath(field, level) {
    const {values,size,min,step}=field, segments=[];
    for (let j=0;j<size-1;j++) {
        const y=min+j*step;
        let start=-1;
        const flush=i=>{
            if (start<0) return;
            // Coalesce fully enclosed cells into horizontal strips so large
            // clouds stay compact in the DOM even after an unlimited match.
            segments.push('M'+(min+start*step)+' '+y+'h'+((i-start)*step)+'v'+step+'h-'+((i-start)*step)+'Z');
            start=-1;
        };
        for (let i=0;i<size-1;i++) {
            const x=min+i*step, at=j*size+i;
            const a=values[at],b=values[at+1],c=values[at+size+1],d=values[at+size];
            if (Math.min(a,b,c,d)>=level) { if(start<0)start=i; continue; }
            flush(i);
            if (Math.max(a,b,c,d)<level) continue;
            const tl=[x,y,a],tr=[x+step,y,b],br=[x+step,y+step,c],bl=[x,y+step,d];
            segments.push(polygonAbove([tl,tr,br],level),polygonAbove([tl,br,bl],level));
        }
        flush(size-1);
    }
    return segments.join('');
}
let boardId=0;
const topLabels=ORDER.map((n,i)=>{
    const [x,y]=point(195,i*Math.PI/10);
    return '<text x="'+x+'" y="'+y+'" fill="#fff" stroke="#111" stroke-width="2.4" paint-order="stroke fill" text-anchor="middle" dominant-baseline="central" font-size="17" font-weight="800">'+n+'</text>';
}).join('');
function legend() {
    const labels=new Map([[.10,'0.1 low'],[1.25,'1.25'],[2.5,'2.5'],[5,'5'],[10,'10'],[20,'20+ high']]);
    return '<div class="heat121-legend" aria-label="Fixed density color scale: 0.1 low, 20 or higher high" style="display:flex;flex-wrap:wrap;gap:8px 13px;margin:8px 0 14px;font-size:.85em;align-items:center">'+DENSITY_LEVELS.filter(([n])=>labels.has(n)).map(([n,color])=>'<span style="display:inline-flex;align-items:center;gap:5px;white-space:nowrap"><i aria-hidden="true" style="display:inline-block;width:19px;height:14px;background:'+color+';border:1px solid #89939b;border-radius:3px"></i>'+labels.get(n)+'</span>').join('')+'</div>';
}
function board(cells, name) {
    const field=build121Density(cells), id='heat121-clip-'+(++boardId);
    const contours=DENSITY_LEVELS.map(([level,color])=>{
        if (field.peak<level) return '';
        const d=contourPath(field,level);
        return d?'<path data-heat121-level="'+level+'" d="'+d+'" fill="'+color+'" stroke="'+color+'" stroke-width=".35" stroke-linejoin="round"/>':'';
    }).join('');
    const label=esc(name);
    const buttonStyle='min-width:44px;min-height:44px;padding:4px 8px;margin:0;flex:0 0 auto;font-size:1rem;line-height:1.2;border-radius:8px';
    return '<div class="heat121-tools" style="display:flex;align-items:center;justify-content:center;gap:6px;flex-wrap:wrap;margin:8px 0">'+
        '<button type="button" class="btn" data-heat121-command="out" aria-label="Zoom out, '+label+'" style="'+buttonStyle+'" disabled>−</button>'+
        '<output data-heat121-scale aria-live="polite" style="font-variant-numeric:tabular-nums;font-size:.9em;min-width:46px;text-align:center">100%</output>'+
        '<button type="button" class="btn" data-heat121-command="in" aria-label="Zoom in, '+label+'" style="'+buttonStyle+'">+</button>'+
        '<button type="button" class="btn" data-heat121-command="reset" aria-label="Reset zoom, '+label+'" style="'+buttonStyle+'" disabled>Reset</button></div>'+
        '<svg data-heat121-board viewBox="-228 -228 456 456" role="img" tabindex="0" aria-label="Dart density map for '+label+'. Zoom with plus or minus; use arrow keys or drag to pan when zoomed." data-heat121-peak="'+field.peak.toFixed(3)+'" style="display:block;width:100%;height:auto;max-width:380px;margin:0 auto;touch-action:pan-y;overflow:hidden">'+
        '<defs><clipPath id="'+id+'"><circle r="225.5"/></clipPath></defs>'+face+
        '<g class="heat121-density" clip-path="url(#'+id+')" opacity=".86">'+contours+'</g>'+
        (contours?topLabels:'')+'</svg>';
}
export function render121Heatmaps(game) {
    if (!game.game121) return '';
    const map = game.game121.heatmap || {};
    const people = participants(game);
    return '<section class="heat121-summary" aria-label="Individual dart heat maps" style="width:100%;text-align:left;margin:20px 0"><h3>Individual dart heat maps</h3>'+
        '<p style="font-size:.85em;line-height:1.4;margin:6px 0 8px">Smoothed Omni position density: green to dark red as nearby darts overlap. Same fixed scale for everyone (weighted nearby darts; each mapped dart contributes up to 1). Approximate 10 mm cells, 12 mm smoothing; board orientation is not physically verified. Manual or unavailable locations are not plotted.</p>'+
        legend()+'<p style="font-size:.85em;line-height:1.4;margin:0 0 12px">Tap + to zoom, drag or pinch on the zoomed map, or use the arrow keys. Reset fits the whole board again. Includes positions recorded after this feature was enabled.</p>'+
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:14px;align-items:start">'+people.map(p=>{
            const data = map[p.key] || {}, cells=validCells(data);
            const name=esc(p.name);
            return '<article data-heat121-slot="'+p.key+'" style="min-width:0;padding:10px;border:1px solid #7d8993;border-radius:12px"><h4 style="margin:0 0 4px;overflow-wrap:anywhere">'+name+'</h4><small>'+(p.team?'Team '+esc(p.team)+' · Thrower '+p.number:'Player '+p.number)+'</small>'+board(cells,p.name)+'<div style="font-size:.86em;line-height:1.5;margin-top:6px"><b>'+(data.mapped||0)+' mapped</b> / '+(data.detected||0)+' detected darts<br>'+(data.misses||0)+' detected misses · '+(data.bounce||0)+' bounce-outs · '+(data.offboard||0)+' off-board<br>'+(data.unknown||0)+' unknown positions · '+(data.manualVisits||0)+' manual/unmapped visits'+(data.manualDarts?' ('+data.manualDarts+' explicitly counted darts)':'')+(cells.length?'':'<br>No position readings yet.')+'</div></article>';
        }).join('')+'</div></section>';
}

// View-only state lives on the SVG, never the saved match. Event delegation
// works on summaries reconstructed by V3 history or by V2/V4's modal renderer.
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
const currentBox=svg=>{
    const {x,y,width}=svg.viewBox.baseVal;
    return {x,y,size:width};
};
function setView(svg,x,y,size) {
    size=clamp(size,BASE_SIZE/MAX_ZOOM,BASE_SIZE);
    x=clamp(x,GRID_MIN,-GRID_MIN-size); y=clamp(y,GRID_MIN,-GRID_MIN-size);
    svg.setAttribute('viewBox',[x,y,size,size].join(' '));
    const zoom=BASE_SIZE/size, card=svg.closest('[data-heat121-slot]');
    svg.style.touchAction=zoom>1.0001?'none':'pan-y';
    svg.style.cursor=zoom>1.0001?'grab':'default';
    const output=card.querySelector('[data-heat121-scale]');
    output.textContent=Math.round(zoom*100)+'%';
    card.querySelector('[data-heat121-command="out"]').disabled=zoom<1.0001;
    card.querySelector('[data-heat121-command="reset"]').disabled=zoom<1.0001;
    card.querySelector('[data-heat121-command="in"]').disabled=zoom>MAX_ZOOM-.0001;
}
function resetView(svg) { setView(svg,GRID_MIN,GRID_MIN,BASE_SIZE); }
function zoomView(svg,factor,clientX,clientY) {
    const old=currentBox(svg), rect=svg.getBoundingClientRect();
    if (!rect.width||!rect.height) return;
    const fx=clientX===undefined?.5:clamp((clientX-rect.left)/rect.width,0,1);
    const fy=clientY===undefined?.5:clamp((clientY-rect.top)/rect.height,0,1);
    const size=clamp(old.size/factor,BASE_SIZE/MAX_ZOOM,BASE_SIZE);
    setView(svg,old.x+fx*(old.size-size),old.y+fy*(old.size-size),size);
}
function panView(svg,dx,dy) {
    const old=currentBox(svg), rect=svg.getBoundingClientRect();
    if (!rect.width||!rect.height||old.size>=BASE_SIZE) return;
    setView(svg,old.x-dx*old.size/rect.width,old.y-dy*old.size/rect.height,old.size);
}
const gestures=new WeakMap();
function svgAt(event) { return event.target.closest?.('[data-heat121-board]'); }
if (typeof document!=='undefined') {
    document.addEventListener('click',event=>{
        const b=event.target.closest?.('[data-heat121-command]');
        if(!b||b.disabled) return;
        const svg=b.closest('[data-heat121-slot]')?.querySelector('[data-heat121-board]');
        if(!svg) return;
        if(b.dataset.heat121Command==='reset') resetView(svg);
        else zoomView(svg,b.dataset.heat121Command==='in'?1.5:1/1.5);
    });
    document.addEventListener('keydown',event=>{
        const svg=svgAt(event);
        if(!svg) return;
        if(event.key==='+'||event.key==='=') zoomView(svg,1.5);
        else if(event.key==='-') zoomView(svg,1/1.5);
        else if(event.key==='0'||event.key==='Home') resetView(svg);
        else if(currentBox(svg).size<BASE_SIZE && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))
            panView(svg,event.key==='ArrowLeft'?30:event.key==='ArrowRight'?-30:0,event.key==='ArrowUp'?30:event.key==='ArrowDown'?-30:0);
        else return;
        event.preventDefault();event.stopImmediatePropagation();
    },true);
    document.addEventListener('wheel',event=>{
        const svg=svgAt(event);
        // Don't hijack ordinary wheel/page scrolling. Ctrl-wheel/trackpad
        // pinch intentionally zoom the board around the pointer.
        if (!svg||!event.ctrlKey) return;
        event.preventDefault();
        zoomView(svg,Math.exp(clamp(-event.deltaY*.003,-.5,.5)),event.clientX,event.clientY);
    },{passive:false});
    document.addEventListener('pointerdown',event=>{
        const svg=svgAt(event);
        if(!svg||currentBox(svg).size>=BASE_SIZE||event.button!==0) return;
        let pointers=gestures.get(svg);
        if(!pointers){pointers=new Map();gestures.set(svg,pointers);}
        if(pointers.size>=2)return;
        pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
        try{svg.setPointerCapture(event.pointerId);}catch{}
        svg.style.cursor='grabbing';
        event.preventDefault();
    });
    document.addEventListener('pointermove',event=>{
        const svg=svgAt(event), pointers=svg&&gestures.get(svg);
        if(!pointers?.has(event.pointerId)) return;
        const before=[...pointers.values()];
        const previous=pointers.get(event.pointerId);
        pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
        if(pointers.size===1) panView(svg,event.clientX-previous.x,event.clientY-previous.y);
        else {
            const after=[...pointers.values()];
            const distance=a=>Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);
            const from=distance(before),to=distance(after);
            const x=(before[0].x+before[1].x)/2,y=(before[0].y+before[1].y)/2;
            if(from>1&&to>1) zoomView(svg,to/from,x,y);
            panView(svg,(after[0].x+after[1].x)/2-x,(after[0].y+after[1].y)/2-y);
        }
        event.preventDefault();
    });
    const end=event=>{
        const svg=svgAt(event), pointers=svg&&gestures.get(svg);
        if(!pointers?.has(event.pointerId)) return;
        pointers.delete(event.pointerId);
        if(!pointers.size) svg.style.cursor=currentBox(svg).size<BASE_SIZE?'grab':'default';
    };
    for(const type of ['pointerup','pointercancel','lostpointercapture']) document.addEventListener(type,end);
}
