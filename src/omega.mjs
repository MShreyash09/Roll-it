import {tool} from './tools.mjs'
import {execFileSync} from 'node:child_process'
import {mkdirSync,readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {campaign,digest} from './campaign.mjs'
import {checkoutCases} from './repair.mjs'
import {runtimeDigest} from './isolate.mjs'
import {omegaOptions} from './omega-options.mjs'
import {candidateCampaign,pinCandidate} from './candidate-campaign.mjs'
import {branchEvidence} from './sonar.mjs'

const {id,interrupt,interruptAfter,candidate,sonar}=omegaOptions(process.argv.slice(2))
const token=process.env.SONAR_TOKEN
delete process.env.SONAR_TOKEN
const dir=join('.roll-it','campaign-'+id)
mkdirSync(dir,{recursive:true})
const launcher=process.platform==='win32'
  ?[process.execPath,join(process.env.APPDATA,'npm/node_modules/@future-agi/omega/omega-launch.cjs')]
  :[tool('omega')]
const env={}
for(const key of ['PATH','PATHEXT','COMSPEC','SystemRoot','SystemDrive','WINDIR','APPDATA',
  'LOCALAPPDATA','USERPROFILE','HOME','TEMP','TMP','LANG','USERNAME','ProgramFiles'])
  if(process.env[key]) env[key]=process.env[key]
const invoke=(...args)=>execFileSync(launcher[0],[...launcher.slice(1),...args],
  {encoding:'utf8',timeout:150000,maxBuffer:4*1024*1024,windowsHide:true,env})
const version=invoke('--version').trim()
const revision=execFileSync(tool('git'),['rev-parse','HEAD'],{encoding:'utf8'}).trim()
const files=['src/omega.mjs','src/omega-options.mjs','src/tools.mjs','src/campaign.mjs','src/stages.mjs','src/offline-worker.mjs',
  'src/repair.mjs','src/isolate.mjs','src/tirion.mjs','replay/run.mjs','package-lock.json']
if(candidate) files.push('src/candidate-worker.mjs','src/candidate-campaign.mjs','src/checkout.mjs',
  'src/git.mjs','src/snapshot.mjs','src/repair-scope.mjs','src/reproduce.mjs','src/discovery/impact.mjs',
  'src/discovery/discover.mjs','src/discovery/routeExtractor.mjs','replay/checkout-sample.mjs',
  'src/candidate-gate.mjs','src/sonar.mjs')
const pin=digest([id,revision,version,process.version,runtimeDigest(),files.map(f=>readFileSync(f,'utf8'))])
function dispatch(task,input){
  const worker=task.candidate?'src/candidate-worker.mjs':'src/offline-worker.mjs'
  const payload=task.consumer==='checkout'
    ?{...task,checkpoint:{path:resolve(dir,'stages.sqlite'),input,interruptAfter}}
    :task
  let response
  try{
    response=JSON.parse(invoke('subagent','run','--command',process.execPath,
      '--arg',worker,'--task',JSON.stringify(payload),
      '--store',join(dir,'sessions.json'),'--json'))
  }catch(error){
    // Omega exits 1 when its worker is interrupted. Only propagate our
    // deliberate stop if the worker itself exited with the checkpoint code.
    let failed
    try{failed=JSON.parse(error.stdout).result}catch{}
    if(interruptAfter && task.consumer==='checkout' && failed?.exitCode===73){
      console.error('Checkout interrupted after '+interruptAfter+' in '+failed.id)
      process.exit(73)
    }
    throw Error('Omega worker failed for '+task.consumer)
  }
  const run=response.result
  if(response.status!=='succeeded'||run?.status!=='succeeded'||run.exitCode!==0)
    throw Error('Omega worker failed for '+task.consumer)
  return {session:run.id,result:JSON.parse(run.stdout)}
}
function stop(stage){
  if(!interrupt)return
  console.error('Simulated interruption after '+stage)
  process.exit(73)
}
const options={path:join(dir,'state.sqlite'),pin,dispatch}
const report=candidate
  ?await candidateCampaign({...options,candidate:pinCandidate(candidate),
      afterBehaviour:()=>stop('checkout verification, before host quality check'),
      scan:sonar?identity=>branchEvidence(token,identity,sonar.branch,sonar.taskId):undefined})
  :campaign({...options,makeRows:checkoutCases,afterCreate:()=>stop('local draft creation, before receipt')})
console.log(JSON.stringify({id,revision,version,...report},null,2))
if(report.status==='blocked') process.exitCode=2
