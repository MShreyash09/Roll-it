import {createHash} from 'node:crypto'
export const project = 'MShreyash09_night-watch'
const origin = 'https://sonarcloud.io'
export function reader(token,request){
  if (!token?.trim()) throw Object.assign(Error('SONAR_TOKEN missing in this terminal'),{code:'SONAR_TOKEN_MISSING'})
  return async function get(endpoint, params,raw=false) {
    const url = new URL('/api/' + endpoint, origin)
    url.search = new URLSearchParams(params)
    const response = await request(url, {
      headers: {Authorization: 'Bearer ' + token.trim()},
      redirect:'error', signal:AbortSignal.timeout(15000)
    })
    if (!response.ok) throw Error(endpoint + ' HTTP ' + response.status)
    return raw?Buffer.from(await response.arrayBuffer()):response.json()
  }
}

async function openIssues(get){
  const issues = []
  for (let page=1; ;page++) {
    const data = await get('issues/search',{componentKeys:project,resolved:false,p:page,ps:100})
    const total = data.paging?.total
    if (!Number.isSafeInteger(total) || total<0 || !Array.isArray(data.issues) ||
        data.paging.pageIndex!==page) throw Error('Invalid issue page')
    for (const item of data.issues) {
      if (!item.key || !item.rule || item.project!==project) throw Error('Unexpected issue')
      const {key,rule,type,severity,component,line,message,impacts}=item
      issues.push({key,rule,type,severity,component,line,message,impacts})
    }
    if (issues.length===total) break
    if (!data.issues.length || issues.length>total || page>=100) throw Error('Incomplete issue list')
  }
  if (new Set(issues.map(i=>i.key)).size!==issues.length) throw Error('Duplicate issue')
  return issues
}

export async function scan(token, revision, request = fetch) {
  const get=reader(token,request)
  async function latest() {
    const data = await get('project_analyses/search',{project,ps:1})
    return data.analyses?.[0]
  }
  const analysis = await latest()
  if (!analysis?.key) throw Error('No main analysis available')
  const issues=await openIssues(get)
  const gate = await get('qualitygates/project_status',{analysisId:analysis.key})
  if ((await latest())?.key!==analysis.key) throw Error('Analysis changed during collection')
  const status=gate.projectStatus?.status??'UNKNOWN'
  const failedConditions=(gate.projectStatus?.conditions??[])
    .filter(condition=>condition.status==='ERROR')
    .map(({metricKey,actualValue,errorThreshold})=>({metricKey,actualValue,errorThreshold}))
  const sameRevision=Boolean(revision && analysis.revision===revision)
  return {project,analysisId:analysis.key,revision:analysis.revision??null,date:analysis.date,
    sameRevision,status,failedConditions,issues,check:sameRevision && status==='OK'?'passed':'blocked'}
}

// Read an existing analysis only. No submission, source upload or main fallback.
export async function branchEvidence(token,candidate,branch,taskId,request=fetch){
  const get=reader(token,request)
  if(candidate.project!==project||!branch?.trim()||!taskId?.trim()) throw Error('Missing scan identity')
  const branches=await get('project_branches/list',{project})
  if(!branches.branches?.some(b=>b.name===branch&&b.isMain===false))
    throw Error('Expected a non-main candidate branch')
  const {task}=await get('ce/task',{id:taskId})
  if(task?.id!==taskId||task.componentKey!==project||task.status!=='SUCCESS'||!task.analysisId)
    throw Error('Candidate analysis not ready')
  const latest=async()=> (await get('project_analyses/search',{project,branch,ps:1})).analyses?.[0]
  const analysis=await latest()
  if(analysis?.key!==task.analysisId||analysis.revision!==candidate.revision||!analysis.date)
    throw Error('Candidate analysis is stale')
  const adapter=candidate.adapter
  const bytes=await get('sources/raw',{key:project+':'+adapter,branch},true)
  const sha256=createHash('sha256').update(bytes).digest('hex')
  const gate=await get('qualitygates/project_status',{analysisId:analysis.key})
  const last=await latest()
  if(last?.key!==analysis.key||last.revision!==analysis.revision)
    throw Error('Candidate analysis changed while reading')
  return {scope:'branch',branch,project,adapter,revision:analysis.revision,sha256,
    analysisId:analysis.key,analysisStatus:task.status,analyzedAt:new Date(analysis.date).toISOString(),
    latestAnalysisId:last.key,included:bytes.length>0,gate:gate.projectStatus?.status}
}
