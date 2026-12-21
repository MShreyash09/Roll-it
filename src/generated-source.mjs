import {createHash} from 'node:crypto'
import {closeSync,constants,fstatSync,lstatSync,openSync,readSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {digest} from './campaign.mjs'

const sha=value=>createHash('sha256').update(value).digest('hex')
const invalid=()=>{throw Error('Invalid generated source evidence')}
const stat=path=>lstatSync(path,{bigint:true})
const sameFile=(a,b)=>a.isFile()&&b.isFile()&&a.dev===b.dev&&a.ino===b.ino&&
  a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs

function readStages(path){
  const before=stat(path)
  if(!before.isFile()) invalid()
  const db=new DatabaseSync(path,{readOnly:true})
  let rows
  try{
    if(!sameFile(before,stat(path))) invalid()
    rows=db.prepare('SELECT position,name,input,output,hash,completed FROM stages ORDER BY position LIMIT 6').all()
  }finally{db.close()}
  if(!sameFile(before,stat(path))) invalid()
  return rows
}

function verifyChain(rows,input,names,stages){
  if(rows.length!==names.length) invalid()
  const records=new Map()
  let previous=input
  for(const [i,{position,name,input:stageInput,output,hash,completed}] of rows.entries()){
    const key=digest([input,previous,i+1,names[i]]),summary=stages[i]
    if(position!==i+1||name!==names[i]||stageInput!==key||typeof output!=='string'||
      hash!==digest([key,output])||typeof completed!=='string'||new Date(completed).toISOString()!==completed||
      summary.name!==name||summary.hash!==hash||summary.completed!==completed) invalid()
    records.set(name,{value:JSON.parse(output),output,completed})
    previous=hash
  }
  return records
}

function checkDigests(records,attempts){
  let result
  for(const [i,attempt] of attempts.entries()){
    const {value:source,completed:generatedAt}=records.get(`source-${i+1}`)
    const {output}=records.get(`verify-${i+1}`)
    if(typeof source!=='string'||!source||Buffer.byteLength(source,'utf8')>8192) invalid()
    const sha256=sha(source)
    if(sha256!==attempt.sha256||sha(output)!==attempt.outputDigest) invalid()
    result={source,sha256,generatedAt}
  }
  return result
}

function exportArtifact(path,bytes){
  let fd,before
  try{fd=openSync(path,'wx+',0o600)}
  catch(error){
    if(error.code!=='EEXIST') throw error
    before=stat(path)
    if(!before.isFile()) invalid()
    fd=openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0))
  }
  try{
    if(!before) writeFileSync(fd,bytes)
    const opened=fstatSync(fd,{bigint:true}),actual=Buffer.alloc(bytes.length)
    if((before&&!sameFile(before,opened))||!sameFile(opened,stat(path))||
      opened.size!==BigInt(bytes.length)||readSync(fd,actual,0,actual.length,0)!==actual.length||
      !actual.equals(bytes)||!sameFile(opened,fstatSync(fd,{bigint:true}))||
      !sameFile(opened,stat(path))) invalid()
  }finally{closeSync(fd)}
}

export function generatedSource(dir,job){
  try{
    const {input,attempts,stages}=job
    if(typeof input!=='string'||!/^[0-9a-f]{64}$/.test(input)||
      !Array.isArray(attempts)||attempts.length<1||attempts.length>2) invalid()
    const names=['baseline','source-1','verify-1']
    if(attempts.length===2) names.push('source-2','verify-2')
    if(!Array.isArray(stages)||stages.length!==names.length) invalid()
    const records=verifyChain(readStages(join(dir,'stages.sqlite')),input,names,stages)
    const {source,sha256,generatedAt}=checkDigests(records,attempts),adapter='adapter.mjs'
    exportArtifact(join(dir,adapter),Buffer.from(source,'utf8'))
    return {adapter,sha256,generatedAt}
  }catch{invalid()}
}
