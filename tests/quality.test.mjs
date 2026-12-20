import test from 'node:test'
import assert from 'node:assert/strict'
import {realpathSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {resolve} from 'node:path'
import {commitId} from '../src/git.mjs'
import {tool} from '../src/tools.mjs'
import {protectedPath} from '../src/repair-scope.mjs'
import {parseReply} from '../src/tirion.mjs'
import {scan,project} from '../src/sonar.mjs'

test('a bad tool override fails without falling back to PATH',t=>{
  const previous=process.env.ROLL_IT_GIT_BIN
  t.after(()=>{
    if(previous===undefined)delete process.env.ROLL_IT_GIT_BIN
    else process.env.ROLL_IT_GIT_BIN=previous
  })
  for(const path of ['git','./git',import.meta.dirname]){
    process.env.ROLL_IT_GIT_BIN=path
    assert.throws(()=>tool('git'),/absolute path/)
  }
  process.env.ROLL_IT_GIT_BIN=process.execPath
  assert.equal(tool('git'),realpathSync(process.execPath))
})

test('protect test, scanner and ambiguous adapter paths while allowing ordinary names',()=>{
  for(const path of ['Tests/a.js','lib/__tests__/a.js','src/a.SPEC.js','spec/a.js','a.test.js',
    'sonar-project.properties','src/Sonar.mjs','src/../a.js','src//a.js','a\\b','/a.js','\uFFFD.js',
    'benchmark/a','coverage/a','node_modules/a','./a.js']){
    assert.equal(protectedPath(path),true,path)
  }
  for(const path of ['lib/latest.mjs','src/adapter.testable.js','src/specimen/a.js']){
    assert.equal(protectedPath(path),false,path)
  }
})

test('parse plain and fenced Tirion output without invoking a provider',()=>{
  const source='export const adapt=x=>x'
  assert.equal(parseReply(source),source)
  for(const language of ['','JS','javascript','mjs']){
    assert.equal(parseReply('```'+language+'\r\n'+source+'\r\n```'),source)
  }
  assert.equal(parseReply('x'.repeat(8192)).length,8192)
  for(const reply of ['','```js\n\n```','```py\nx\n```','```js\n'+source,'é'.repeat(4097),
    '```js'+' '.repeat(200000)+'\nx']){
    assert.throws(()=>parseReply(reply),/Invalid Tirion/)
  }
})

test('report failed conditions and issue locations from a private main analysis',async()=>{
  const impacts=[{softwareQuality:'RELIABILITY',severity:'MEDIUM'}]
  const failed={metricKey:'new_reliability_rating',actualValue:'3',errorThreshold:'1'}
  const issue={key:'i',rule:'js:demo',component:project+':a.mjs',line:13,type:'BUG',impacts}
  const result=await scan('sample','rev',async url=>{
    if(url.pathname.endsWith('/project_analyses/search'))return Response.json({analyses:[{key:'a',revision:'rev'}]})
    if(url.pathname.endsWith('/issues/search'))return Response.json({
      paging:{total:1,pageIndex:1},issues:[{...issue,project}]
    })
    return Response.json({projectStatus:{status:'ERROR',conditions:[{status:'ERROR',...failed},{status:'OK'}]}})
  })
  assert.deepEqual(result.failedConditions,[failed])
  assert.deepEqual(result.issues[0].impacts,impacts)
  assert.equal(result.issues[0].line,13)
  assert.equal(result.check,'blocked')
})

test('the public CLI cannot select another program or read an arbitrary file',()=>{
  const cwd=resolve(import.meta.dirname,'..')
  for(const arg of ['--help','../example.mjs','benchmark/recovery.mjs',resolve(cwd,'package.json')]){
    const result=spawnSync(process.execPath,['benchmark/run.mjs',arg],{cwd,encoding:'utf8',timeout:5000})
    assert.equal(result.status,1,arg)
    assert.match(result.stderr,/Only the bundled/)
    assert.equal(result.stdout,'')
  }
})

test('commit input accepts only a single SHA or HEAD before starting Git',()=>{
  for(const value of ['--help','HEAD~1','HEAD\nHEAD','abcdefg','f'.repeat(41),'HEAD:README.md',null,['HEAD']]){
    assert.throws(()=>commitId(value),/Use a commit SHA or HEAD/)
  }
})
