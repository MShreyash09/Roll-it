import {createHash} from 'node:crypto'
import {readFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {tool} from './tools.mjs'
import {recovery} from './recovery.mjs'
import {pullRequestEvidence} from './sonar-pr.mjs'
import {waitForCheck} from './wait-check.mjs'
import {writeMorning,replace} from './morning-store.mjs'
import {branchCases} from './branch-cases.mjs'
import {checkoutCases} from './repair.mjs'

const digest=data=>createHash('sha256').update(data).digest('hex')
const repo='MShreyash09/Roll-it'
function api(path){
  return JSON.parse(execFileSync(tool('gh'),['api','--hostname','github.com','repos/'+repo+'/'+path],
    {encoding:'utf8',timeout:12000,windowsHide:true,stdio:['ignore','pipe','ignore']}))
}
function head(pr){
  const pull=api('pulls/'+pr)
  if(pull.state!=='open'||pull.base.ref!=='main'||pull.head.repo.full_name!==repo||
    pull.changed_files!==1||!/^[a-f0-9]{40}$/.test(pull.head.sha))throw Error('Unexpected recovery PR')
  return pull.head.sha
}
function check(sha){
  const runs=api('commits/'+sha+'/check-runs?per_page=100&filter=all').check_runs
  const latest=runs.filter(c=>c.head_sha===sha&&c.app?.id===12526&&c.name==='SonarCloud Code Analysis')
    .sort((a,b)=>b.id-a.id)[0]
  return latest?.status==='completed'?latest.conclusion:'pending'
}

function inputs(report,read){
  if(!report.migration)return checkoutCases()
  const capture=JSON.parse(read('github.json'))
  if(digest(JSON.stringify(capture))!==report.migration.sha256)throw Error('Changed GitHub capture')
  return branchCases(capture)
}

// Publication is the approval boundary. Observe the same PR, never write to GitHub.
export async function coordinate({dir,report,quality,token,readHead=head,readCheck=check,
  poll=waitForCheck,run=recovery,scan=(identity,pr)=>pullRequestEvidence(token,identity,pr,undefined,undefined,true)}){
  const read=file=>readFileSync(join(dir,file),'utf8')
  const original=read('adapter.mjs')
  const candidate=report.checkout?.candidate
  if(!quality?.pullRequest||report.checkout?.generator!=='tirion'||candidate?.sha256!==digest(original)||
    quality.revision!==candidate.revision)throw Error('Original campaign mismatch')
  const binding={pullRequest:quality.pullRequest,revision:candidate.revision,original:candidate.sha256}
  const file='recovery-state.json'
  const state=existsSync(join(dir,file))?JSON.parse(read(file)):{...binding}
  if(Object.keys(binding).some(k=>state[k]!==binding[k]))throw Error('Recovery binding changed')
  function save(status){
    state.status=status
    replace(dir,file,JSON.stringify(state))
    writeMorning(dir,{...report,recovery:state})
    return status
  }
  const rows=inputs(report,read)
  const options={dir,github:Boolean(report.migration),rows,quality,scan}
  async function prepare(){
    if(!existsSync(join(dir,'recovery-receipt.json'))){
      const result=await run({...options,source:original})
      if(result.status!=='awaiting fresh scan')return false
    }
    const receipt=JSON.parse(read('recovery-receipt.json'))
    const source=read('recovered.mjs')
    if(receipt.original!==binding.original||receipt.sha256!==digest(source)||
       read('recovery.request')!==binding.original)throw Error('Invalid replacement receipt')
    const events=read('recovery.jsonl').trim().split('\n').map(line=>JSON.parse(line))
    const finding=events.find(e=>e.role==='recover'&&e.result.action==='repair')?.result.feedback[0]
    const match=/^(javascript:S\d+):(\d+)$/.exec(finding)
    if(match){state.rule=match[1];state.line=Number(match[2])}
    if(events.some(e=>e.revision===binding.revision&&e.gate==='ERROR'))state.before='ERROR'
    state.sha256=receipt.sha256
    state.checks=rows.length
    return source
  }
  try{
    const source=await prepare()
    if(!source)return save('quarantined')
    delete state.after
    save('awaiting approval')
    const current=()=>readHead(quality.pullRequest)
    if(await poll(()=>current()===binding.revision?'pending':'success')==='pending')return state.status
    const revision=current()
    if(revision===binding.revision)return save('quarantined')
    save('awaiting scan')
    if(await poll(()=>readCheck(revision))==='pending')return state.status
    const result=await run({...options,source,quality:{...quality,revision}})
    if(result.status==='verified'&&result.sha256===state.sha256&&current()===revision){
      state.after='OK'
      return save('verified')
    }
    if(read('recovery.jsonl').trim().split('\n').some(line=>{
      const e=JSON.parse(line)
      return e.revision===revision&&e.gate==='ERROR'
    }))state.after='ERROR'
    return save('quarantined')
  }catch(error){
    save('quarantined')
    throw error
  }
}
