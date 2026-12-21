import {DatabaseSync} from 'node:sqlite'
import {readFileSync,realpathSync} from 'node:fs'
import {campaign,digest} from './campaign.mjs'
import {finishCheckout} from './checkout.mjs'
import {project} from './sonar.mjs'

export function pinCandidate({repo,revision,fixtures}){
  const file=realpathSync(fixtures)
  const data=JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''))
  const full=value=>typeof value==='string'&&/^[a-f0-9]{40}$/.test(value)
  if(!full(revision)||!full(data.base)||!full(data.head)||!Array.isArray(data.samples)||!data.samples.length)
    throw Error('Expected full checkout revisions and trusted samples')
  return {repo:realpathSync(repo),revision,fixtures:file,base:data.base,head:data.head,fixtureDigest:digest(data)}
}

// The worker can prove behaviour only. It has no say in the host quality decision.
function validate(report,candidate){
  if(report?.status!=='blocked'||report.publish!==false||report.quality||
     report.base!==candidate.base||report.head!==candidate.head)
    throw Error('Unexpected checkout worker report')
  if(report.behaviour!=='passed')return
  if(report.fixtureDigest!==candidate.fixtureDigest||report.scope?.status!=='in scope'||
     report.scope.candidate!==candidate.revision||report.candidate?.revision!==candidate.revision||
     report.candidate.project!==project||report.candidate.adapter!=='adapter.mjs'||
     !Array.isArray(report.patched)||!report.patched.length||!report.patched.every(row=>row.pass===true))
    throw Error('Checkout evidence does not match the pinned candidate')
}

export async function candidateCampaign({path,pin,candidate,dispatch,scan,afterBehaviour,onProgress}){
  const run=campaign({path,pin:digest(['candidate',pin,candidate]),mode:'candidate',
    makeRows:()=>candidate,dispatch,onProgress})
  validate(run.checkout,candidate)
  if(run.jobs.some(job=>job.status!=='passed')||run.checkout.behaviour!=='passed')
    return {...run,reason:run.checkout.reason??'control or checkout failed'}
  if(!run.jobs.at(-1).reused) afterBehaviour?.()

  // Re-read the current scan on every invocation. A pending or later failed
  // analysis must never inherit a previous green decision.
  const checkout=await finishCheckout(run.checkout,scan)
  const status=checkout.quality?.status==='passed'?'ready for human review':'blocked'
  const db=new DatabaseSync(path)
  try{
    db.exec('CREATE TABLE IF NOT EXISTS decisions(checked TEXT, revision TEXT, status TEXT, evidence TEXT)')
    db.prepare('INSERT INTO decisions VALUES(?,?,?,?)').run(new Date().toISOString(),
      candidate.revision,status,JSON.stringify(checkout.quality??{status:'blocked',reason:checkout.reason}))
  }finally{db.close()}
  return {...run,status,checkout,reason:checkout.reason}
}
