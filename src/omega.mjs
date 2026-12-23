import { githubInputs } from './github-inputs.mjs'
import { DatabaseSync } from 'node:sqlite'
import { controller, stopped } from './controller.mjs'
import { Worker } from 'node:worker_threads'
import { randomUUID } from 'node:crypto'
import {writeMorning,resumeHistory} from './morning-store.mjs'
import {tool} from './tools.mjs'
import {execFileSync} from 'node:child_process'
import {mkdirSync,readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {campaign,digest} from './campaign.mjs'
import {checkoutCases} from './repair.mjs'
import {runtimeDigest} from './isolate.mjs'
import {omegaOptions} from './omega-options.mjs'
import {candidateCampaign,pinCandidate} from './candidate-campaign.mjs'
import {liveCampaign} from './generated-quality.mjs'
import {branchEvidence} from './sonar.mjs'
import {pullRequestEvidence} from './sonar-pr.mjs'

import {coordinate} from './recovery-coordinator.mjs'
const argv=process.argv.slice(2)
const recoverPR=argv.at(-1)==='--recover'
if(recoverPR)argv.pop()
const {id,github,controlled,interrupt,interruptAfter,candidate,sonar,live,quality}=omegaOptions(argv)
if(recoverPR&&(!quality?.pullRequest||controlled))throw Error('Recovery requires an uncontrolled live PR campaign')
const mode=live?'live':'offline'
const token=process.env.SONAR_TOKEN
delete process.env.SONAR_TOKEN
const dir=join('.roll-it','campaign-'+id)
mkdirSync(dir,{recursive:true})
const launcher=process.platform==='win32'
  ?[process.execPath,join(process.env.APPDATA,'npm/node_modules/@future-agi/omega/omega-launch.cjs')]
  :[tool('omega')]
const env={}
const liveOverrides=['TIRION_BUILD_PROVIDER_PROFILE','TIRION_BUILD_BASE_MODEL','ROLL_IT_TIRION_BIN']
for(const key of ['PATH','PATHEXT','COMSPEC','SystemRoot','SystemDrive','WINDIR','APPDATA',
  'LOCALAPPDATA','USERPROFILE','HOME','TEMP','TMP','LANG','USERNAME','ProgramFiles',
  ...(live?liveOverrides:[])])
  if(process.env[key]) env[key]=process.env[key]
const invoke=(...args)=>execFileSync(launcher[0],[...launcher.slice(1),...args],
  {encoding:'utf8',timeout:live?450000:150000,maxBuffer:4*1024*1024,windowsHide:true,env})
const version=invoke('--version').trim()
const revision=execFileSync(tool('git'),['rev-parse','HEAD'],{encoding:'utf8'}).trim()
const files=['src/omega.mjs','src/candidate-gate.mjs','src/omega-options.mjs','src/tools.mjs','src/campaign.mjs','src/stages.mjs','src/offline-worker.mjs',
  'src/repair.mjs','src/isolate.mjs','src/tirion.mjs','replay/run.mjs','package-lock.json']
if(live) files.push('src/live-worker.mjs','src/generated-quality.mjs','src/generated-source.mjs',
  'src/sonar.mjs','src/sonar-pr.mjs','src/github-head.mjs')
if(candidate) files.push('src/candidate-worker.mjs','src/candidate-campaign.mjs','src/checkout.mjs',
  'src/git.mjs','src/snapshot.mjs','src/repair-scope.mjs','src/reproduce.mjs','src/discovery/impact.mjs',
  'src/discovery/discover.mjs','src/discovery/routeExtractor.mjs','replay/checkout-sample.mjs',
  'src/sonar.mjs')
const inputs = github ? await githubInputs(dir) : undefined
const migration = inputs?.migration
if(github) files.push('src/github-inputs.mjs','src/branch-cases.mjs','src/branch-repair.mjs',
  'replay/github-branch.mjs','src/reproduce.mjs','src/discovery/impact.mjs',
  'src/discovery/discover.mjs','src/discovery/routeExtractor.mjs')
if(candidate||github)files.push('src/discovery/read-sites.mjs','src/discovery/graph.mjs')
const pin=digest([id,revision,version,process.version,runtimeDigest(),files.map(f=>readFileSync(f,'utf8')),
  ...(github?[migration.sha256]:[]),...(live?[mode,...liveOverrides.map(key=>process.env[key])]:[])])
// Omega filters child environments separately. Pass only profile selectors
// and installation paths to checkout, never raw API keys or the Sonar token.
const liveKeys=[
  ...liveOverrides,'APPDATA','LOCALAPPDATA','ProgramFiles','COMSPEC','PATHEXT'
]
const liveArgs=['--timeout-ms','420000',...liveKeys.filter(key=>env[key]).flatMap(key=>['--pass-env',key])]
function dispatch(task,input){
  return controls ? controls.dispatch(invokeJob,task,input) : invokeJob(task,input)
}

function jobFailure(consumer){
  return Object.assign(Error('Omega worker failed for '+consumer), {code:'OMEGA_WORKER_FAILED'})
}

function invokeJob(task,input){
  const liveCheckout=live&&(task.consumer==='checkout'||task.consumer==='github-branch')
  let worker='src/offline-worker.mjs'
  if(task.candidate)worker='src/candidate-worker.mjs'
  if(liveCheckout)worker='src/live-worker.mjs'
  const payload=(task.consumer==='checkout'||task.consumer==='github-branch')
    ?{...task,checkpoint:{path:resolve(dir,'stages.sqlite'),input,interruptAfter}}
    :task
  let response
  try{
    response=JSON.parse(invoke('subagent','run','--command',process.execPath,
      '--arg',worker,'--task',JSON.stringify(payload),
      ...(liveCheckout?liveArgs:[]),
      '--store',join(dir,'sessions.json'),'--json'))
  }catch(error){
    // Omega exits 1 when its worker is interrupted. Only propagate our
    // deliberate stop if the worker itself exited with the checkpoint code.
    let failed
    try{failed=JSON.parse(error.stdout).result}catch{}
    if(interruptAfter && (task.consumer==='checkout'||task.consumer==='github-branch') && failed?.exitCode===73){
      console.error('Checkout interrupted after '+interruptAfter+' in '+failed.id)
      throw interrupted
    }
    throw jobFailure(task.consumer)
  }
  const run=response.result
  if(response.status!=='succeeded'||run?.status!=='succeeded'||run.exitCode!==0)
    throw jobFailure(task.consumer)
  return {session:run.id,result:JSON.parse(run.stdout)}
}
function stop(stage){
  if(!interrupt)return
  console.error('Simulated interruption after '+stage)
  throw interrupted
}
async function runCampaign(options){
  if(live) return await liveCampaign({...options,github,makeRows:github?()=>inputs.rows:checkoutCases,quality,
    scan:(identity,q)=>q.pullRequest
      ?pullRequestEvidence(token,identity,q.pullRequest)
      :branchEvidence(token,identity,q.branch,q.taskId),
    afterBehaviour:()=>stop('checkout verification, before host quality check')})
  if(candidate) return await candidateCampaign({...options,candidate:pinCandidate(candidate),
    afterBehaviour:()=>stop('checkout verification, before host quality check'),
    scan:sonar?identity=>branchEvidence(token,identity,sonar.branch,sonar.taskId):undefined})
  return campaign({...options,mode,makeRows:checkoutCases,afterCreate:()=>stop('local draft creation, before receipt')})
}
const interrupted=new Error('Deliberate interruption')
const runnerId = randomUUID()
let pulse, resumes, controls
let progress
function onProgress(state){
  if (!progress) {
    if (controlled) controls = controller(dir, runnerId)
    resumes = resumeHistory(dir,id,state.started)
    pulse = new Worker(new URL('./runner-pulse.mjs', import.meta.url), {
      workerData: { dir, id: runnerId }, env: {}
    })
    pulse.on('error', () => console.error('Monitor heartbeat unavailable'))
    pulse.unref()
  }
  progress=state
  writeMorning(dir,{migration,resumes,id,revision,version,...state,status:'running',runnerId})
  const totalJobs = github ? 1 : 3
  controls?.checkpoint(state.jobs.length === totalJobs ? 'finalizing' : 'running')
}
async function finish(){
  let report
  try{
    report=await runCampaign({path:join(dir,'state.sqlite'),pin,dispatch,onProgress})
  }catch(error){
    const status=error===interrupted || error===stopped?'interrupted':'error'
    if(progress)writeMorning(dir,{migration,resumes,id,revision,version,...progress,status,reason:error===stopped?'Stopped by operator':undefined,ended:new Date().toISOString()})
    if(status==='error')throw error
    process.exitCode=73
    return
  }
  const result={migration,id,revision,version,...report,ended:new Date().toISOString()}
  writeMorning(dir,{migration,resumes,...result,checkout:report.checkout??progress.checkout})
  if(recoverPR&&report.checkout?.candidate&&report.status==='blocked'){
    result.recoveryStatus=await coordinate({dir,report:{...result,resumes},quality,token})
  }
  console.log(JSON.stringify(result,null,2))
  if(report.status==='blocked')process.exitCode=2
}
// A paused campaign must not be advanced by a second CLI invocation.
const lease = new DatabaseSync(join(dir,'coordinator.sqlite'))
try {
  lease.exec('BEGIN IMMEDIATE')
  await finish()
} finally {
  try {
    controls?.end()
  } finally {
    lease.close()
    await pulse?.terminate()
  }
}
