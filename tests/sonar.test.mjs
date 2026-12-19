import test from 'node:test'
import assert from 'node:assert/strict'
import {project,scan} from '../src/sonar.mjs'
function mock({status='OK',change=false,duplicate=false,revision='current',empty=false}={}){
 let count=0
 return async (url,options)=>{
  assert.equal(url.origin,'https://sonarcloud.io')
  assert.equal(options.redirect,'error')
  assert.equal(options.headers.Authorization,'Bearer sample')
  const params=url.searchParams
  if(url.pathname==='/api/project_analyses/search'){
   assert.equal(params.get('project'),project)
   return Response.json({analyses:empty?[]:[{key:change&&count++?'other':'a',revision}]})
  }
  if(url.pathname==='/api/issues/search'){
   assert.equal(params.get('componentKeys'),project)
   assert.equal(params.get('resolved'),'false')
   const pageIndex=Number(params.get('p'))
   return Response.json({paging:{pageIndex,total:2},issues:[{project,rule:'sample-rule',key:duplicate?'x':String(pageIndex)}]})
  }
  assert.equal(url.pathname,'/api/qualitygates/project_status')
  assert.equal(params.get('analysisId'),'a')
  return Response.json({projectStatus:{status}})
 }
}
const run=options=>scan('sample','current',mock(options))
test('collect pages and bind gate to exact revision',async()=>{
 const result=await run()
 assert.equal(result.check,'passed')
 assert.deepEqual(result.issues.map(i=>i.key),['1','2'])
})
for(const status of ['NONE','ERROR','WARN','UNKNOWN']){
 test('block '+status,async()=>assert.equal((await run({status})).check,'blocked'))
}
test('stale analysis cannot certify candidate',async()=>assert.equal((await run({revision:'old'})).check,'blocked'))
test('reject changed analysis',()=>assert.rejects(run({change:true}),/changed/))
test('reject duplicate records',()=>assert.rejects(run({duplicate:true}),/Duplicate/))
test('reject absent baseline',()=>assert.rejects(run({empty:true}),/No main/))
test('missing credentials skip network',()=>assert.rejects(scan('', 'current',()=>assert.fail()),/missing/))
for(const status of [401,403,429,503]){
 test('HTTP '+status+' never echoes response body',()=>assert.rejects(
 scan('sample','current',async()=>new Response('private body',{status})),
 error=>error.message.endsWith(String(status))&&!error.message.includes('private')))
}
