import test from 'node:test'
import assert from 'node:assert/strict'
import {cases,score} from './run.mjs'
import {adapt} from './example.mjs'
const rows=cases('public-v1')
const out=rows.map(r=>adapt(r.input))
test('all 12 scenario families represented and reference agrees',()=>{
 assert.equal(new Set(rows.map(r=>r.id)).size,12)
 assert.equal(score(rows,out).failures.length,0)
})
test('truncation and reordered outputs fail closed',()=>{
 assert.throws(()=>score(rows,out.slice(1)))
 assert.ok(score(rows,out.toReversed()).failures.length)
})
const mutations=[
 ['missing version defaults to V1',5,r=>r.input.v===null?{decision:'accept',value:r.input.body.amount*100}:null],
 ['shipping replaces billing',2,r=>r.input.body.customer?{decision:'accept',value:{id:r.input.body.customer.id,city:'other'}}:null],
 ['lossy ID conversion',3,r=>typeof r.input.body.id==='string'&&!r.input.body.city?{decision:'accept',value:String(Number(r.input.body.id))}:null],
 ['rollback drops V1 name',12,r=>r.input.body.name?{decision:'review'}:null],
 ['round fractional rupees',4,r=>r.input.v===2&&'amount' in r.input.body?{decision:'accept',value:Math.round(r.input.body.amount/100)*100}:null],
 ['assume paise on V1',4,r=>r.input.v===1&&'amount' in r.input.body?{decision:'accept',value:r.input.body.amount}:null]
]
for(const [name,id,mutate] of mutations)test(name,()=>{
 const report=score(rows,rows.map((r,i)=>mutate(r)??out[i]))
 assert.deepEqual(report.failedCases,[id])
 assert.equal(report.legacyFailures>0,name==='assume paise on V1')
})
import {mkdtempSync,rmSync,existsSync,readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
test('local recovery after publish before checkpoint, including second restart',t=>{
 const cwd=mkdtempSync(join(tmpdir(),'roll-it-'))
 t.after(()=>rmSync(cwd,{recursive:true,force:true}))
 const run=mode=>spawnSync(process.execPath,[join(import.meta.dirname,'recovery.mjs'),mode],{cwd,timeout:5000}).status
 assert.equal(run('interrupt'),73)
 assert.equal(existsSync(join(cwd,'checkpoint')),false)
 assert.equal(run('resume'),0)
 assert.equal(run('resume'),0)
 assert.equal(readFileSync(join(cwd,'events'),'utf8'),'verify\npublish\n')
 assert.equal(readFileSync(join(cwd,'checkpoint'),'utf8'),'PR-42')
})

test('unknown versions cannot authorize a monetary conversion',()=>{
 for(const v of [3,99,'1','2',true]){
   for(const amount of [0,1500]){
     assert.deepEqual(adapt({v,body:{amount}}),{decision:'review'})
   }
 }
})
