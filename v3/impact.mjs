import * as Audio from './arcade.mjs?v=20261225-cheer'
// Effects consume only the new throw or committed log row, never a score snapshot.
const greenBeds=new Set([1,4,6,15,17,19,16,11,9,5])
const clamp=x=>Math.max(0,Math.min(1,x))
const ease=x=>1-(1-clamp(x))**3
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
  const label=d.label?.match(/^T(\d{1,2})$/)
  const effect=triple(d,label?.[1])
  if(effect)return effect
 }
}
export function scoreEffect(row,{checkout=false,x01=false,blake=false}={}){
 if(!row||row.bust||row.note?.startsWith('Over by'))return
 const n=row.points
 if(blake)return {label:'BLAKEOUT',value:'D-BULL',art:'fly',size:.96,duration:3200,cue:'out',rank:5}
 if(!Number.isFinite(n)||n<=0)return
 if(!checkout&&x01&&n>=85&&n<100)return {label:'GOOD VISIT',value:String(n),art:'fly',size:.44+(n-85)*.01,duration:1250+(n-85)*13,cue:'triple',rank:1}
 if(!checkout&&n<100)return
 const max=n===180&&x01&&row.darts===3,high=n>=140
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
export function winEffect(name){
 return {label:'MATCH WINNER',value:String(name||'WIN').trim().slice(0,32)||'WIN',art:'fly',size:1,duration:3200,cue:'out',rank:5}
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
 Audio.silence()
}
const dim='radial-gradient(ellipse at center,#031122b0 18%,#01081250 100%)'
// Full-viewport framing without a modal or fullscreen permission. Use a stacked
// rendition on portrait screens so the score or winning name stays readable.
function place(canvas,e,veil){
 const tall=innerHeight>innerWidth*1.02&&e.rank>=2
 const portion=e.rank===1?.33+.14*e.size:e.rank===2?.62+.24*e.size:e.rank===3?.78+.15*e.size:.98
 const max=Math.min(innerWidth*portion,innerHeight*(tall?1.09:2.62),e.rank===1?380:1480)
 const ratio=tall?1.05:1120/360
 let wide=e.rank===1?Math.min(innerWidth-24,Math.max(215,max)):max
 if(e.rank===5){
  // Sit under the "… wins" heading so both can be read. On screens too short for
  // that, stay centered and dim the page fully rather than cover half a heading.
  const heading=document.querySelector('.finish h1')?.getBoundingClientRect()
  const top=heading?Math.max(0,heading.bottom)+14:0
  const room=(innerHeight-top-14)*ratio
  const below=!!heading&&room>=wide*.6
  if(below)wide=Math.min(wide,room)
  veil.style.placeItems=below?'start center':'center'
  veil.style.paddingTop=below?top+'px':'0'
  veil.style.background=below?`linear-gradient(#01081233 ${top-14}px,#031122b0 ${top+50}px)`
   :heading?'radial-gradient(ellipse at center,#16283c,#060c14)':dim
 }
 Object.assign(canvas.style,{width:Math.round(wide)+'px',height:Math.round(wide/ratio)+'px'})
 canvas.dataset.portrait=String(tall)

}
export function reposition(){
 if(current?.canvas)place(current.canvas,current.e,current.veil)
}
if(typeof window!=='undefined'){
 let queued=false
 const update=()=>{if(!current?.canvas||queued)return;queued=true;requestAnimationFrame(()=>{queued=false;reposition()})}
 window.addEventListener('scroll',update,{passive:true})
 window.addEventListener('resize',update)
 window.addEventListener('pagehide',stop)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
}
export function celebrate(e,enabled,sound=false){
 if(!e||(!enabled&&!sound)||document.hidden)return
 const now=performance.now()
 if(current&&now<current.until&&current.e.rank>=e.rank)return
 stop()
 const run=current={e,until:now+e.duration}
 timer=setTimeout(stop,e.duration)
 if(sound)Audio.play(e.cue,now)
 if(!enabled)return
 try{
  prepare(true)
  const canvas=document.createElement('canvas')
  const ctx=canvas.getContext('2d',{alpha:false})
  if(!ctx)return
  canvas.setAttribute('aria-hidden','true')
  canvas.dataset.impact=e.label
  canvas.dataset.cue=e.cue
  const veil=document.createElement('div')
  veil.className='blake-impact-stage'
  veil.setAttribute('aria-hidden','true')
  veil.style.cssText='position:fixed;inset:0;display:grid;place-items:center;z-index:29;pointer-events:none;user-select:none;background:'+dim+';opacity:0'
  if(e.rank===1){
   veil.style.background='none'
   veil.style.placeItems='start end'
   veil.style.padding='max(64px, calc(env(safe-area-inset-top) + 55px)) 12px 0 0'
  }else if(e.rank===2){
   veil.style.background='radial-gradient(ellipse at center,#0311227d 16%,#01081216 100%)'
  }
  canvas.style.cssText='pointer-events:none;border-radius:clamp(9px,2vw,24px);box-shadow:0 24px 90px #000b,0 0 0 2px #e6ffb599,0 0 32px #c8ff5440;opacity:0'
  place(canvas,e,veil)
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
     paint(artCtx,e,at,!tall)
     const alpha=art.style.opacity
     canvas.style.opacity='1';veil.style.opacity=alpha
     if(tall){
      ctx.fillStyle='#141f2e';ctx.fillRect(0,0,w,h)
      ctx.drawImage(art,0,0,640,360,0,0,w,506)
      const fade=ctx.createLinearGradient(0,430,0,510)
      fade.addColorStop(0,'#141f2e00');fade.addColorStop(1,'#141f2e')
      ctx.fillStyle=fade;ctx.fillRect(0,430,w,80)
      // Letter directly onto the stacked frame, last: a pasted crop left a visible
      // panel edge and stray artwork behind the title.
      stackWords(ctx)
      words(ctx,e,at)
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
function debris(ctx,i,t){
 if(t<0||t>158)return
 const [x,y]=anchors[i]
 ctx.save()
 for(let j=1;j<=18;j++){
  const a=j*2.4+i,v=.16+(j%7)*.092
  ctx.globalAlpha=(1-t/158)*.92
  ctx.strokeStyle=j%4?'#f4d19c':'#fff6dc';ctx.lineWidth=1+j%3*.45
  ctx.beginPath()
  for(const dt of [t,t+5]){
   const u=x+dt*(.25+v*Math.cos(a)),w=y-dt*v*Math.sin(a)+.0014*dt*dt
   dt===t?ctx.moveTo(u,w):ctx.lineTo(u,w)
  }
  ctx.stroke()
 }
 ctx.restore()
}
function letters(ctx,word,x,y,px,width,fill,extrude){
 ctx.font=px+'px display, Impact, sans-serif'
 ctx.textAlign='center'
 if(extrude){
  ctx.fillStyle='#14232f';ctx.fillText(word,x+4,y+10,width)
  ctx.fillStyle='#607383';ctx.fillText(word,x+1,y+5,width)
 }
 ctx.fillStyle=fill;ctx.fillText(word,x,y,width)
}
export function paint(ctx,e,ms,lettered=true){
 const u=clamp(ms/(e.art==='three'?715:340)),group=e.art==='three',fly=e.art==='fly'
 const events=strikes(e),kick=recoil(events,ms)
 const el=ctx.canvas
 el.style.opacity=clamp(Math.min(ms/32,(e.duration-ms)/(e.label==='TRIPLE'?55:121)))
 ctx.setTransform(el.width/1120,0,0,el.height/360,0,0)
 ctx.fillStyle='#060c14';ctx.fillRect(0,0,1120,360)
 const glow=ctx.createRadialGradient(564,135,8,564,135,448)
 glow.addColorStop(0,e.rank>=4?'#8a6339':e.rank>=2?'#3d8295':'#375570');glow.addColorStop(1,'#101c2b')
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
   debris(ctx,i,dt)
  }
 }
 ctx.restore()
 const fade=ctx.createLinearGradient(0,0,1120,0)
 fade.addColorStop(0,'#0005');fade.addColorStop(.13,'#0000');fade.addColorStop(.54,'#06111b00')
 fade.addColorStop(.7,'#152437ef');fade.addColorStop(1,'#141f2e')
 ctx.fillStyle=fade;ctx.fillRect(0,0,1120,360)
 // A restrained ring of confetti, drawn once at the settled state for reduced motion.
 // Keep the large score/name area clear and add more pieces only for larger achievements.
 const colors=palette(e)
 const count=[0,6,20,32,56,72][e.rank]||0
 const burst=ease(Math.max(0,Math.min(1,(ms-70)/260)))
 ctx.save()
 for(let i=0;i<count;i++){
  const angle=i*2.39996,rad=0.48+((i*31)%97)/190
  const x=318+Math.cos(angle)*rad*305*burst
  const y=180+Math.sin(angle)*rad*169*burst
  ctx.save();ctx.translate(x,y);ctx.rotate(i*1.9+burst*.55)
  ctx.globalAlpha=.42+.38*(i%3)/2
  ctx.fillStyle=colors[i%colors.length]
  ctx.fillRect(-2,-4,e.rank>=4?7:4,e.rank>=4?12:8)
  ctx.restore()
 }
 ctx.restore()
 if(lettered)words(ctx,e,ms)
}
const strikes=e=>e.art==='three'?Audio.strikes('max'):e.cue==='max'?[124]:Audio.strikes(e.cue)
function recoil(events,ms){
 const age=ms-(events.filter(t=>t<=ms).at(-1)??-999)
 return Math.exp(-age/52)*Math.sin(age*.078)
}
const tone=e=>e.label==='CHECKOUT'||e.label==='BLAKEOUT'||e.label==='MATCH WINNER'?'#deff71':e.art==='three'||e.size>.80?'#ffd16b':'#85f7ff'
const palette=e=>[tone(e),'#fef6cf','#ff8fb2','#71e9fb','#fff']
// Maps the lettering area of the wide frame onto the lower part of the portrait one.
function stackWords(ctx){
 const x=680/465,y=406/360
 ctx.setTransform(x,0,0,y,110-655*x,450)
}
function words(ctx,e,ms){
 const accent=tone(e),colors=palette(e),kick=recoil(strikes(e),ms)
 ctx.save()
 // Small bright accents frame the value but stay clear of the title and digits.
 for(let i=0;i<Math.max(1,e.rank*3);i++){
  const x=668+i*433/Math.max(1,e.rank*3-1)
  ctx.globalAlpha=.56
  ctx.fillStyle=colors[i%colors.length]
  ctx.fillRect(x,10+(i%3)*5,4,5+(i%3)*2)
 }
 ctx.restore()
 ctx.save()
 ctx.translate(900+32*(1-ease(ms/95)),185)
 ctx.transform(1,0,-.078,1,0,0)
 const pop=1+.04*kick
 ctx.scale(pop,pop)
 const ink=ctx.createLinearGradient(0,-70,0,96)
 ink.addColorStop(0,'#ffffff');ink.addColorStop(.58,'#f6fbff');ink.addColorStop(1,'#c4d9ec')
 letters(ctx,e.label,0,-96,e.label==='TRIPLE'?83:62,325,accent,false)
 letters(ctx,e.value,0,e.label==='MATCH WINNER'?52:99,e.label==='MATCH WINNER'?(e.value.length>16?58:e.value.length>9?86:126):248,337,ink,true)
 ctx.fillStyle=accent;ctx.fillRect(-142,131,284*ease(ms/146),6)
 ctx.restore()
}
