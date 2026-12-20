import {createServer} from 'node:http'
import {once} from 'node:events'
import {isDeepStrictEqual as equal} from 'node:util'

// Fixed, synthetic provider snapshots. The ledger is separate from the adapter.
const common = {order:'NW-17', status:'paid', currency:'INR'}
const snapshots = {
  v1: {...common, amount:1500, customer_id:'0012', billing_city:'Pune'},
  v2: {...common, amount:150000, customer:{id:'0012',billing:{city:'Pune'},shipping:{city:'Mumbai'}}},
  unknown: {...common, amount:1500}
}
const expected = {
  invoice:150000, checkout:{id:'0012', city:'Pune'}, notification:'NW-17 paid'
}
export const original = {
  invoice: data=>data.amount*100,
  checkout: data=>({id:data.customer_id,city:data.billing_city}),
  notification: data=>data.order+' '+data.status
}
// Trusted reference only. No model-generated code is loaded into this process.
export const reference = {
  invoice: (data,v)=>{
    if(v==='v1')return data.amount*100
    return v==='v2'?data.amount:null
  },
  checkout: (data,v)=>v==='v2'?{id:data.customer.id,city:data.customer.billing.city}:original.checkout(data),
  notification: original.notification
}
export function compare(name, first, second, candidate){
  const run=(fn,payload,v)=>fn(structuredClone(payload),v)
  const truth=expected[name]
  const before=run(original[name],first,'v1')
  if(!equal(before,truth)) return {name,decision:'blocked',reason:'baseline mismatch',before,truth}
  const changed=run(original[name],second,'v2')
  if(equal(changed,truth)) return {name,decision:'unaffected',before,changed}
  const rollback=run(candidate,first,'v1')
  const after=run(candidate,second,'v2')
  const decision=equal(rollback,truth)&&equal(after,truth)?'compatible':'reject'
  return {name,decision,truth,before,changed,rollback,after}
}
export async function replay(){
  const server=createServer((req,res)=>{
    const key=req.url.slice(1)
    if(!Object.hasOwn(snapshots,key)) return res.writeHead(404).end()
    const headers={'Content-Type':'application/json'}
    if(key!=='unknown') headers['X-API-Version']=key
    res.writeHead(200,headers).end(JSON.stringify(snapshots[key]))
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  try{
    const read=async key=>{
      const res=await fetch('http://127.0.0.1:'+server.address().port+'/'+key,{signal:AbortSignal.timeout(3000)})
      const version=res.headers.get('x-api-version')
      if(!res.ok||version!==(key==='unknown'?null:key)) throw Error('Invalid replay response')
      return {version,data:await res.json()}
    }
    const [first,second,unknown]=await Promise.all(Object.keys(snapshots).map(read))
    const results=Object.keys(original).map(name=>compare(name,first.data,second.data,reference[name]))
    const value=reference.invoice(unknown.data,unknown.version)
    results.push({name:'invoice without version',decision:value===null?'review':'reject',amount:unknown.data.amount,value})
    return {source:'synthetic HTTP replay / hand-written reference',publish:false,results}
  } finally {server.close()}
}
if(process.argv[1]===import.meta.filename){
  const report=await replay()
  console.log(JSON.stringify(report,null,2))
  if(report.results.some(r=>['reject','blocked'].includes(r.decision))) process.exitCode=1
}
