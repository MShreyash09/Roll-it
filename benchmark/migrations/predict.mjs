// Frozen black-box predictor. Only anonymous payload pairs and a legacy
// consumer path enter this process. No case IDs, change notes or gold labels.
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {impact} from '../../src/discovery/impact.mjs'
import {reproduce} from '../../src/reproduce.mjs'

function read(body,path){
  let value=body
  for(const key of path){
    if(value==null||!Object.hasOwn(value,key))return {missing:true}
    value=value[key]
  }
  return {value}
}

function shape(value){
  if(value===null)return 'null'
  if(Array.isArray(value))return 'array'
  return typeof value
}

// Approximate shape comparison from one instance, not an OpenAPI validator.
function changedShape(a,b){
  if(shape(a)!==shape(b))return true
  if(a===null||typeof a!=='object')return false
  return Object.keys(a).some(key=>!Object.hasOwn(b,key)||changedShape(a[key],b[key]))
}

function source(body,path){
  const suffix=path.slice(1).map(key=>'['+JSON.stringify(key)+']').join('')
  return {
    'provider.js':"import express from 'express';const app=express();app.get('/record',show);function show(req,res){res.json("+JSON.stringify(body)+")}",
    'consumer.js':"async function load(){const r=await fetch('/record');const x=await r.json();return x."+path[0]+suffix+"}"
  }
}

function predict({before,after,path}){
  const old=read(before,path),next=read(after,path)
  if(old.missing)throw Error('Missing legacy read in baseline')
  const out={presence:next.missing?'flag':'clear',
    shape:changedShape(before,after)?'flag':'clear',
    exact:isDeepStrictEqual(old,next)?'clear':'flag'}
  const report=impact(source(before,path),source(after,path))
  const finding=report.findings.length===1?report.findings[0]:null
  out.staticStatus=finding?.status??'unresolved'
  out.static=out.staticStatus==='affected'?'flag':out.staticStatus==='no detected removal'?'clear':'abstain'
  const pair={file:'consumer.js',line:1,transaction:'paired',request:{method:'GET',path:'/record'},
    before:{id:'paired',status:200,body:before},after:{id:'paired',status:200,body:after},
    expected:{[path[0]]:before[path[0]]}}
  const replay=reproduce(report,{base:'before',head:'after',samples:[pair]},'before','after')
  out.replayStatus=replay.results[0]?.status??'unresolved'
  out.replay=!replay.needsReview?'clear':out.replayStatus==='difference reproduced'?'flag':'abstain'
  return out
}

const {file,hash}=JSON.parse(readFileSync(0,'utf8'))
const bytes=readFileSync(file)
if(createHash('sha256').update(bytes).digest('hex')!==hash)throw Error('Input changed')
const results=JSON.parse(bytes).map(row=>{
  if(Object.keys(row).length!==3||
    !['before','after','path'].every(key=>Object.prototype.propertyIsEnumerable.call(row,key)))
    throw Error('Unexpected input field')
  try{return predict(row)}catch{return {error:'execution failed',presence:'abstain',shape:'abstain',
    exact:'abstain',static:'abstain',replay:'abstain'}}
})
console.log(JSON.stringify({hash,results}))
