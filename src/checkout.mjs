import {tool} from './tools.mjs'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {snapshot} from './snapshot.mjs'
import {impact} from './discovery/impact.mjs'
import {reproduce} from './reproduce.mjs'
import {repairScope} from './repair-scope.mjs'
import {isolated} from './isolate.mjs'
import {candidateGate} from './candidate-gate.mjs'
import {project} from './sonar.mjs'
import {client} from '../replay/checkout-sample.mjs'

const consumer='client.mjs',adapter='adapter.mjs'
const sha256=data=>createHash('sha256').update(data).digest('hex')
const git=(...args)=>execFileSync(tool('git'),['--no-replace-objects',...args],{maxBuffer:1024*1024})

// The approved transport maps response.order into adapt({v,body}).
// Raw response expectations and business expectations have distinct roles.
function cases(fixtures){
  const rows=[]
  const seen=new Set()
  for(const sample of fixtures.samples){
    const {transaction,before,after,ledger}=sample
    if(typeof transaction!=='string'||!transaction||seen.has(transaction)||
       sample.request.path!=='/orders/'+transaction||sample.file!==consumer) return
    seen.add(transaction)
    if(!ledger || ledger.order!==transaction || typeof ledger.id!=='string' || !ledger.id ||
       typeof ledger.city!=='string'||!ledger.city||before.version!=='1'||after.version!=='2'||
       !before.body.order || !after.body.order) return
    const expected={decision:'accept',value:{id:ledger.id,city:ledger.city}}
    const v1={v:1,body:before.body.order},v2={v:2,body:after.body.order}
    for(const [phase,input] of [['baseline',v1],['upgrade',v2],['rollback',v1]])
      rows.push({transaction,phase,input,expected})
    for(const input of [{...v1,v:null},{...v2,v:null},{...v2,v:3},{v:2,body:{}},
      {v:2,body:{customer:{id:ledger.id,shipping:{city:'Chennai'}}}},
      {v:1,body:{...v1.body,customer_id:9007199254740992}}])
      rows.push({transaction,phase:'review',input,expected:{decision:'review'}})
  }
  return rows
}

function evaluate(source,rows,run){
  const output=run(source,rows.map(r=>r.input))
  if(!Array.isArray(output)||output.length!==rows.length) return null
  return rows.map(({transaction,phase,expected},i)=>({
    transaction,phase,expected,actual:output[i],pass:isDeepStrictEqual(expected,output[i])
  }))
}

function inspectScope(fixtures,candidate){
  const base=snapshot(fixtures.base),head=snapshot(fixtures.head)
  const report={base:base.sha,head:head.sha,status:'blocked',publish:false}
  const block=reason=>({...report,reason})
  if(base.files[consumer]!==client || head.files[consumer]!==client)
    return block('unapproved checkout client')
  const discovery=impact(base.files,head.files)
  const replay=reproduce(discovery,fixtures,base.sha,head.sha)
  report.fixtureDigest=replay.fixtureDigest
  report.observations=replay.results
  report.impact=replay.impact
  const scope=repairScope(replay,candidate,adapter,consumer)
  report.scope=scope
  if(scope.status!=='in scope')return block(scope.reason)
  return report
}

// A checkpoint belongs to one pinned set of fixtures and candidate commit.
export function verifyBehaviour({fixtures,candidate,run=isolated,stage=(_,compute)=>compute()}){
  const report={...stage('scope',()=>inspectScope(fixtures,candidate))}
  if(report.reason)return report
  const {scope}=report
  const block=reason=>({...report,reason})
  const rows=cases(fixtures)
  if(!rows?.length) return block('invalid transaction, trusted version or ledger')
  const old=git('cat-file','blob',scope.oldBlob)
  const next=git('cat-file','blob',scope.newBlob)
  if(!old.equals(Buffer.from(old.toString()))||!next.equals(Buffer.from(next.toString())))
    return block('adapter must be UTF-8')
  const identity={project,revision:scope.candidate,adapter,sha256:sha256(next)}
  report.candidate={...identity,tree:git('rev-parse',scope.candidate+'^{tree}').toString().trim()}
  const original=stage('baseline',()=>evaluate(old.toString(),rows,run))
  report.original=original
  if(!original||original.some(r=>['baseline','rollback'].includes(r.phase)&&!r.pass))
    return block('invalid original baseline')
  if(!original.some(r=>r.phase==='upgrade'&&!r.pass))return block('no business regression')
  const patched=stage('candidate',()=>evaluate(next.toString(),rows,run))
  report.patched=patched
  if(!patched||patched.some(r=>!r.pass))return block('candidate failed behaviour checks')
  return {...report,behaviour:'passed'}
}

export async function finishCheckout(report,scan){
  if(report.behaviour!=='passed')return report
  let evidence
  if(scan){
    try{evidence=await scan({...report.candidate})}catch{return {...report,reason:'candidate scanner unavailable'}}
  }
  const quality=candidateGate(report.candidate,evidence)
  if(quality.status!=='passed')return {...report,quality,reason:quality.reason}
  return {...report,quality,status:'ready for human review'}
}

export async function verifyCheckout({fixtures,candidate,run,scan}){
  return finishCheckout(verifyBehaviour({fixtures,candidate,run}),scan)
}
