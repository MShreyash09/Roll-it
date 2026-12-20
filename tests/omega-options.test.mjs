import test from 'node:test'
import assert from 'node:assert/strict'
import {omegaOptions} from '../src/omega-options.mjs'

const id='run_1-a'
const candidate={repo:'../local repo',revision:'0123456789abcdef'.repeat(2)+'01234567',fixtures:'./cases.json'}
const sonar={branch:'fix/checkout',taskId:'task-1'}
const c=['--candidate',candidate.repo,candidate.revision,candidate.fixtures]
const s=['--sonar',sonar.branch,sonar.taskId]
const interrupt='--interrupt'

test('preserve campaign ID rules and interrupt-only runs',()=>{
  const defaults={id,interrupt:false,candidate:undefined,sonar:undefined}
  assert.deepEqual(omegaOptions([id]),defaults)
  assert.deepEqual(omegaOptions([id,interrupt]),{...defaults,interrupt:true})
  assert.equal(omegaOptions(['a'.repeat(48)]).id,'a'.repeat(48))
  assert.throws(()=>omegaOptions([]),/Usage:/)
  for(const invalid of ['',undefined,42,'ABC','../run','a b','a'.repeat(49)]) assert.throws(()=>omegaOptions([invalid]),/Usage:/)
})

test('keep candidate paths intact and accept independent option ordering',()=>{
  assert.deepEqual(omegaOptions([id,...c]),{id,interrupt:false,candidate,sonar:undefined})
  assert.deepEqual(omegaOptions([id,...c,...s]),{id,interrupt:false,candidate,sonar})
  for(const args of [[interrupt,...c,...s],[interrupt,...s,...c],[...c,interrupt,...s],
    [...s,interrupt,...c],[...c,...s,interrupt],[...s,...c,interrupt]]){
    assert.deepEqual(omegaOptions([id,...args]),{id,interrupt:true,candidate,sonar})
  }
})

test('reject unknown, repeated, incomplete or misplaced options and standalone sonar',()=>{
  for(const args of [['--unknown'],['extra'],[interrupt,interrupt],[...c,...c],[...c,...s,...s],
    [...s],[...s,interrupt],['--candidate'],c.slice(0,-1),[...c,'--sonar'],[...c,...s.slice(0,-1)],
    [...c,...s,'extra']]) assert.throws(()=>omegaOptions([id,...args]),/Usage:/)
})

test('every option value must be a nonblank string and cannot consume another flag',()=>{
  const args=[id,...c,...s]
  for(const index of [2,3,4,6,7]){
    for(const invalid of ['', '  ',null,1,interrupt,'--unknown']) assert.throws(()=>omegaOptions(args.with(index,invalid)),/Usage:/)
  }
})

test('require a lowercase full commit SHA',()=>{
  for(const revision of ['HEAD','a'.repeat(39),'a'.repeat(41),'A'.repeat(40),'g'.repeat(40)]){
    assert.throws(()=>omegaOptions([id,...c.with(2,revision)]),/Usage:/)
  }
})

const after='--interrupt-after'

test('allow each offline stage and reject candidate-only stages',()=>{
  for(const interruptAfter of ['baseline','source-1','verify-1','source-2','verify-2']){
    assert.deepEqual(omegaOptions([id,after,interruptAfter]),{id,interrupt:false,candidate:undefined,sonar:undefined,interruptAfter})
  }
  for(const stage of ['scope','candidate','unknown']) assert.throws(()=>omegaOptions([id,after,stage]),/Usage:/)
})

test('validate the interruption stage against candidate mode regardless of option order',()=>{
  for(const interruptAfter of ['scope','baseline','candidate']){
    const a=[after,interruptAfter]
    assert.deepEqual(omegaOptions([id,...a,...c]),{id,interrupt:false,candidate,sonar:undefined,interruptAfter})
    for(const args of [[...a,...c,...s],[...a,...s,...c],[...c,...a,...s],
      [...s,...a,...c],[...c,...s,...a],[...s,...c,...a]]){
      assert.deepEqual(omegaOptions([id,...args]),{id,interrupt:false,candidate,sonar,interruptAfter})
    }
  }
  for(const stage of ['source-1','verify-1','source-2','verify-2','unknown']){
    assert.throws(()=>omegaOptions([id,after,stage,...c]),/Usage:/)
    assert.throws(()=>omegaOptions([id,...c,after,stage]),/Usage:/)
  }
})

test('reject missing, repeated or conflicting interruption options',()=>{
  assert.throws(()=>omegaOptions([id,after]),/Usage:/)
  for(const invalid of ['', '  ',null,1,interrupt,'--unknown']) assert.throws(()=>omegaOptions([id,after,invalid]),/Usage:/)
  for(const mode of [[],c]){
    assert.throws(()=>omegaOptions([id,after,'baseline',...mode,after,'baseline']),/Usage:/)
    assert.throws(()=>omegaOptions([id,interrupt,...mode,after,'baseline']),/Usage:/)
    assert.throws(()=>omegaOptions([id,after,'baseline',...mode,interrupt]),/Usage:/)
  }
  assert.throws(()=>omegaOptions([id,after,'source-1',after,'verify-1']),/Usage:/)
})
