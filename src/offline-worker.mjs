import {withStages} from './stages.mjs'
import {readFileSync} from 'node:fs'
import {replay} from '../replay/run.mjs'
import {repair} from './repair.mjs'

// Fixed controls only. No model, repository changes or publication.
const compatible=`export function adapt({v,body}){
  const id=v===1?body.customer_id:v===2?body.customer?.id:null
  const city=v===1?body.billing_city:body.customer?.billing?.city
  return typeof id==='string'&&typeof city==='string'
    ?{decision:'accept',value:{id,city}}:{decision:'review'}
}`
const v2Only=compatible.replace('const id=',"if(v===1)return {decision:'review'};const id=")

async function verify({consumer,rows,checkpoint}){
  if(consumer==='checkout'){
    return withStages(checkpoint,stage=>{
      const evidence={}
      const report=repair({rows,stage,request:(_source,_feedback,n)=>n===1?v2Only:compatible,
        save:(name,data)=>{evidence[name]=data}})
      return {consumer,status:report.status,report,evidence}
    })
  }
  if(!['invoice','notification'].includes(consumer)) throw Error('Unknown consumer')
  const {results}=await replay()
  const report=results.filter(r=>r.name===consumer||r.name===consumer+' without version')
  const ok=consumer==='invoice'
    ?report[0]?.decision==='compatible'&&report[1]?.decision==='review'
    :report[0]?.decision==='unaffected'
  return {consumer,status:ok?'passed':'blocked',report}
}

const task=JSON.parse(readFileSync(0,'utf8'))
console.log(JSON.stringify(await verify(task)))
