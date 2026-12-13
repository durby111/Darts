// This controller owns only the displayed transform. It never edits the event.
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n))
export function bracketCamera(width,height){
 let w,h,min,z=1,x=0,y=0
 function limit(v,space,size){
  // Keep the Fit gutters available as we zoom. Re-centering on every move
  // would detach an off-center pinch from its target until the axis filled.
  const margin=(space-size*min)/2
  return z===min?margin:clamp(v,space-size*z-margin,margin)
 }
 function place(scale,left,top){
  z=scale
  x=limit(left,w,width)
  y=limit(top,h,height)
 }
 function fit(){place(min,(w-width*min)/2,(h-height*min)/2)}
 function resize(a,b){
  if(a===w&&b===h||a<20||b<20)return
  w=a;h=b;min=Math.min((w-16)/width,(h-16)/height,1)
  fit()
 }
 function zoom(scale,px=w/2,py=h/2,toX=px,toY=py){
  const next=clamp(scale,min,4),ratio=next/z
  place(next,toX-(px-x)*ratio,toY-(py-y)*ratio)
 }
 function center(px,py,scale=z){
  const next=clamp(scale,min,4)
  place(next,w/2-px*next,h/2-py*next)
 }
 return {resize,fit,zoom,center,pan:(dx,dy)=>place(z,x+dx,y+dy),get state(){return {z,x,y,w,h,min}}}
}

export function mountMap(view,prior){
 const canvas=view.querySelector('.mapCanvas')
 const meter=view.parentElement.querySelector('.mapPercent')
 const camera=bracketCamera(canvas.offsetWidth,canvas.offsetHeight)
 const pointers=new Map()
 let dragged=false,origin
 function paint(){
  const {x,y,z,min}=camera.state
  canvas.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+z+')'
  // Canvas transforms also shrink SVG strokes. Keep overview branches visible.
  canvas.style.setProperty('--rule',Math.max(1.45,1.15/z)+'px')
  canvas.style.setProperty('--dash',Math.max(5,3/z)+'px')
  meter.textContent=Math.round(z*100)+'%'
  meter.closest('.mapToolbar').querySelector('[data-do="zoom:fit"]').classList.toggle('on',z===min)
 }
 function reveal(){
  requestAnimationFrame(()=>{if(view.isConnected)view.scrollIntoView({block:'nearest'})})
 }
 function resize(){
  const {w,h}=camera.state
  camera.resize(view.clientWidth,view.clientHeight)
  if(w&&(w!==view.clientWidth||h!==view.clientHeight))reveal()
  paint()
 }
 resize()
 if(prior&&prior.w===view.clientWidth&&prior.h===view.clientHeight&&prior.z!==prior.min){
  camera.center((prior.w/2-prior.x)/prior.z,(prior.h/2-prior.y)/prior.z,prior.z)
  paint()
 }
 const observer=new ResizeObserver(resize)
 observer.observe(view)
 function focusCard(card,scale){
  camera.center(card.offsetLeft+card.offsetWidth/2,card.offsetTop+card.offsetHeight/2,scale)
 }
 function command(action,key){
  const {z}=camera.state
  if(action==='jump'){
   const card=canvas.querySelector('[data-jump="'+key+'"]')
   if(card)camera.center(card.offsetLeft-72,card.offsetTop+23,Math.max(1,Math.min(z,1.1)))
  }else if(key==='fit')camera.fit()
  else {
   camera.zoom(key==='reset'?1:z*(key==='in'?1.5:1/1.5))
   // The center of a large elimination tree may be empty. Keep a game
   // visible on button zoom. A pointer gesture always owns its own anchor.
   const {w,h,x,y,z:next}=camera.state
   const cards=[...canvas.querySelectorAll('.mapGame')]
   const offset=card=>Math.max(Math.abs((card.offsetLeft+42)*next+x-w/2)/w,Math.abs((card.offsetTop+23)*next+y-h/2)/h)
   if(cards.length&&next>z&&cards.every(c=>offset(c)>.45))focusCard(cards.sort((a,b)=>offset(a)-offset(b))[0],next)
  }
  paint()
  reveal()
 }
 function point(e){
  const box=view.getBoundingClientRect()
  return {x:e.clientX-box.left-view.clientLeft,y:e.clientY-box.top-view.clientTop}
 }
 function span(){
  const [a,b]=pointers.values()
  if(!b)return {...a,length:1}
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,length:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}
 }
 view.addEventListener('pointerdown',e=>{
  if(e.button!==0||pointers.size>=2)return
  if(!pointers.size){dragged=false;origin=point(e)}
  else dragged=true
  pointers.set(e.pointerId,point(e))
  // Preserve native activation of Score/Resume on a stationary tap.
  const target=e.target.closest('button')||view
  try{target.setPointerCapture(e.pointerId)}catch{}
  view.classList.add('dragging')
 })
 view.addEventListener('pointermove',e=>{
  if(!pointers.has(e.pointerId))return
  const p=point(e)
  if(!dragged&&Math.hypot(p.x-origin.x,p.y-origin.y)<5)return
  dragged=true
  const before=span()
  pointers.set(e.pointerId,p)
  const after=span()
  camera.zoom(camera.state.z*after.length/before.length,before.x,before.y,after.x,after.y)
  paint()
 })
 function release(e){
  if(!pointers.delete(e.pointerId))return
  if(!pointers.size)view.classList.remove('dragging')
 }
 for(const event of ['pointerup','pointercancel','lostpointercapture'])view.addEventListener(event,release)
 view.addEventListener('click',e=>{
  if(dragged&&e.detail){e.preventDefault();e.stopPropagation()}
 },true)
 view.addEventListener('wheel',e=>{
  const {z,h}=camera.state
  const unit=e.deltaMode===1?16:e.deltaMode===2?h:1
  const dx=e.deltaX*unit,dy=e.deltaY*unit
  if(e.ctrlKey||e.metaKey||(!dx&&!e.shiftKey&&Math.abs(dy)>=50&&Number.isInteger(dy))){
   const p=point(e)
   camera.zoom(z*Math.exp(clamp(-dy*(e.ctrlKey ? .01 : .003),-.6,.6)),p.x,p.y)
  }else{
   const {x,y}=camera.state
   camera.pan(e.shiftKey&&!dx?-dy:-dx,e.shiftKey?0:-dy)
   if(camera.state.x===x&&camera.state.y===y)return
  }
  e.preventDefault()
  paint()
 },{passive:false})
 view.addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey)return
  const delta={ArrowLeft:[90,0],ArrowRight:[-90,0],ArrowUp:[0,90],ArrowDown:[0,-90]}[e.key]
  const key={'+':'in','=':'in','-':'out','0':'fit',Home:'fit','1':'reset'}[e.key]
  if(delta){camera.pan(...delta);paint()}
  else if(key)command('zoom',key)
  else return
  e.preventDefault()
 })
 view.addEventListener('focusin',e=>{
  if(!pointers.size&&e.target.matches('button.mapGame:focus-visible')){
   focusCard(e.target,Math.max(1,camera.state.z))
   paint()
  }
 })
 return {command,snapshot:()=>camera.state,destroy:()=>observer.disconnect()}
}
