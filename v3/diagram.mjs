// Follow the actual saved graph, including reversals in the losers bracket.
// Collapse structural byes to an entry line one round farther along.
export function layout(matches){
 const byCode=new Map(matches.map(m=>[m.code,m])),nodes=[],edges=[],titles=[]
 const pitch=304,row=78,margin=20
 function resolve(ref){
  if(!ref||ref.teamId)return ref
  const m=byCode.get(ref.matchCode)
  if(m.code==='GF2')return ref
  if(!m.sourceA||!m.sourceB){
   if(ref.outcome==='loser')return null
   const source=resolve(m.sourceA||m.sourceB)
   return source?{...source,bye:m.code}:null
  }
  return ref
 }
 // Real rounds get a column. Structural placeholders stay in the saved data.
 const real=matches.filter(m=>m.sourceA&&m.sourceB)
 const columns=lane=>[...new Set(real.filter(m=>m.bracket===lane).map(m=>m.round))]
 const upper=columns('winners'),lower=columns('losers')
 const end=Math.max(upper.length,lower.length)
 const X=col=>margin+pitch*col
 function draw(m,col,a,b){
  const x=X(col),join=x+196,cy=(a.y+b.y)/2
  const node={m,x,join,cy,a,b}
  nodes.push(node)
  const reset=m.code==='GF2'
  for(const side of [a,b]){
   const start=side.from?side.from.join:x
   const bend=side.from&&side.y!==side.from.cy
   const path=bend?'M'+start+' '+side.from.cy+' H'+(x-7)+' V'+side.y+' H'+join:'M'+start+' '+side.y+' H'+join
   edges.push({path,reset,from:side.from?.m.code,to:m.code})
  }
  edges.push({path:'M'+join+' '+a.y+' V'+b.y,reset,to:m.code})
  return node
 }
 let cursor=0
 function lane(ref,bracket,cols,top){
  const first=nodes.length
  cols.forEach((r,i)=>titles.push({x:X(i),y:top,text:(bracket==='winners'?'Winners':'Losers')+' · R'+r}))
  cursor=top+96
  function branch(source){
   const s=resolve(source)
   if(!s?.matchCode||s.outcome==='loser'){
    cursor+=row
    return {s,y:cursor-row}
   }
   const m=byCode.get(s.matchCode)
   const from=draw(m,cols.indexOf(m.round),branch(m.sourceA),branch(m.sourceB))
   return {s,y:from.cy,from}
  }
  const result=branch(ref)
  if(first<nodes.length)nodes[first].jump=bracket==='winners'?'upper':'lower'
  return result
 }
 const gf=byCode.get('GF1')
 const a=lane(gf.sourceA,'winners',upper,12)
 const lowerTop=cursor-20
 const b=lower.length?lane(gf.sourceB,'losers',lower,lowerTop):{s:resolve(gf.sourceB),y:cursor}
 // Pull the two long feeds together so the Finals shortcut shows both names.
 const middle=(a.y+b.y)/2
 const final=draw(gf,end,{...a,y:middle-48},{...b,y:middle+48})
 final.jump='final'
 const reset=byCode.get('GF2')
 const fork=final.join+96,cy=final.cy
 draw(reset,end+1,{s:reset.sourceA,y:cy-48},{s:reset.sourceB,y:cy+48})
 edges.push({path:'M'+final.join+' '+cy+' H'+fork+' M'+X(end+1)+' '+(cy-48)+' H'+fork+' V'+(cy+48)+' H'+X(end+1),reset:true,to:'GF2'})
 titles.push({x:X(end),y:cy-132,text:'Grand final'},{x:X(end+1),y:cy-132,text:'Reset · if needed'})
 return {nodes,edges,titles,width:X(end+2)+8,height:Math.max(cursor-row+40,b.y+42,cy+98),lowerTop}
}
