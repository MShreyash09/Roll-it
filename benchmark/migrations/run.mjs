import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {isDeepStrictEqual} from 'node:util'

const root=resolve(import.meta.dirname,'../..')
const hash=data=>createHash('sha256').update(data).digest('hex')
const read=file=>readFileSync(resolve(root,file),'utf8').replace(/\r\n/g,'\n')
const json=data=>JSON.stringify(data,null,2)+'\n'
const dir='benchmark/migrations/'
const sets=['infra','platform','stripe']
const files=[...sets.map(name=>dir+name+'.json'),dir+'protocol.md',dir+'predict.mjs',dir+'run.mjs',
  'src/discovery/discover.mjs','src/discovery/impact.mjs','src/discovery/routeExtractor.mjs',
  'src/reproduce.mjs','package-lock.json']
const manifest=Object.fromEntries(files.map(path=>[path,hash(read(path))]))
const lock=dir+'freeze-v1.1.json'
const args=process.argv.slice(2)
const freeze=args.length===1&&args[0]==='--freeze'
const omega=args.length===1&&args[0]==='--omega'
if(args.length&&!freeze&&!omega)throw Error('Expected no options, --freeze or --omega')
if(!freeze&&!isDeepStrictEqual(manifest,JSON.parse(read(lock))))throw Error('Frozen files changed. Do not overwrite v1.1.')
const rows=sets.flatMap(name=>{
  const data=JSON.parse(read(dir+name+'.json').replace(/^\uFEFF/,''))
  if(data.length!==6)throw Error('Expected six cases for '+name)
  return data
})
const rowIds=new Set()
for(const row of rows){
  if(rowIds.has(row.id)||!['repair','review','skip'].includes(row.expected)||
     !Array.isArray(row.path)||!/^[a-zA-Z_$][\w$]*$/.test(row.path[0])||
     !row.path.every(k=>typeof k==='string'||Number.isSafeInteger(k))||
     !row.before||!row.after||!row.source.startsWith('https://')||
     ![row.id,row.title,row.version,row.change,row.policy,row.rationale].every(x=>typeof x==='string'&&x.trim()))
    throw Error('Invalid case format: '+row.id)
  let value=row.before
  for(const key of row.path){
    if(value==null||!Object.hasOwn(value,key)) throw Error('Absent baseline path: '+row.id)
    value=value[key]
  }
  rowIds.add(row.id)
}
if(freeze){
  writeFileSync(resolve(root,lock),json(manifest),{flag:'wx'})
  console.log('Frozen cases:',rows.length,'manifest:',hash(json(manifest)))
  process.exit(0)
}
rows.sort((a,b)=>hash(a.id).localeCompare(hash(b.id)))
const work=resolve(root,'.roll-it')
mkdirSync(work,{recursive:true})
const output=mkdtempSync(join(work,'migrations-'))
const inputs=json(rows.map(({before,after,path})=>({before,after,path})))
const file=join(output,'inputs.json')
writeFileSync(file,inputs,{flag:'wx'})
const task=JSON.stringify({file,hash:hash(inputs)})
const start=new Date()
const options={cwd:root,encoding:'utf8',timeout:90000,windowsHide:true,
  env:Object.fromEntries(Object.entries(process.env).filter(([key])=>
    /^(path|pathext|systemroot|windir|comspec|appdata|localappdata|userprofile|home|tmp|temp|lang|username|systemdrive|programfiles)$/i.test(key)))}
const worker=dir+'predict.mjs'
let stdout,session=null,version=null
if(omega){
  const command=process.platform==='win32'
    ?[process.execPath,join(process.env.APPDATA,'npm/node_modules/@future-agi/omega/omega-launch.cjs')]:['omega']
  const run=(...args)=>execFileSync(command[0],[...command.slice(1),...args],options)
  version=run('--version').trim()
  const response=JSON.parse(run('subagent','run','--command',process.execPath,'--arg',worker,
    '--task',task,'--store',join(output,'sessions.json'),'--json'))
  if(response.status!=='succeeded'||response.result?.exitCode!==0) throw Error('Omega run failed')
  stdout=response.result.stdout
  session=response.result.id
}else stdout=execFileSync(process.execPath,[worker],{...options,input:task})

writeFileSync(join(output,'predictions.json'),stdout,{flag:'wx'})
const predictions=JSON.parse(stdout)
if(predictions.hash!==hash(inputs)||predictions.results.length!==rows.length)throw Error('Prediction mismatch')
const methods=['presence','shape','exact','static','replay']
const results=rows.map((row,index)=>({id:row.id,expected:row.expected,...predictions.results[index]}))
const metrics={}
for(const method of methods){
  const m={hit:0,miss:0,falseAlarm:0,correctSkip:0,abstain:0,correct:0}
  for(const result of results){
    const answer=result[method]
    if(!['clear','flag','abstain'].includes(answer))throw Error('Invalid prediction')
    if(answer==='abstain'){m.abstain++;continue}
    const needsAction=result.expected!=='skip'
    if(answer==='flag') m[needsAction?'hit':'falseAlarm']++
    else m[needsAction?'miss':'correctSkip']++
  }
  m.correct=m.hit+m.correctSkip
  metrics[method]=m
}
const report={manifest:hash(json(manifest)),started:start.toISOString(),ended:new Date().toISOString(),
  node:process.version,omega:version,session,sonar:'unmeasured',tirion:'offline',
  predictions:hash(json(predictions)),total:rows.length,errors:results.filter(r=>r.error).length,metrics,results}
writeFileSync(join(output,'report.json'),json(report),{flag:'wx'})
console.log(output)
console.table(metrics)
console.table(results.map(({id,expected,static:s,replay})=>({id,expected,static:s,replay})))
