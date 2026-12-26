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
function board(cells, name, max) {
    const markers = cells.map(({x,y,count}) => {
        const t = Math.sqrt(count/max), color = 'hsl('+(194-156*t).toFixed(1)+' 97% 57%)';
        return '<circle class="heat121-cell" cx="'+x+'" cy="'+y+'" r="'+(7+8*t).toFixed(1)+'" fill="'+color+'" fill-opacity=".72" stroke="#f9fff8" stroke-width="1.2"><title>'+count+' dart'+(count===1?'':'s')+' in this density cell</title></circle>';
    }).join('');
    return '<svg viewBox="-228 -228 456 456" role="img" aria-label="Dart density map for '+esc(name)+'" style="display:block;width:100%;height:auto;max-width:290px;margin:0 auto">'+face+markers+'</svg>';
}
export function render121Heatmaps(game) {
    if (!game.game121) return '';
    const map = game.game121.heatmap || {};
    const people = participants(game);
    const max = Math.max(1,...people.flatMap(p=>validCells(map[p.key]).map(c=>c.count)));
    return '<section class="heat121-summary" aria-label="Individual dart heat maps" style="width:100%;text-align:left;margin:20px 0"><h3>Individual dart heat maps</h3><p style="font-size:.85em;line-height:1.4;margin:6px 0 12px">Omni position density: blue = fewer darts, orange = more. Approximate 10 mm cells; board coordinate orientation has not yet been physically verified. Manual or unavailable locations are not plotted. Includes darts recorded after this feature was enabled.</p><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:14px;align-items:start">'+people.map(p=>{
        const data = map[p.key] || {}, cells=validCells(data);
        const name=esc(p.name);
        return '<article data-heat121-slot="'+p.key+'" style="min-width:0;padding:10px;border:1px solid #7d8993;border-radius:12px"><h4 style="margin:0 0 4px;overflow-wrap:anywhere">'+name+'</h4><small>'+(p.team?'Team '+esc(p.team)+' · Thrower '+p.number:'Player '+p.number)+'</small>'+board(cells,p.name,max)+'<div style="font-size:.86em;line-height:1.5;margin-top:6px"><b>'+(data.mapped||0)+' mapped</b> / '+(data.detected||0)+' detected darts<br>'+(data.misses||0)+' detected misses · '+(data.bounce||0)+' bounce-outs · '+(data.offboard||0)+' off-board<br>'+(data.unknown||0)+' unknown positions · '+(data.manualVisits||0)+' manual/unmapped visits'+(data.manualDarts?' ('+data.manualDarts+' explicitly counted darts)':'')+(cells.length?'':'<br>No position readings yet.')+'</div></article>';
    }).join('')+'</div></section>';
}
