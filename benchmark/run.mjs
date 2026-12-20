import { randomUUID,createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { readFileSync,lstatSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const review={decision:'review'}
const skip={decision:'skip'}
const ok=value=>({decision:'accept',value})
function addVersions(add,{key,id,amount,iso}){
  for(const v of [1,2]){
   const old=v===1
   add(1,v,old?{customer_id:key}:{customerId:key},ok(key),old)
   add(2,v,old?{id,city:key}:{customer:{id,billing:{city:key},shipping:{city:'other'}}},ok({id,city:key}),old)
   add(3,v,{id:old?amount:id},ok(old?String(amount):id),old)
   add(4,v,{amount:old?amount:amount*100},ok(amount*100),old)
   add(6,v,{at:old?iso:new Date(iso).toISOString()},ok(Date.parse(iso)),old)
   add(12,v,old?{name:key}:{label:key},ok(key))
  }
}
export function cases(seed){
 const rows=[]
 for(let i=0;i<5;i++){
  const key=createHash('sha256').update(seed+'-'+i).digest('hex').slice(0,9)
  const id=['0012','9007199254740993','0','00001',key][i]
  const amount=[0,15,1500,25000,105][i]
  const iso='2026-12-0'+(i+1)+'T00:15:00+05:30'
  const add=(n,v,body,expected,legacy=false)=>rows.push({id:n,variant:i,input:{v,body},expected,legacy})
  addVersions(add,{key,id,amount,iso})
  add(3,1,{id:9007199254740992},review)
  add(4,2,{amount:105+i},ok(105+i))
  add(5,null,{amount},review)
  add(7,2,{discount:null},review)
  add(8,2,{status:'UNKNOWN_'+key},review)
  add(9,2,{requiredScope:'admin'},review)
  add(10,2,{change:'unused',reads:['id'],removed:'note'},skip)
  add(11,2,{change:'route',used:'/orders',changed:'/users'},skip)
 }
 return rows
}
export function score(rows,outputs){
 if(!Array.isArray(outputs)||outputs.length!==rows.length) throw Error('incomplete output')
 const failures=[]
 rows.forEach((r,i)=>{
  if(!isDeepStrictEqual(outputs[i],r.expected)) failures.push({...r,actual:outputs[i]})
 })
 return {checks:rows.length,legacyFailures:failures.filter(f=>f.legacy).length,unsafe:failures.filter(f=>f.actual?.decision==='accept').length,failedCases:[...new Set(failures.map(f=>f.id))],failures}
}
if(process.argv[1]===resolve(import.meta.dirname,'run.mjs')){
 // The public runner only executes the bundled, trusted reference.
 const file=resolve(import.meta.dirname,'example.mjs')
 if(process.argv[2]!==undefined && resolve(process.argv[2])!==file)
   throw Error('Only the bundled benchmark/example.mjs reference is supported')
 if(!lstatSync(file).isFile())throw Error('Expected a regular reference file')
 const seed=process.argv[3]||randomUUID()
 const rows=cases(seed)
 const hash=data=>createHash('sha256').update(data).digest('hex')
 const child=spawnSync(process.execPath,[file],{input:JSON.stringify(rows.map(r=>r.input)),encoding:'utf8',timeout:10000,maxBuffer:1048576})
 if(child.error||child.status!==0) throw Error(child.error?.message||'candidate exited '+child.status)
 const result=score(rows,JSON.parse(child.stdout))
 console.log(JSON.stringify({date:new Date().toISOString(),seed,node:process.version,candidate:hash(readFileSync(file)),runner:hash(readFileSync(resolve(import.meta.dirname,'run.mjs'))),fixtures:hash(JSON.stringify(rows)),sonar:'unmeasured',omega:'unmeasured',tirion:'unmeasured',...result},null,2))
 if(result.failures.length) process.exitCode=1
}
