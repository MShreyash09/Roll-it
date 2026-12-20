import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {spawnSync} from 'node:child_process'
import {withStages} from '../src/stages.mjs'

function setup(t){
  const dir=mkdtempSync(join(tmpdir(),'roll-it-stages-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return {path:join(dir,'stages.sqlite'),input:'a'.repeat(64)}
}

test('an abrupt exit inside a stage preserves only previously committed work',t=>{
  const options=setup(t)
  const module=new URL('../src/stages.mjs',import.meta.url).href
  const code=`import {withStages} from ${JSON.stringify(module)}
    withStages(${JSON.stringify(options)},stage=>{
      stage('baseline',()=>['durable'])
      stage('source-1',()=>process.exit(74))
    })`
  const child=spawnSync(process.execPath,['--input-type=module','-e',code],{encoding:'utf8'})
  assert.equal(child.status,74,child.stderr)
  const result=withStages(options,stage=>{
    assert.deepEqual(stage('baseline',assert.fail),['durable'])
    return {source:stage('source-1',()=> 'replacement')}
  })
  assert.equal(result.source,'replacement')
  assert.deepEqual(result.stages.map(s=>s.reused),[true,false])
  assert.ok(result.stages.every(s=>!('output' in s)))
})

test('an interrupted stage can retry without mutating its completed predecessor',t=>{
  const options=setup(t)
  assert.throws(()=>withStages(options,stage=>{
    stage('baseline',()=>({value:1})).value=2
    stage('source-1',()=>{throw Error('interrupted')})
  }),/interrupted/)
  withStages(options,stage=>{
    assert.deepEqual(stage('baseline',assert.fail),{value:1})
    stage('source-1',()=>null)
  })
  withStages(options,stage=>{
    stage('baseline',assert.fail)
    assert.equal(stage('source-1',assert.fail),null)
  })
})

test('changed work identity, reordered stages and corrupted evidence stop recovery',t=>{
  const options=setup(t)
  const names=['scope','baseline','candidate']
  const read=stage=>names.forEach(name=>stage(name,assert.fail))
  withStages(options,stage=>names.forEach(name=>stage(name,()=>[name])))
  assert.throws(()=>withStages({...options,input:'b'.repeat(64)},read),/Invalid saved/)
  assert.throws(()=>withStages(options,stage=>stage('baseline',assert.fail)),/Invalid saved/)
  assert.throws(()=>withStages(options,stage=>stage('scope',assert.fail)),/trailing/)
  const db=new DatabaseSync(options.path)
  try{
    db.exec("UPDATE stages SET output='[]' WHERE position=2")
    assert.throws(()=>withStages(options,read),/Invalid saved/)
    db.exec('DELETE FROM stages WHERE position=2')
    assert.throws(()=>withStages(options,read),/Missing intermediate/)
  }finally{db.close()}
})
