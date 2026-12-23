import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {candidateBranch} from './candidate-gate.mjs'
import {tool} from './tools.mjs'

const repo='MShreyash09/Roll-it'
const hex40=value=>typeof value==='string' && value.length===40 && /^[a-f0-9]+$/.test(value)
const text=value=>typeof value==='string' && value.length>0 && value.trim()===value

function readGitHub(path){
  const env={GH_PROMPT_DISABLED:'1',GH_NO_UPDATE_NOTIFIER:'1'}
  for(const key of ['SystemRoot','WINDIR','SystemDrive','USERPROFILE','HOMEDRIVE','HOMEPATH',
    'APPDATA','LOCALAPPDATA','TEMP','TMP','HOME','XDG_CONFIG_HOME','XDG_RUNTIME_DIR']){
    if(process.env[key]!==undefined)env[key]=process.env[key]
  }
  return JSON.parse(execFileSync(tool('gh'),['api','--hostname','github.com',path],{
    env,encoding:'utf8',timeout:5000,stdio:['ignore','pipe','ignore'],windowsHide:true
  }))
}

function sonarDetails(value,project,pullRequest){
  if(!text(value))return false
  const url=URL.parse(value)
  return url?.origin==='https://sonarcloud.io' && !url.username && !url.password && !url.hash
    && (url.pathname==='/dashboard' || /^\/project\/[^/]+$/.test(url.pathname))
    && url.searchParams.size===2 && url.searchParams.get('id')===project
    && url.searchParams.get('pullRequest')===pullRequest
}

function verifyFile(get,pull,adapter,sha256){
  const files=get(pull+'/files')
  const file=Array.isArray(files) && files.length===1?files[0]:null
  if(file?.filename!==adapter || (file.status!=='added' && file.status!=='modified') || !hex40(file.sha))
    throw Error('Pull request must change only the adapter')

  const blob=get('git/blobs/'+file.sha)
  if(blob?.encoding!=='base64' || typeof blob.content!=='string')
    throw Error('Missing adapter blob content')
  const encoded=blob.content.replace(/\r?\n/g,'')
  const bytes=Buffer.from(encoded,'base64')
  if(bytes.toString('base64')!==encoded || createHash('sha256').update(bytes).digest('hex')!==sha256)
    throw Error('Adapter blob does not match the candidate')
}

export function githubHead(pullRequest,candidate,api=readGitHub,feedback=false){
  if(!text(pullRequest) || !/^[1-9]\d*$/.test(pullRequest))
    throw Error('Invalid pull request number')
  const {revision,adapter,sha256,project}=candidate??{}
  if(!hex40(revision) || adapter!=='adapter.mjs' || typeof sha256!=='string'
    || sha256.length!==64 || !/^[a-f0-9]+$/.test(sha256) || !text(project))
    throw Error('Invalid candidate identity')

  function get(path){
    try{
      return api('repos/'+repo+'/'+path)
    }catch{
      throw Error('Unable to read GitHub evidence')
    }
  }

  const pull='pulls/'+pullRequest
  const pr=get(pull)
  if(pr?.state!=='open' || pr.head?.repo?.full_name!==repo || !candidateBranch(pr.head.ref)
    || pr.head.sha!==revision || pr.base?.ref!=='main' || pr.changed_files!==1)
    throw Error('Pull request does not match the candidate')

  verifyFile(get,pull,adapter,sha256)
  const runs=get('commits/'+revision+'/check-runs?per_page=100&filter=all')
  if(!Array.isArray(runs?.check_runs) || runs.total_count!==runs.check_runs.length || runs.total_count>100)
    throw Error('Incomplete GitHub check runs')
  let check
  for(const run of runs.check_runs){
    if(run?.head_sha!==revision || run.name!=='SonarCloud Code Analysis'
      || run.app?.id!==12526 || run.app.slug!=='sonarqubecloud')continue
    if(!Number.isSafeInteger(run.id) || run.id<=0)throw Error('Invalid SonarCloud check ID')
    if(!check || run.id>check.id)check=run
  }
  if(check?.status!=='completed' || (check.conclusion!=='success' && !(feedback===true && check.conclusion==='failure')) || !text(check.completed_at)
    || !sonarDetails(check.details_url,project,pullRequest))
    throw Error('Latest SonarCloud check did not verify the candidate')
  return {...(check.conclusion==="failure"?{conclusion:"failure"}:{}),branch:pr.head.ref,checkId:check.id,completedAt:check.completed_at}
}
