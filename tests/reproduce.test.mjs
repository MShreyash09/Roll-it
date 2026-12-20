import test from 'node:test'
import assert from 'node:assert/strict'
import {example} from '../replay/reproduce-demo.mjs'
import {reproduce} from '../src/reproduce.mjs'

function run(change=()=>{},rename=false){
  const {report,fixtures}=example(rename)
  change(fixtures.samples[0],fixtures)
  return reproduce(report,fixtures,'demo-v1',rename?'renamed':'scaled')
}
test('missing key is different from a null value',()=>{
  assert.deepEqual(run(undefined,true).results[0].observations[0].after,{missing:true})
  assert.deepEqual(run(s=>s.after.body.price=null).results[0].observations[0].after,{value:null})
})
test('silent numeric change reaches replay even with identical fields',()=>{
  const {results,needsReview,publish}=run()
  assert.equal(results[0].staticStatus,'no detected removal')
  assert.equal(results[0].status,'difference reproduced')
  assert.equal(results[1].status,'observed reads preserved')
  assert.ok(needsReview && !publish)
})
test('matching values satisfy the recorded scope only',()=>{
  const result=run(s=>s.after.body.price=500)
  assert.equal(result.needsReview,false)
  assert.equal(result.publish,false)
})
for(const [name,edit] of [
  ['different order',s=>s.after.id='another'],
  ['invalid baseline',s=>s.before.body.price=501],
  ['unexpected HTTP status',s=>s.after.status=503],
  ['wrong route',s=>s.request.path='/other'],
  ['missing oracle',s=>delete s.expected.price]
])test(name,()=>assert.equal(run(edit).results[0].status,'blocked'))
test('stale evidence rejected',()=>assert.throws(()=>run((s,f)=>f.head='old'),/pinned/))
test('missing samples stay visible',()=>assert.equal(run((s,f)=>f.samples.shift()).results[0].status,'review'))
test('contradictory snapshots cannot pass',()=>assert.equal(run(s=>s.after.body.price=500,true).results[0].status,'blocked'))
