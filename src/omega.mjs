import {execFileSync} from 'node:child_process'
import {mkdirSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {campaign,digest} from './campaign.mjs'
import {checkoutCases} from './repair.mjs'
import {runtimeDigest} from './isolate.mjs'

const [id,flag,...extra]=process.argv.slice(2)
if(!id || !/^[a-z0-9_-]{1,48}$/.test(id) || extra.length || (flag && flag!=='--interrupt'))
  throw Error('Usage: node src/omega.mjs CAMPAIGN_ID [--interrupt]')
const dir=join('.nightwatch','campaign-'+id)
mkdirSync(dir,{recursive:true})
const launcher=process.platform==='win32'
  ?[process.execPath,join(process.env.APPDATA,'npm/node_modules/@future-agi/omega/omega-launch.cjs')]
  :['omega']
const invoke=(...args)=>execFileSync(launcher[0],[...launcher.slice(1),...args],
  {encoding:'utf8',timeout:150000,maxBuffer:4*1024*1024,windowsHide:true})
const version=invoke('--version').trim()
const revision=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
const files=['src/omega.mjs','src/campaign.mjs','src/offline-worker.mjs','src/repair.mjs',
  'src/isolate.mjs','src/tirion.mjs','replay/run.mjs','package-lock.json']
const pin=digest([id,revision,version,process.version,runtimeDigest(),files.map(f=>readFileSync(f,'utf8'))])
function dispatch(task){
  const response=JSON.parse(invoke('subagent','run','--command',process.execPath,
    '--arg','src/offline-worker.mjs','--task',JSON.stringify(task),
    '--store',join(dir,'sessions.json'),'--json'))
  const run=response.result
  if(response.status!=='succeeded'||run?.status!=='succeeded'||run.exitCode!==0)
    throw Error('Omega worker failed for '+task.consumer)
  return {session:run.id,result:JSON.parse(run.stdout)}
}
const report=campaign({path:join(dir,'state.sqlite'),pin,makeRows:checkoutCases,dispatch,
  afterCreate(){
    if(flag==='--interrupt'){
      console.error('Simulated interruption after local draft creation, before receipt')
      process.exit(73)
    }
  }})
console.log(JSON.stringify({id,revision,version,...report},null,2))
if(report.status!=='complete') process.exitCode=2
