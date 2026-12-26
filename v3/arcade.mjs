// Original mono PCM. One source per accepted event, including all three impacts
// of a maximum. No samples, remote files or playback queue.
const designs={
 triple:{hits:[71],notes:[[102,988,88,.115]],length:220},
 ton:{hits:[124],notes:[[147,523,85,.16],[213,784,143,.17]],length:380},
 high:{hits:[124],notes:[[143,587,96,.17],[205,740,107,.17],[266,1175,183,.18]],length:640},
 max:{hits:[117,309,508],notes:[[139,523,124,.13],[328,784,133,.17],[526,1047,162,.19],[590,1319,148,.13],[651,1568,196,.13],[651,784,196,.105]],length:1080},
 out:{hits:[124],notes:[[153,880,96,.18],[226,659,98,.15],[304,1319,240,.135],[304,880,192,.11],[304,440,218,.12]],length:900}
}
export const strikes=cue=>designs[cue].hits
export function samples(cue,rate=32000){
 const {hits,notes,length}=designs[cue],tau=2*Math.PI,out=new Float32Array(Math.ceil(rate*length/1000))
 let seed=713
 const noise=()=>((seed=Math.imul(seed,1664525)+1013904223|0)/2147483648)
 const wave=(at,ms,fn)=>{
  const start=Math.round(at*rate/1000),n=Math.round(ms*rate/1000)
  for(let i=0;i<n;i++)out[start+i]+=fn(i/rate)*Math.min(1,(n-i)*500/rate)
 }
 for(const [j,at] of hits.entries()){
  const gain=hits.length===3?.74+j*.13:cue==='triple'?.82:1
  let lo=0
  wave(at,128,t=>{
   const n=noise()
   lo+=.35*(n-lo)
   // A dry sisal strike, the compressed board's low resonance and a short steel tick.
   const dart=.41*(n-lo)*Math.exp(-t*700)+.37*lo*Math.exp(-t*137)
   const board=.43*Math.sin(tau*((147+j*6)*t+1.03*(1-Math.exp(-t*76))))*Math.exp(-t*49)
   const shaft=(.18*Math.sin(tau*413*t)+.10*Math.sin(tau*2641*t))*Math.exp(-t*109)
   return gain*Math.min(1,t*6100)*(dart+board+shaft)
  })
 }
 for(const [at,hz,ms,vol] of notes)wave(at,ms,t=>{
  const u=t*1000/ms,a=tau*hz*(t-.00038*(1-Math.exp(-t*152)))
  const envelope=Math.min(1,420*t)*(1-u)**1.65
  return vol*envelope*(Math.sin(a)+.28*Math.sin(2*a)+.18*Math.sin(3*a)+.065*Math.sin(5*a))
 })
 // Original miniature applause/cheer: filtered noise and overlapping voiced-like
 // formants, not a recording or a tune. Reserved for high scores, maximums and wins.
 if(['high','max','out'].includes(cue)){
  const at=cue==='max'?528:cue==='out'?242:285
  const duration=cue==='high'?320:cue==='max'?510:625
  const gain=cue==='high'?.035:cue==='max'?.072:.088
  let lo=0,mid=0
  wave(at,duration,t=>{
   const n=noise(),u=t*1000/duration
   lo+=.12*(n-lo);mid+=.035*(lo-mid)
   const envelope=Math.min(1,t*22)*(1-u)**1.2
   const voices=(Math.sin(tau*(570*t+48*t*t))+.4*Math.sin(tau*(923*t-56*t*t))+.34*Math.sin(tau*(1192*t+30*t*t)))*(.52+.48*Math.sin(tau*15*t)**2)
   const clap=(n-lo)*(.35+.65*Math.sin(tau*11*t)**4)
   return gain*envelope*(voices*.52+clap*1.5+(lo-mid)*2)
  })
 }
 for(let i=0;i<out.length;i++)out[i]=.87*Math.tanh(out[i]*1.34)
 return out
}
let ctx,playing
const buffers=new Map()
export function wake(event){
 if(!event.isTrusted)return
 try{
  if(!ctx||ctx.state==='closed'){
   const Audio=window.AudioContext||window.webkitAudioContext
   if(!Audio)return
   ctx=new Audio({latencyHint:'interactive'})
   buffers.clear()
  }
  if(ctx.state!=='running')ctx.resume().catch(()=>{})
 }catch{} // Blocked or unsupported audio must never interrupt scoring.
}
export function silence(){
 const old=playing
 playing=null
 if(!old)return
 try{
  const now=ctx.currentTime
  old.gain.gain.setTargetAtTime(0,now,.001)
  old.src.stop(now+.006)
 }catch{}
}
export function play(cue,start=performance.now()){
 if(!ctx||!designs[cue])return
 silence()
 const current=playing={}
 const send=()=>{
  if(playing!==current||document.hidden||ctx.state!=='running'||performance.now()-start>100)return
  try{
   let buffer=buffers.get(cue)
   if(!buffer){
    const data=samples(cue)
    buffer=ctx.createBuffer(1,data.length,32000)
    buffer.copyToChannel(data,0)
    buffers.set(cue,buffer)
   }
   const src=current.src=ctx.createBufferSource(),gain=current.gain=ctx.createGain()
   src.buffer=buffer;src.connect(gain);gain.connect(ctx.destination)
   src.onended=()=>{src.disconnect();gain.disconnect();if(playing===current)playing=null}
   // Align the transient with contact even if the display frame arrived late.
   const offset=Math.max(0,(performance.now()-start)/1000)
   src.start(0,Math.min(offset,designs[cue].hits[0]/1000-.003))
  }catch{}
 }
 if(ctx.state==='running')send()
 else requestAnimationFrame(send)
}

