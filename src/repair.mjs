import {createHash,randomUUID} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {isolated,runtimeDigest} from './isolate.mjs'
import {generate} from './tirion.mjs'

const checkoutOriginal='export function adapt({v,body}) { return {decision:"accept",value:{id:body.customer_id,city:body.billing_city}} }'
const digest=value=>createHash('sha256').update(value).digest('hex')
const review={decision:'review'}
export function checkoutCases(){
  const rows=[]
  for(const id of ['0012','9007199254740993','0',randomUUID()]){
    const city='Pune-'+randomUUID().slice(0,6)
    const expected={decision:'accept',value:{id,city}}
    const v1={v:1,body:{customer_id:id,billing_city:city}}
    const v2={v:2,body:{customer:{id,billing:{city},shipping:{city:'Mumbai'}}}}
    rows.push({phase:'baseline',input:v1,expected},{phase:'upgrade',input:v2,expected},
      {phase:'rollback',input:v1,expected})
    for(const input of [{...v1,v:null},{...v2,v:3},{v:2,body:{customer:{id,shipping:{city}}}},
      {v:1,body:{customer_id:9007199254740992,billing_city:city}},{v:2,body:{}}])
      rows.push({phase:'review',input,expected:review})
  }
  return rows
}

function failures(rows,output){
  if(!Array.isArray(output)||output.length!==rows.length) return ['execution or output format']
  return [...new Set(rows.filter((r,i)=>!isDeepStrictEqual(output[i],r.expected)).map(r=>r.phase))]
}

export function repair({original=checkoutOriginal,consumer='checkout',run=isolated,request=generate,single=false,save,rows=checkoutCases(),stage=(name,compute)=>compute()}){
  const inputs=rows.map(r=>r.input)
  const report={consumer,publish:false,checks:rows.length,attempts:[],
    inputDigest:digest(JSON.stringify(rows)),status:'blocked'}
  save('cases.json',JSON.stringify(rows))
  save('original.mjs',original)
  const before=failures(rows,stage('baseline',()=>run(original,inputs)))
  report.baselineFailures=before
  if(before.includes('baseline') || before.includes('rollback') || !before.includes('upgrade')) return report
  let source=original,feedback=before
  for(let n=1;n<=(single?1:2);n++){
    source=stage('source-'+n,()=>request(source,feedback,n,original))
    if(source===null)return {...report,reason:'Generation failed or attempt already reserved'}
    save('attempt-'+n+'.mjs',source)
    const output=stage('verify-'+n,()=>run(source,inputs))
    feedback=failures(rows,output)
    const attempt={number:n,sha256:digest(source),outputDigest:digest(JSON.stringify(output)),failed:feedback}
    save('attempt-'+n+'.json',JSON.stringify(attempt))
    report.attempts.push(attempt)
    if(!feedback.length) return {...report,status:'verified'}
  }
  return {...report,status:'rejected'}
}

if(process.argv[1]===import.meta.filename){
  mkdirSync('.roll-it',{recursive:true})
  const dir=mkdtempSync('.roll-it/checkout-')
  const save=(name,data)=>writeFileSync(join(dir,name),data,{flag:'wx',mode:0o600})
  console.log('Local evidence',dir)
  const runtime=runtimeDigest()
  let report
  try{
    report={runtime,...repair({save,single:process.argv.includes('--single')})}
  }catch(error){
    save('report.json',JSON.stringify({runtime,status:'blocked',publish:false}))
    throw error
  }
  save('report.json',JSON.stringify(report,null,2))
  console.log(JSON.stringify(report,null,2))
  if(report.status!=='verified') process.exitCode=2
}
