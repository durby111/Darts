// Fullscreen is user-initiated browser state, never scorer/match state.
const active=()=>!!(document.fullscreenElement||document.webkitFullscreenElement);
export const fullLabel=()=>active()?'Exit full screen':'Full screen';
const enterPath='M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5';
const exitPath='M3 8h5V3m8 0v5h5M8 21v-5H3m13 5v-5h5';
const icon=()=>`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${active()?exitPath:enterPath}"/></svg>`;
export function fullButton(){return `<button type="button" class="blake-fullscreen-btn" data-blake-fullscreen aria-pressed="${active()}" aria-label="${fullLabel()}" title="${fullLabel()}">${icon()}</button>`}
let timer,busy=false;
export function syncFull(){
 document.querySelectorAll('[data-blake-fullscreen]').forEach(b=>{
  const label=fullLabel();b.setAttribute('aria-label',label);b.setAttribute('title',label);b.setAttribute('aria-pressed',String(active()));b.innerHTML=icon();
 });
 document.querySelectorAll('[data-do="toggleFull"]').forEach(b=>{b.textContent=fullLabel();b.setAttribute('aria-pressed',String(active()))});
}
function notice(message){
 let status=document.getElementById('blakeFullscreenStatus');
 if(!status){status=document.createElement('div');status.id='blakeFullscreenStatus';status.setAttribute('role','status');status.setAttribute('aria-live','polite');document.body.append(status)}
 clearTimeout(timer);status.textContent=message;timer=setTimeout(()=>{status.textContent=''},6500);
}
export async function toggleFull(){
 if(busy)return;
 const el=document.documentElement,isActive=active();
 const fn=isActive?(document.exitFullscreen||document.webkitExitFullscreen):(el.requestFullscreen||el.webkitRequestFullscreen);
 if(!fn||(!isActive&&document.fullscreenEnabled===false&&document.webkitFullscreenEnabled!==true)){
  notice('Full screen is unavailable in this browser. Try opening BlakeOut in your main browser or adding it to your Home Screen. Your game is unchanged.');return;
 }
 busy=true;
 try{await fn.call(isActive?document:el);syncFull()}catch{notice('This browser did not allow full screen. Your game is unchanged.')}
 finally{busy=false}
}
for(const name of ['fullscreenchange','webkitfullscreenchange','scorerRendered'])document.addEventListener(name,syncFull);
document.addEventListener('click',e=>{if(e.target.closest?.('[data-blake-fullscreen]'))toggleFull()});
syncFull();
