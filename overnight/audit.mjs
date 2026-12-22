import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

// Audit the published campaign only. Never open a caller-supplied path.
const dir=new URL('../runs/six-hours-78705b03-4e2e-4aad-bcf3-c6fb58471125/',import.meta.url)
const read=name=>readFileSync(new URL(name,dir),'utf8')
const plan=JSON.parse(read('plan.json'))
const events=read('events.jsonl').trimEnd().split('\n').map(line=>JSON.parse(line))
const start=events.shift()
assert.equal(start.event,'start')
assert.equal(start.id,plan.id)
const sessions=new Set()
let checks=0,errors=0,mismatches=0,last=start,retry=false
for(const row of events){
  const gap=Date.parse(row.at)-Date.parse(last.at)
  assert.ok(gap>=0 && gap<=120000 && row.elapsedMs>=last.elapsedMs)
  assert.ok(Math.abs(Date.parse(row.at)-Date.parse(start.started)-row.elapsedMs)<30002)
  last=row
  if(row.event==='end'){
    assert.equal(row,events.at(-1))
    break
  }
  assert.equal(row.kind,sessions.size%2?'checkout':'github')
  assert.equal(row.first,1+Math.floor(sessions.size/2)*plan.count)
  assert.equal(row.attempt,retry?2:1)
  if(row.event==='error'){
    errors++
    retry=true
    continue
  }
  assert.equal(row.event,'batch')
  retry=false
  assert.ok(row.session && !sessions.has(row.session))
  assert.equal(row.checks,plan.count*6+(sessions.size===0?37:0))
  sessions.add(row.session)
  checks+=row.checks
  for(const n of Object.values(row.failures)) mismatches+=n
}
console.log({started:start.started,latest:last.at,batches:sessions.size,checks,errors,mismatches,
  status:last.event==='end'?last.status:'incomplete'})
if(last.event!=='end') process.exitCode=2
else{
  const summary=JSON.parse(read('summary.json'))
  for(const [key,value] of Object.entries(summary)) assert.equal(last[key],value)
  assert.equal(last.id,plan.id)
  assert.equal(last.started,start.started)
  assert.equal(last.batches,sessions.size)
  assert.equal(last.checks,checks)
  assert.equal(last.errors,errors)
  assert.equal(last.mismatches,mismatches)
  assert.ok(!retry && !mismatches && sessions.size>0 && sessions.size%2===0)
  if(plan.mode==='six-hours'){
    assert.equal(last.status,'completed')
    assert.ok(last.elapsedMs>=21600000 && Date.parse(last.ended)-Date.parse(start.started)>=21600000)
  }else assert.equal(last.status,'smoke-only')
}

