import {DatabaseSync} from 'node:sqlite'
import {dirname} from 'node:path'
import {campaign} from './campaign.mjs'
import {candidateGate,candidateBranch} from './candidate-gate.mjs'
import {generatedSource} from './generated-source.mjs'
import {project} from './sonar.mjs'

const blocked=reason=>({status:'blocked',reason,publish:false})
const fullRevision=value=>typeof value==='string'&&/^[a-f0-9]{40}$/.test(value)
async function checkQuality(identity,quality,branch,generatedAt,scan){
  try{
    const evidence=await scan(identity,quality)
    const decision=candidateGate(identity,evidence)
    if(decision.status!=='passed')return decision
    if(decision.scope!=='branch'||decision.branch!==branch)
      return blocked('expected analysis of the requested candidate branch')
    const analyzedAt=Date.parse(decision.analyzedAt)
    if(evidence.latestAnalysisId!==decision.analysisId||
       analyzedAt<Math.floor(generatedAt/1000)*1000||analyzedAt>Date.now())
      return blocked('candidate analysis is not current')
    return decision
  }catch{
    return blocked('candidate scan unavailable')
  }
}

export async function liveCampaign({path,pin,dispatch,makeRows,quality,scan,afterBehaviour,onProgress}){
  const run=campaign({path,pin,dispatch,makeRows,mode:'live',deferDraft:true,onProgress})
  const {branch,revision,taskId}=quality??{}
  let candidate=null

  async function decide(){
    const sha256=run.verifiedSha256
    if(!sha256)return blocked('generated behaviour not verified')
    let source
    try{
      source=generatedSource(dirname(path),run.jobs[2])
    }catch{
      return blocked('generated adapter checkpoint could not be verified')
    }
    if(source?.adapter!=='adapter.mjs'||source.sha256!==sha256||
       typeof sha256!=='string'||!/^[a-f0-9]{64}$/.test(sha256))
      return blocked('generated adapter does not match the verified hash')
    const generatedAt=typeof source.generatedAt==='string'?Date.parse(source.generatedAt):NaN
    if(!Number.isFinite(generatedAt))return blocked('missing generated adapter timestamp')
    if(!run.jobs[2].reused)afterBehaviour?.()
    if(!quality)return blocked('missing candidate analysis')
    if(!fullRevision(revision)||typeof branch!=='string'||!branch.trim()||
       typeof taskId!=='string'||!taskId.trim()||taskId.trim()!==taskId)
      return blocked('missing or invalid host quality configuration')
    if(!candidateBranch(branch))return blocked('expected a non-main candidate branch')

    candidate=Object.freeze({project,adapter:source.adapter,revision,sha256})
    return checkQuality(candidate,quality,branch,generatedAt,scan)
  }

  const decision=await decide()
  const status=decision.status==='passed'?'ready for human review':'blocked'
  const checkout={...run.checkout,...(run.verifiedSha256?{behaviour:'passed'}:{}),
    candidate,quality:decision,publish:false}
  const db=new DatabaseSync(path)
  try{
    db.exec('CREATE TABLE IF NOT EXISTS decisions(checked TEXT, revision TEXT, status TEXT, evidence TEXT)')
    db.prepare('INSERT INTO decisions VALUES(?,?,?,?)').run(new Date().toISOString(),
      fullRevision(revision)?revision:null,status,JSON.stringify({...decision,sha256:run.verifiedSha256}))
  }finally{db.close()}
  return {...run,checkout,status,reason:decision.reason,publish:false}
}
