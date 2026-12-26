// Effects consume only the new throw or committed log row, never a score snapshot.
const greenBeds=new Set([1,4,6,15,17,19,16,11,9,5])
const clamp=x=>Math.max(0,Math.min(1,x))
const ease=x=>1-(1-clamp(x))**3
// Theme changes affect the lighting and graphics, not the markings baked into the dartboard.
const looks=Object.freeze({
 blue: ['#49b8ff','ice'],
 red: ['#ff647e','ember'],
 neon: ['#00d4ff','bolt'],
 sunburst: ['#ffbf27','rings'],
 volt: ['#aaff00','bolt'],
 inferno: ['#ff7a45','ember'],
 miami: ['#ff65d3','orbit'],
 grape: ['#c280ff','orbit'],
 aqua: ['#00e5c3','rings'],
 royal: ['#5d9dff','bolt'],
 shamrock: ['#2aff75','orbit'],
 arctic: ['#0057d8','ice']
})
const blend=(a,b,t)=>'#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-t)+parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,'0')).join('')
function contrast(a,b){
 const l=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0)
 const values=[l(a),l(b)].sort((a,b)=>a-b)
 return (values[1]+.05)/(values[0]+.05)
}
export function themeLook(theme){
 const name=Object.hasOwn(looks,theme)?theme:'blue'
 const [accent,shape]=looks[name], light=name==='arctic'
 const neutral=light?'#ffffff':'#080a12'
 const base=blend(neutral,accent,light?.12:.06)
 const panel=blend(neutral,accent,light?.05:.13)
 const tone=contrast(accent,base)>=4.5&&contrast(accent,panel)>=4.5?accent:light?'#0c1524':'#ffffff'
 return {name,accent,shape,tone,base,panel,
  glow:blend(neutral,accent,.5),trim:blend(neutral,accent,.62),
  shadow:blend(neutral,accent,.23),text:light?'#0c1524':'#ffffff'}
}
export function triple(d,face){
 if(!d||d.miss)return
 const n=Number(d.target??face)
 if(d.multiplier!==3 && d.kind!=='triple' && d.target!=='Triples' && !(d.kind==='cricket'&&d.marks===3) && !/^T\d+$/.test(d.label||''))return
 const known=Number.isInteger(n)&&n>=1&&n<=20
 if(!known&&d.target!=='Triples'&&d.kind!=='triple')return
 return {label:'TRIPLE',value:known?'T'+n:'×3',art:known?(greenBeds.has(n)?'green':'one'):'fly',size:.62,duration:1500,cue:'triple',rank:1}
}
// Call only after the turn became a new log entry. Draft taps and undo are silent.
export function committedTriple(darts){
 for(const d of darts){
  const label=d.label?.match(/^(?:T|3×)(\d{1,2})$/)
  const effect=d.impactTriple?triple({...d,kind:'triple'},d.impactTriple):triple(d,label?.[1])
  if(effect)return effect
 }
}
export function scoreEffect(row,{checkout=false,x01=false,numeric=x01,blake=false}={}){
 if(!row||row.bust||row.note?.startsWith('Over by'))return
 const n=row.points
 if(blake)return {label:'BLAKEOUT',value:'D-BULL',art:'fly',size:.96,duration:3200,cue:'out',rank:5}
 if(!Number.isFinite(n)||n<=0)return
 if(!checkout&&numeric&&n>=60&&n<100)return {label:'GOOD VISIT',value:String(n),art:'fly',size:.44+(n-60)*.005,duration:1250+(n-60)*11,cue:'triple',rank:1}
 if(!checkout&&(!numeric||n<100))return
 const max=n===180&&numeric&&row.darts===3,high=n>=140
 const strength=clamp((n-100)/80)
 return {
  label:checkout?'CHECKOUT':max?'MAXIMUM':high?'HIGH SCORE':n===100?'TON':'TON PLUS',
  value:String(n),art:max?'three':'fly',
  size:Math.max(checkout ? .78 : 0,.63+.37*strength),
  cue:checkout?'out':n>=180?'max':high?'high':'ton',
  rank:checkout?5:n>=180?4:high?3:2,
  duration:checkout?(n>100?3200:2400):n>=180?3200:high?2460+2*(n-140):1970+2*(n-101)
 }
}
export function winEffect(name,leg=false){
 return {label:leg?'LEG WON':'MATCH WINNER',value:String(name||'WIN').trim().slice(0,32)||'WIN',art:'fly',size:1,duration:3200,cue:'out',rank:5}
}
// Use only this accepted turn; never replay from persisted scores or infer a bed from a total.
export function turnEffect(row,{darts=[],result,checkout=false,numeric=false,blake=false,highlight}={}){
 if(!row||row.bust||row.note?.startsWith('Over by'))return
 const scored=scoreEffect(row,{checkout,numeric,blake})
 if(blake||checkout)return scored||winEffect(result?.name,!!result?.more)
 if(result)return winEffect(result.name,!!result.more)
 if(scored)return scored
 if(highlight==='shanghai')return moment('SHANGHAI','S · D · T',2)
 if(highlight==='reset')return moment('GOTCHA','RESET',2)
 const hits=darts.filter(d=>!d.miss)
 const bed=hits.find(d=>d.target==='Bed')
 if(bed)return moment('THREE IN A BED','BED',2)
 const doubleBull=hits.some(d=>((d.multiplier??d.marks)===2&&/^bull$/i.test(String(d.target)))||/^D(?:BULL|25)$/i.test(d.label||''))
 if(doubleBull)return moment('DOUBLE BULL','D-BULL')
 if(hits.filter(d=>d.kind==='double-in').length===2)return moment('DOUBLE IN','2 DOUBLES')
 if(hits.length===3&&hits.every(d=>d.kind==='triple'&&(d.points??0)>0)&&row.mode==='baseball')return moment('BIG INNING','9 RUNS',2)
 return committedTriple(hits)
}
export function moment(label,value,rank=1){
 return {label,value,art:'fly',size:rank===1?.61:.77,duration:rank===1?1500:1950,cue:rank===1?'triple':'ton',rank}
}
const frames={},source=['flight2','focus','blank','one','green','emerald','first','pair','three','flight0','flight1']
let query
const motion=()=>(query??=window.matchMedia('(prefers-reduced-motion: reduce)')).matches
export function prepare(enabled){
 if(!enabled||frames.flight2)return
 for(const key of source){
  const img=new Image()
  img.decoding='async'
  img.src=new URL('./impact/'+key+'.webp',import.meta.url).href
  frames[key]=img
  img.decode?.().catch(()=>{})
 }
}
let current,raf,timer,sleep
export function stop(){
 clearTimeout(timer);clearTimeout(sleep);cancelAnimationFrame(raf)
 if(current){
  current.veil?.remove()
  current=null
 }
}
// Full-viewport framing without a modal or fullscreen permission. Use a stacked
// rendition on portrait screens so the score or winning name stays readable.
function place(canvas,e){
 const tall=innerHeight>innerWidth*1.02&&e.rank>=2
 const portion=e.rank===1?.29+.18*e.size:e.rank===2?.62+.24*e.size:e.rank===3?.78+.15*e.size:.98
 const max=Math.min(innerWidth*portion,innerHeight*(tall?1.09:2.62),e.rank===1?380:1480)
 const wide=e.rank===1?Math.min(innerWidth-24,Math.max(215,max)):max
 const ratio=tall?1.05:1120/360
 Object.assign(canvas.style,{width:Math.round(wide)+'px',height:Math.round(wide/ratio)+'px'})
 canvas.dataset.portrait=String(tall)

}
export function reposition(){
 if(current?.canvas)place(current.canvas,current.e)
}
if(typeof window!=='undefined'){
 let queued=false
 const update=()=>{if(!current?.canvas||queued)return;queued=true;requestAnimationFrame(()=>{queued=false;reposition()})}
 window.addEventListener('scroll',update,{passive:true})
 window.addEventListener('resize',update)
 window.addEventListener('pagehide',stop)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
}
export function celebrate(e,pref={}){
 if(!e||document.hidden)return
 const now=performance.now()
 stop()
 const look=themeLook(pref.theme)
 const run=current={e}
 timer=setTimeout(stop,e.duration)
 try{
  prepare(true)
  const canvas=document.createElement('canvas')
  const ctx=canvas.getContext('2d',{alpha:false})
  if(!ctx)return
  canvas.setAttribute('aria-hidden','true')
  canvas.dataset.impact=e.label
  canvas.dataset.impactValue=e.value
  canvas.dataset.cue=e.cue
  canvas.dataset.impactTheme=look.name
  canvas.dataset.impactStyle=look.shape
  const veil=document.createElement('div')
  veil.className='blake-impact-stage'
  veil.setAttribute('aria-hidden','true')
  veil.style.cssText='position:fixed;inset:0;display:grid;place-items:center;z-index:1100;pointer-events:none;user-select:none;opacity:0'
  veil.style.background=`radial-gradient(ellipse at center,${look.glow}a0 18%,#10101865 100%)`
  // Lets the result card step aside until the artwork has finished.
  if(e.rank===5)veil.dataset.result=''
  if(e.rank===1){
   veil.style.background='none'
   veil.style.placeItems='start end'
   veil.style.padding='max(64px, calc(env(safe-area-inset-top) + 55px)) 12px 0 0'
  }else if(e.rank===2){
   veil.style.background=`radial-gradient(ellipse at center,${look.glow}65 16%,#10101825 100%)`
  }
  canvas.style.cssText='pointer-events:none;border-radius:clamp(9px,2vw,24px);opacity:0'
  canvas.style.boxShadow=`0 24px 90px #0009,0 0 0 1px ${look.accent}99,0 0 28px ${look.accent}45`
  place(canvas,e)
  const art=document.createElement('canvas')
  art.width=1120;art.height=360
  const artCtx=art.getContext('2d',{alpha:false})
  if(!artCtx)return
  run.canvas=canvas;run.veil=veil
  veil.append(canvas)
  document.body.append(veil)
  let last=-Infinity,held=false
  function tick(t){
   if(current!==run)return
   const ms=Math.max(0,t-now),rest=e.art==='three'?715:340
   if(ms>=e.duration||document.hidden)return stop()
   const still=motion(),settled=still||ms>=rest
   const ready=frames[e.art==='fly'?'flight2':e.art]?.naturalWidth
   if((!held||!still&&ms>e.duration-125)&&t-last>=18){
    try{
     const tall=canvas.dataset.portrait==='true'
     const w=tall?900:1120,h=tall?856:360
     if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
     const at=still?rest:ms
     paint(artCtx,e,at,look,!tall)
     const alpha=art.style.opacity
     canvas.style.opacity='1';veil.style.opacity=alpha
     if(tall){
      ctx.fillStyle=look.base;ctx.fillRect(0,0,w,h)
      ctx.drawImage(art,0,0,640,360,0,0,w,506)
      const fade=ctx.createLinearGradient(0,430,0,510)
      fade.addColorStop(0,look.base+'00');fade.addColorStop(1,look.base)
      ctx.fillStyle=fade;ctx.fillRect(0,430,w,80)
      // Letter directly onto the stacked frame, last: a pasted crop brought stray
      // artwork with it and the blend above used to cover the top of the title.
      stackWords(ctx)
      motif(ctx,look,at,e.rank)
      words(ctx,e,at,look)
      ctx.setTransform(1,0,0,1,0,0)
     }else ctx.drawImage(art,0,0)
    }catch{return stop()}
    last=t
    held=settled&&ready
   }
   // The settled image can stay on the compositor without repainting it.
   if(held&&still)return
   if(held&&ms<e.duration-146){
    sleep=setTimeout(()=>{if(current===run)raf=requestAnimationFrame(tick)},e.duration-146-ms)
   }else raf=requestAnimationFrame(tick)
  }
  raf=requestAnimationFrame(tick)
 }catch{run.veil?.remove()}
}

const anchors=[[195.7,133.8,-.13],[159.4,164.9,.29],[177.8,149.15,.055]]
function layer(ctx,key,dx=0,dy=0,scale=1,angle=0,i=2){
 const img=frames[key]
 if(!img?.naturalWidth)return
 const [x,y]=anchors[i]
 ctx.save()
 ctx.translate(x+dx,y+dy);ctx.rotate(angle);ctx.scale(scale,scale)
 ctx.drawImage(img,-x,-y,800,360)
 ctx.restore()
}
// Damped shaft oscillation about a pinned point. The baked frame that follows
// carries the Cycles shadows from the new dart and every dart already in place.
function throwDart(ctx,i,age){
 const [x,y,slope]=anchors[i]
 if(age<0){
  const d=-age*5.6
  for(let k=2;k>=0;k--){
   const travel=d+k*23
   ctx.globalAlpha=k ? .1 : 1
   layer(ctx,'flight'+i,travel,slope*travel+travel**2*.00009,1+travel*.00034,0,i)
  }
  return
 }
 ctx.save()
 ctx.beginPath();ctx.ellipse(x+14,y+6,32,6,.04,0,Math.PI*2);ctx.fillStyle='#0b070690';ctx.fill()
 layer(ctx,'flight'+i,0,0,1,.033*Math.sin(age*.092)*Math.exp(-age/56),i)
 ctx.restore()
}
function debris(ctx,i,t,look){
 if(t<0||t>158)return
 const [x,y]=anchors[i]
 ctx.save()
 for(let j=1;j<=18;j++){
  const a=j*2.4+i,v=.16+(j%7)*.092
  ctx.globalAlpha=(1-t/158)*.92
  ctx.strokeStyle=j%4?look.accent:look.text;ctx.lineWidth=1+j%3*.45
  ctx.beginPath()
  for(const dt of [t,t+5]){
   const u=x+dt*(.25+v*Math.cos(a)),w=y-dt*v*Math.sin(a)+.0014*dt*dt
   dt===t?ctx.moveTo(u,w):ctx.lineTo(u,w)
  }
  ctx.stroke()
 }
 ctx.restore()
}
function letters(ctx,word,x,y,px,width,fill,extrude,look){
 ctx.font=px+'px display, Impact, sans-serif'
 ctx.textAlign='center'
 if(extrude){
  ctx.fillStyle=look.shadow;ctx.fillText(word,x+4,y+10,width)
  ctx.fillStyle=look.trim;ctx.fillText(word,x+1,y+5,width)
 }
 ctx.fillStyle=fill;ctx.fillText(word,x,y,width)
}
function motif(ctx,look,t,rank){
 const n=rank>=3?14:rank>=2?9:5
 ctx.save();ctx.strokeStyle=look.accent;ctx.fillStyle=look.accent
 for(let j=0;j<n;j++){
  const x=455+(j*142)%620,y=23+(j*71)%307,k=ease((t-j*11)/180)
  ctx.globalAlpha=(.07+(j%4)*.05)*k
  ctx.lineWidth=2+j%3
  ctx.beginPath()
  if(look.shape==='bolt'){
   ctx.moveTo(x-25,y+11);ctx.lineTo(x+5,y-6);ctx.lineTo(x+1,y+3);ctx.lineTo(x+24,y-12)
  }else if(look.shape==='ice'){
   ctx.moveTo(x,y-8);ctx.lineTo(x+8,y);ctx.lineTo(x,y+8);ctx.lineTo(x-8,y);ctx.closePath()
  }else if(look.shape==='ember'){
   ctx.moveTo(x-5*k,y+13*k);ctx.quadraticCurveTo(x-5,y+1,x+8*k,y-11*k)
  }else if(look.shape==='orbit'){
   ctx.ellipse(x,y,12+j%3*4,4+j%4,-.65,0,Math.PI*2)
  }else ctx.arc(x,y,3+j%4*3,0,Math.PI*2)
  ctx.stroke()
 }
 ctx.restore()
}
export function paint(ctx,e,ms,look=themeLook(),lettered=true){
 const u=clamp(ms/(e.art==='three'?715:340)),group=e.art==='three',fly=e.art==='fly'
 const events=strikes(e),kick=recoil(events,ms)
 const el=ctx.canvas
 el.style.opacity=clamp(Math.min(ms/32,(e.duration-ms)/(e.label==='TRIPLE'?55:121)))
 ctx.setTransform(el.width/1120,0,0,el.height/360,0,0)
 ctx.fillStyle=look.base;ctx.fillRect(0,0,1120,360)
 const glow=ctx.createRadialGradient(564,135,8,564,135,448)
 glow.addColorStop(0,look.glow);glow.addColorStop(1,look.base)
 ctx.fillStyle=glow;ctx.fillRect(0,0,1120,360)
 ctx.save()
 ctx.translate(202-8*kick,155+4*kick)
 const zoom=1+.11*(1-ease(u*3))+.03*kick+.014*u
 ctx.scale(zoom,zoom);ctx.translate(-202,-155)
 if(fly){
  ctx.globalAlpha=.51;layer(ctx,'focus',-9-29*u,0,1.2)
  ctx.globalAlpha=1
  // A visit total identifies no particular beds. The dart stays in flight.
  const drift=523*(1-ease(ms/176))-18*u
  for(let k=2;k>=0;k--){
   ctx.globalAlpha=k ? .09*(1-ease(ms/184)) : 1
   if(e.label==='HIGH SCORE')layer(ctx,'flight1',drift+28*k-34,drift*.05+14,1.25+.05*u,-.44+.074*u,1)
   else layer(ctx,'flight2',drift+28*k-66,drift*.05+22,1.15+.033*u,-.135+.055*u)
  }
 }else{
  let settled=0
  while(settled<events.length&&ms-events[settled]>=118)settled++
  layer(ctx,group?['blank','first','pair','three'][settled]:settled?e.art:e.art==='green'?'emerald':'blank')
  for(let n=0;n<events.length;n++){
   const dt=ms-events[n],i=group?n:2
   if(dt>=-115&&n>=settled)throwDart(ctx,i,dt)
   debris(ctx,i,dt,look)
  }
 }
 ctx.restore()
 const fade=ctx.createLinearGradient(0,0,1120,0)
 fade.addColorStop(0,look.base+'55');fade.addColorStop(.13,look.base+'00');fade.addColorStop(.48,look.base+'00')
 fade.addColorStop(.68,look.panel);fade.addColorStop(1,look.base)
 ctx.fillStyle=fade;ctx.fillRect(0,0,1120,360)
 motif(ctx,look,ms,e.rank)
 if(lettered)words(ctx,e,ms,look)
}
const strikes=e=>e.art==='three'?[117,309,508]:e.cue==='triple'?[71]:[124]
function recoil(events,ms){
 const age=ms-(events.filter(t=>t<=ms).at(-1)??-999)
 return Math.exp(-age/52)*Math.sin(age*.078)
}
// Maps the lettering area of the wide frame onto the lower part of the portrait one.
function stackWords(ctx){
 const x=680/465,y=406/360
 ctx.setTransform(x,0,0,y,110-655*x,450)
}
function words(ctx,e,ms,look){
 const accent=look.tone,kick=recoil(strikes(e),ms)
 ctx.save()
 ctx.translate(900+32*(1-ease(ms/95)),185)
 ctx.transform(1,0,-.078,1,0,0)
 const pop=1+.04*kick
 ctx.scale(pop,pop)
 const ink=ctx.createLinearGradient(0,-70,0,96)
 ink.addColorStop(0,look.text);ink.addColorStop(.82,look.text);ink.addColorStop(1,look.tone)
 const named=e.label==='MATCH WINNER'||e.label==='LEG WON'
 const compact=named||e.value.length>5
 letters(ctx,e.label,0,-96,e.label==='TRIPLE'?83:62,325,accent,false,look)
 letters(ctx,e.value,0,compact?52:99,compact?(e.value.length>16?58:e.value.length>9?86:126):248,337,ink,true,look)
 ctx.fillStyle=accent;ctx.fillRect(-142,131,284*ease(ms/146),6)
 ctx.restore()
}
