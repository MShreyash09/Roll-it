import {appendFileSync,mkdirSync,readFileSync,writeFileSync,statfsSync} from 'node:fs'
import {join} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {runtimeDigest} from '../src/isolate.mjs'
import {tool} from '../src/tools.mjs'

const mode=process.argv[2]
if(!['smoke','six-hours'].includes(mode)) throw Error('Choose smoke or six-hours')
const id=mode+'-'+randomUUID()
const dir=join(mode==='smoke'?'.roll-it':'runs',id)
const raw=join('.roll-it',id+'-sessions')
for(const path of [dir,raw]) mkdirSync(path,{recursive:true})
console.log(dir)
const env={}
for(const key of ['PATH','PATHEXT','COMSPEC','SystemRoot','SystemDrive','WINDIR','APPDATA',
  'LOCALAPPDATA','USERPROFILE','HOME','TEMP','TMP','LANG','USERNAME','ProgramFiles'])
  if(process.env[key]) env[key]=process.env[key]
const launcher=join(env.APPDATA,'npm/node_modules/@future-agi/omega/omega-launch.cjs')
const omega=(...args)=>execFileSync(process.execPath,[launcher,...args],
  {env,encoding:'utf8',windowsHide:true,timeout:90000,maxBuffer:4194304})
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
const contracts={github:'f04640bf396fdf9f62aa56c4cfc2b276a898eaa4220d412d4750020d4eb3bd46',
  checkout:'f437a4c21f4b7da09e7930694500f6f9ab22339f6acddf40e772d9b9ee8cf8e4'}
const capture=hash('.roll-it/frozen/github.json')
const files=['overnight/run.mjs','overnight/worker.mjs','overnight/cases.mjs','src/isolate.mjs',
  'src/branch-cases.mjs','src/tools.mjs','package-lock.json']
function fingerprint(){
  const disk=statfsSync('.')
  if(disk.bavail*disk.bsize<1024**3) throw Error('Low disk')
  return JSON.stringify({revision:execFileSync(tool('git'),['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
    node:process.version,omega:omega('--version').trim(),runtime:runtimeDigest(),launcher:hash(launcher),
    contracts,capture,files:Object.fromEntries(files.map(file=>[file,hash(file)]))})
}
const pins=fingerprint()
const count=96
writeFileSync(join(dir,'plan.json'),JSON.stringify({id,mode,count,...JSON.parse(pins)},null,2))
const now=()=>new Date().toISOString()
const started=now()
const clock=performance.now()
let previous=Date.now(),batches=0,checks=0,mismatches=0,errors=0
const elapsed=()=>Math.floor(performance.now()-clock)
function record(event){
  const row={at:now(),elapsedMs:elapsed(),...event}
  appendFileSync(join(dir,'events.jsonl'),JSON.stringify(row)+'\n',{flush:true})
}
function checkTime(){
  const current=Date.now()
  if(current-previous>120000 || current<previous || Math.abs(current-Date.parse(started)-elapsed())>30000)
    throw Error('Continuity lost')
  previous=current
}
function run(task,attempt){
  const response=JSON.parse(omega('subagent','run','--command',process.execPath,'--arg','overnight/worker.mjs',
    '--task',JSON.stringify(task),'--store',join(raw,batches+'-'+attempt+'.json'),'--json'))
  const job=response.result
  if(response.status!=='succeeded'||job?.status!=='succeeded'||job.exitCode!==0||!job.id)
    throw Error('Omega failure')
  const result=JSON.parse(job.stdout)
  const expected=count*6+(batches===0?37:0)
  if(result.kind!==task.kind||result.first!==task.first||result.checks!==expected) throw Error('Incomplete batch')
  return {session:job.id,...result}
}
function batch(){
  const kind=batches%2===0?'github':'checkout'
  const first=1+Math.floor(batches/2)*count
  for(let attempt=1;attempt<=2;attempt++){
    const from=now()
    let result
    try{result=run({kind,first,count,adapter:contracts[kind],capture},attempt)}
    catch(error){
      errors++
      record({event:'error',from,kind,first,attempt,code:error.code??error.status??'worker'})
      checkTime()
      if(attempt===2) throw Error('Retry exhausted')
      continue
    }
    checkTime()
    checks+=result.checks
    for(const value of Object.values(result.failures)) mismatches+=value
    record({event:'batch',from,attempt,...result})
    batches++
    return
  }
}
record({event:'start',id,started})
let status='interrupted'
try{
  do{
    batch()
    if(batches%100===0 && fingerprint()!==pins) throw Error('Environment changed')
  }while(batches%2 || (mode==='six-hours' && (elapsed()<21600000 || Date.now()-Date.parse(started)<21600000)))
  if(fingerprint()!==pins) throw Error('Environment changed')
  checkTime()
  status=mismatches?'mismatches':mode==='smoke'?'smoke-only':'completed'
  if(mismatches) process.exitCode=1
}finally{
  const summary={id,started,ended:now(),elapsedMs:elapsed(),status,batches,checks,mismatches,errors}
  record({event:'end',...summary})
  writeFileSync(join(dir,'summary.json'),JSON.stringify(summary,null,2))
  console.log(summary)
}

