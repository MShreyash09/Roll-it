const text=value=>typeof value==='string' && value.length>0 && value.trim()===value
const blocked=reason=>({status:'blocked',reason,publish:false})

export function candidateBranch(name){
  if(!text(name)||/\s/.test(name))return false
  const lower=name.toLowerCase()
  return lower!=='main'&&lower!=='origin/main'&&!lower.startsWith('refs/')
}
function scanScope(scan){
  const {scope,branch,pullRequest,targetBranch}=scan
  if(scope==='branch' && candidateBranch(branch) && pullRequest===undefined)
    return {scope,branch}
  if(scope==='pullRequest' && text(pullRequest) && /^[1-9]\d*$/.test(pullRequest) && text(targetBranch))
    return {scope,pullRequest,targetBranch}
}

function validTime(value){
  if(!text(value) || !value.endsWith('Z')) return false
  const ms=Date.parse(value)
  if(!Number.isFinite(ms)) return false
  const utc=new Date(ms).toISOString()
  return value===utc || value===utc.replace('.000Z','Z')
}

// The host supplies the committed identity and the current scanner response.
// "included" must come from analysis of this adapter, never from the checkout.
export function candidateGate(candidate,scan){
  const {project,revision,adapter,sha256}={...candidate}
  if(!text(project) || !text(adapter) || !text(revision) || !/^[a-f0-9]{40}([a-f0-9]{24})?$/.test(revision)
    || !text(sha256) || !/^[a-f0-9]{64}$/.test(sha256))
    return blocked('invalid committed candidate identity')
  const evidence={...scan}
  if(!text(evidence.analysisId)) return blocked('missing candidate analysis')
  const scope=scanScope(evidence)
  if(!scope) return blocked('expected candidate branch or pull request analysis')
  for(const [key,value] of Object.entries({project,revision,adapter,sha256})){
    if(evidence[key]!==value) return blocked('candidate analysis mismatch: '+key)
  }
  if(!validTime(evidence.analyzedAt) || (evidence.stale!==undefined && evidence.stale!==false)
    || (evidence.latestAnalysisId!==undefined && evidence.latestAnalysisId!==evidence.analysisId))
    return blocked('undated or stale candidate analysis')
  if(evidence.analysisStatus!=='SUCCESS') return blocked('candidate analysis did not succeed')
  if(evidence.included!==true) return blocked('adapter inclusion unconfirmed')
  if(evidence.gate!=='OK') return blocked('candidate quality gate did not pass')
  return {status:'passed',reason:'candidate quality gate passed',publish:false,
    project,revision,adapter,sha256,...scope,analysisId:evidence.analysisId,analyzedAt:evidence.analyzedAt}
}
