import test from 'node:test'
import assert from 'node:assert/strict'
import {checkoutCases,repair} from '../src/repair.mjs'
import {isolated} from '../src/isolate.mjs'

const rows=checkoutCases()
const valid=rows.map(r=>r.expected)
const v2Only=rows.map(r=>r.input.v===1?{decision:'review'}:r.expected)
const initial=rows.map(r=>r.input.v===2?{}:r.expected)
const save=()=>{}

test('blocks invalid baseline, incomplete output and unchanged adapter before generation',()=>{
  for(const out of [v2Only,null,[],valid]){
    assert.equal(repair({rows,save,run:()=>out,request:()=>assert.fail()}).status,'blocked')
  }
})
test('enforces two attempts and stops at first passing result',()=>{
  for(const [outputs,status,count] of [[[valid],'verified',1],[[null,valid],'verified',2],
    [[v2Only,v2Only],'rejected',2]]){
    let calls=0
    const report=repair({rows,save,request:()=>String(++calls),run:()=>calls?outputs.shift():initial})
    assert.equal(report.status,status)
    assert.equal(calls,count)
    assert.equal(report.publish,false)
  }
})

test('resumes after first verification without rerunning completed stages',()=>{
  const saved=new Map()
  const stage=(name,compute)=>{
    if(!saved.has(name)) saved.set(name,compute())
    return saved.get(name)
  }
  const first=repair({rows,save,stage,single:true,
    request:(source,feedback,n)=>{
      assert.equal(n,1)
      return 'first'
    },
    run:source=>source==='first'?v2Only:initial})
  assert.equal(first.status,'rejected')
  assert.deepEqual([...saved.keys()],['baseline','source-1','verify-1'])
  const resumed=repair({rows,save,stage,
    request:(source,feedback,n)=>{
      assert.equal(n,2)
      assert.equal(source,'first')
      assert.deepEqual(feedback,['baseline','rollback'])
      return 'second'
    },
    run:source=>{
      assert.equal(source,'second')
      return valid
    }})
  assert.deepEqual([...saved.keys()],['baseline','source-1','verify-1','source-2','verify-2'])
  assert.deepEqual(resumed.attempts[0],first.attempts[0])
  assert.equal(resumed.status,'verified')
})

const integration={skip:(process.env.ROLL_IT_ISOLATION??process.env.NIGHTWATCH_ISOLATION)!=='1'}
test('isolated rollback failure is recorded before retry',integration,()=>{
  const files=new Map()
  const fixed='export function adapt({v,body:b}){const id=v===1?b.customer_id:v===2?b.customer?.id:null;const city=v===1?b.billing_city:b.customer?.billing?.city;return typeof id==="string"&&typeof city==="string"?{decision:"accept",value:{id,city}}:{decision:"review"}}'
  const report=repair({save:(k,v)=>files.set(k,v),request:(source,feedback)=>{
    if(!files.has('attempt-1.mjs')) return fixed.replace('const id=', 'if(v===1)return {decision:"review"};const id=')
    assert.equal(source,files.get('attempt-1.mjs'))
    assert.deepEqual(feedback,['baseline','rollback'])
    assert.ok(files.has('attempt-1.json'))
    return fixed
  }})
  assert.equal(report.status,'verified')
  assert.equal(report.attempts.length,2)
})
test('isolated worker has no token, filesystem read or child process permission',integration,()=>{
  const code='export function adapt(){return [process.env.SONAR_TOKEN??null,process.permission.has("fs.read"),process.permission.has("child")]}'
  assert.deepEqual(isolated(code,[{}]),[[null,false,false]])
  assert.equal(isolated('invalid syntax',[{}]),null)
})
