import {discover} from './discover.mjs'

function matches(route,consumer){
  const parts=consumer.path.split('/')
  const pattern=route.path.split('/')
  return route.method===consumer.method && parts.length===pattern.length &&
    pattern.every((s,i)=>s===parts[i]||(/^:\w+$/.test(s)&&parts[i].length>0))
}
export function impact(before,after){
  const base=discover(before),next=discover(after)
  const unknown=[...base.unknown.map(x=>({...x,side:'base'})),...next.unknown.map(x=>({...x,side:'head'}))]
  const changes=base.endpoints.map(route=>{
    const candidates=next.endpoints.filter(n=>matches(n,route))
    const current=candidates.length===1?candidates[0]:null
    const removed=route.fields&&current?.fields?route.fields.filter(k=>!current.fields.includes(k)):null
    return {route,current,removed}
  })
  const counts=new Map()
  const key=c=>JSON.stringify([c.file,c.line])
  for(const c of base.consumers)counts.set(key(c),(counts.get(key(c))??0)+1)
  const findings=base.consumers.map(consumer=>{
    if(counts.get(key(consumer))>1)return {consumer,status:'review',reason:'multiple fetch calls share a fixture location'}
    const hits=changes.filter(x=>matches(x.route,consumer))
    if(hits.length!==1)return {consumer,status:'review',reason:'missing or ambiguous baseline route'}
    const {route,current,removed}=hits[0]
    const evidence={consumer,route,current}
    if(!current||!removed||!consumer.fields||unknown.length)
      return {...evidence,status:'review',reason:'incomplete route, response or usage evidence'}
    const broken=removed.filter(k=>consumer.fields.includes(k))
    if(broken.length)return {...evidence,status:'affected',broken}
    if(consumer.fields.some(k=>!route.fields.includes(k)))return {...evidence,status:'review',reason:'baseline field missing'}
    return {...evidence,status:'no detected removal'}
  })
  return {scope:'baseline consumers vs candidate provider, top-level field removals only',changes,findings,unknown}
}
