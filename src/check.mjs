import {execFileSync} from 'node:child_process'
import {writeFile,mkdir} from 'node:fs/promises'
import {scan} from './sonar.mjs'
import {replay} from '../replay/run.mjs'

const token=process.env.SONAR_TOKEN
delete process.env.SONAR_TOKEN
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const revision=git('rev-parse','HEAD')
const dirty=Boolean(git('status','--porcelain','--untracked-files=normal'))
const local=await replay()
const sonar=await scan(token,revision).catch(error=>({check:'blocked',reason:error.message}))
const tasks=(sonar.issues??[]).map(({key,component,rule})=>({
  id:sonar.analysisId+'/'+key,component,rule,state:'awaiting review'
}))
const report={time:new Date().toISOString(),revision,dirty,local,sonar,tasks,publish:false}
await mkdir('.nightwatch',{recursive:true})
const file='.nightwatch/report-'+Date.now()+'.json'
await writeFile(file,JSON.stringify(report,null,2),{flag:'wx'})
console.table(local.results.map(({name,decision})=>({name,decision})))
console.log('Sonar main:',sonar.status??sonar.reason,'Matching revision:',sonar.sameRevision??false)
console.log('Pending issue reviews:',sonar.issues ? tasks.length : 'unavailable','Report:',file)
if(dirty) console.log('Working tree differs from HEAD. Check git status.')
if(dirty || sonar.check!=='passed'||local.results.some(r=>['blocked','reject'].includes(r.decision))) process.exitCode=1

