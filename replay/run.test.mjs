import test from 'node:test'
import assert from 'node:assert/strict'
import {compare,replay} from './run.mjs'
test('HTTP migration preserves ledger and identity, skips notifications and escalates uncertain units',async()=>{
 const {results,publish}=await replay()
 assert.equal(publish,false)
 assert.deepEqual(results.map(r=>r.decision),['compatible','compatible','unaffected','review'])
 assert.equal(results[0].changed,15000000)
 assert.equal(results[0].after,150000)
 assert.deepEqual(results[1].after,{id:'0012',city:'Pune'})
 assert.equal(results[3].value,null)
})
test('reject an adapter that works only after cutover',()=>{
 const r=compare('invoice',{amount:1500},{amount:150000},d=>d.amount)
 assert.equal(r.after,r.truth)
 assert.equal(r.decision,'reject')
})
test('stop before candidate execution on corrupt ledger baseline',()=>{
 assert.equal(compare('invoice',{amount:1},{},()=>assert.fail()).decision,'blocked')
})
test('reject a shipping address substituted for billing',()=>{
 const r=compare('checkout',{customer_id:'0012',billing_city:'Pune'},{customer:{}},(_,v)=>({id:'0012',city:v==='v1'?'Pune':'Mumbai'}))
 assert.equal(r.decision,'reject')
})
