import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {campaign} from '../src/campaign.mjs'

function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'nw-recovery-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const path=join(dir,'test.sqlite')
  const calls=[]
  function dispatch({consumer}){
    calls.push(consumer)
    const result=consumer==='checkout'
      ?{consumer,status:'verified',report:{attempts:[{failed:['rollback']},{failed:[],sha256:'a'.repeat(64)}]}}
      :{consumer,status:'passed'}
    return {session:'session-'+calls.length,result}
  }
  function sql(statement){
    const db=new DatabaseSync(path)
    try{return db.prepare(statement).all()}finally{db.close()}
  }
  const run=options=>campaign({path,pin:'one',makeRows:()=>[],dispatch,...options})
  return {run,calls,sql,dispatch}
}

test('two resumes reconcile one simulated draft without repeating verification',t=>{
  const {run,calls,sql}=fixture(t)
  assert.throws(()=>run({afterCreate(){throw Error('interrupted')}}),/interrupted/)
  assert.equal(sql('SELECT * FROM receipts').length,0)
  for(let i=0;i<2;i++){
    const result=run({makeRows:()=>assert.fail(),dispatch:()=>assert.fail()})
    assert.equal(result.status,'complete')
    assert.equal(result.publish,false)
    assert.equal(result.simulatedDraft.created,false)
    assert.ok(result.jobs.every(j=>j.reused))
  }
  assert.equal(calls.length,3)
  for(const table of ['drafts','receipts']) assert.equal(sql('SELECT * FROM '+table).length,1)
})

test('failed dispatch rolls back only unfinished work',t=>{
  const {run,calls,dispatch}=fixture(t)
  assert.throws(()=>run({dispatch(task){
    if(task.consumer==='notification') throw Error('worker failed')
    return dispatch(task)
  }}),/worker failed/)
  assert.deepEqual(run().jobs.map(j=>j.reused),[true,false,false])
  assert.deepEqual(calls,['invoice','notification','checkout'])
})

test('changed inputs and corrupted evidence block reuse',t=>{
  const {run,sql}=fixture(t)
  run()
  assert.throws(()=>run({pin:'two'}),/inputs changed/)
  sql("UPDATE jobs SET output='{}'")
  assert.throws(()=>run(),/Invalid saved verification/)
})

test('closed or conflicting drafts stop recovery',t=>{
  const {run,sql}=fixture(t)
  run()
  sql("UPDATE drafts SET state='closed'")
  assert.throws(()=>run(),/conflicting/)
  sql("UPDATE drafts SET state='open',candidate='different'")
  assert.throws(()=>run(),/conflicting/)
})

test('blocked checkout produces no simulated draft',t=>{
  const {run,sql,dispatch}=fixture(t)
  const result=run({dispatch(task){
    const job=dispatch(task)
    if(task.consumer==='checkout') job.result.status='blocked'
    return job
  }})
  assert.equal(result.status,'blocked')
  assert.equal(sql('SELECT * FROM drafts').length,0)
})
