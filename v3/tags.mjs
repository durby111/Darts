export // Warnings compare case-insensitively. The original doubles engine still pairs
// exact trimmed tags and excludes standby players from the two-person cap.
function tagFlags(roster){
 const matches=new Map(),active=new Map()
 return roster.map((p,i)=>{
  const tag=p.tag.trim(),key=tag.toLowerCase()
  if(!tag)return null
  const seen=matches.get(key)||[]
  const count=seen.length+1
  const exact=(active.get(tag)||0)+(p.standby?0:1)
  active.set(tag,exact)
  const earlier=seen.map(x=>x.name).join(', ')
  const different=seen.some(x=>x.tag!==tag)
  seen.push({id:p.id,tag,name:p.name,standby:p.standby})
  matches.set(key,seen)
  if(count<2)return null
  const over=count>2,blocked=!p.standby&&exact>2
  const message=(over?`Over limit · “${tag}” used ${count} times. Max 2 per team.`:`Duplicate tag “${tag}” · also used by ${earlier}.`)+(different?' Capitalization differs. Only exact tags pair.':'')+(blocked?' Change this tag or use standby.':'')
  return {i,message,over,blocked,signature:JSON.stringify(seen)}
 })
}

