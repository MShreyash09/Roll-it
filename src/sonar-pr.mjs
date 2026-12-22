import {createHash} from 'node:crypto'
import {reader,project} from './sonar.mjs'
import {githubHead} from './github-head.mjs'

const decimal=value=>typeof value==='string' && /^[1-9]\d*$/.test(value)
const text=value=>typeof value==='string' && value.length>0 && value.trim()===value
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')

async function currentHead(readHead,pullRequest,candidate){
  const {branch,checkId,completedAt}=(await readHead(pullRequest,candidate))??{}
  if(!text(branch) || !(decimal(checkId) || Number.isSafeInteger(checkId) && checkId>0)
    || !text(completedAt) || !Number.isFinite(Date.parse(completedAt)))
    throw Error('Missing completed SonarCloud check')
  return {branch,checkId,completedAt}
}

async function snapshot(get,pullRequest,branch,revision){
  const data=await get('project_pull_requests/list',{project})
  const matches=Array.isArray(data?.pullRequests)
    ?data.pullRequests.filter(pr=>pr?.key===pullRequest):[]
  const pr=matches[0]
  if(matches.length!==1 || pr.branch!==branch || pr.base!=='main' || pr.commit?.sha!==revision)
    throw Error('Missing or stale pull request analysis')
  const {analysisDate}=pr
  const gate=pr.status?.qualityGateStatus
  if(!text(analysisDate) || !Number.isFinite(Date.parse(analysisDate)) || !text(gate))
    throw Error('Incomplete pull request analysis')
  return {analysisDate,gate}
}

// Sonar may append a final LF. GitHub's blob must still match byte for byte.
function sonarDigest(bytes,sha256){
  let sourceDigest=digest(bytes)
  if(sourceDigest!==sha256 && bytes.length>1 && bytes[bytes.length-1]===0x0a){
    const prefixDigest=digest(bytes.subarray(0,bytes.length-1))
    if(prefixDigest===sha256) sourceDigest=prefixDigest
  }
  return sourceDigest
}

export async function pullRequestEvidence(token,candidate,pullRequest,request=fetch,readHead=githubHead){
  const {adapter,revision,sha256}=candidate??{}
  if(candidate?.project!==project || adapter!=='adapter.mjs' || !decimal(pullRequest)
    || !text(revision) || !/^[a-f0-9]{40}$/.test(revision)
    || !text(sha256) || !/^[a-f0-9]{64}$/.test(sha256))
    throw Error('Invalid pull request scan identity')

  const get=reader(token,request)
  const head=await currentHead(readHead,pullRequest,candidate)
  const first=await snapshot(get,pullRequest,head.branch,revision)
  const bytes=await get('sources/raw',{key:project+':'+adapter,pullRequest},true)
  const status=await get('qualitygates/project_status',{projectKey:project,pullRequest})
  const last=await snapshot(get,pullRequest,head.branch,revision)
  const current=await currentHead(readHead,pullRequest,candidate)
  if(current.branch!==head.branch || current.checkId!==head.checkId || current.completedAt!==head.completedAt
    || last.analysisDate!==first.analysisDate || last.gate!==first.gate)
    throw Error('Pull request analysis changed while reading')
  if(status?.projectStatus?.status!==first.gate)
    throw Error('Pull request quality gate status mismatch')

  const analysisId='github-check-'+head.checkId
  return {scope:'pullRequest',pullRequest,targetBranch:'main',project,adapter,revision,
    sha256:sonarDigest(bytes,sha256),analysisId,analysisStatus:'SUCCESS',
    analyzedAt:new Date(first.analysisDate).toISOString(),latestAnalysisId:analysisId,
    included:bytes.length>0,gate:first.gate}
}
