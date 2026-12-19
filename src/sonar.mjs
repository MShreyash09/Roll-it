export const project = 'MShreyash09_night-watch'
const origin = 'https://sonarcloud.io'
export async function scan(token, revision, request = fetch) {
  if (!token?.trim()) throw Error('SONAR_TOKEN missing in this terminal')
  async function get(endpoint, params) {
    const url = new URL('/api/' + endpoint, origin)
    url.search = new URLSearchParams(params)
    const response = await request(url, {
      headers: {Authorization: 'Bearer ' + token.trim()},
      redirect:'error', signal:AbortSignal.timeout(15000)
    })
    if (!response.ok) throw Error(endpoint + ' HTTP ' + response.status)
    return response.json()
  }
  async function latest() {
    const data = await get('project_analyses/search',{project,ps:1})
    return data.analyses?.[0]
  }
  const analysis = await latest()
  if (!analysis?.key) throw Error('No main analysis available')
  const issues = []
  for (let page=1; ;page++) {
    const data = await get('issues/search',{componentKeys:project,resolved:false,p:page,ps:100})
    const total = data.paging?.total
    if (!Number.isSafeInteger(total) || total<0 || !Array.isArray(data.issues) ||
        data.paging.pageIndex!==page) throw Error('Invalid issue page')
    for (const item of data.issues) {
      if (!item.key || !item.rule || item.project!==project) throw Error('Unexpected issue')
      const {key,rule,severity,component,line,message}=item
      issues.push({key,rule,severity,component,line,message})
    }
    if (issues.length===total) break
    if (!data.issues.length || issues.length>total || page>=100) throw Error('Incomplete issue list')
  }
  if (new Set(issues.map(i=>i.key)).size!==issues.length) throw Error('Duplicate issue')
  const gate = await get('qualitygates/project_status',{analysisId:analysis.key})
  if ((await latest())?.key!==analysis.key) throw Error('Analysis changed during collection')
  const status=gate.projectStatus?.status??'UNKNOWN'
  const sameRevision=Boolean(revision && analysis.revision===revision)
  return {project,analysisId:analysis.key,revision:analysis.revision??null,date:analysis.date,
    sameRevision,status,issues,check:sameRevision && status==='OK'?'passed':'blocked'}
}
