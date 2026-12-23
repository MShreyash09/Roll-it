import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {coordinate} from '../src/recovery-coordinator.mjs'
import {waitForCheck} from '../src/wait-check.mjs'
import {projectMorning} from '../src/morning-store.mjs'

const hash=s=>createHash('sha256').update(s).digest('hex')
const revision='a'.repeat(40)
const next='b'.repeat(40)
function setup(){
  const dir=mkdtempSync(join(tmpdir(),'omega-recovery-'))
  const save=(name,value)=>writeFileSync(join(dir,name),value)
  const read=name=>readFileSync(join(dir,name),'utf8')
  save('adapter.mjs','old')
  const report={id:'test',mode:'live',status:'blocked',jobs:[],checkout:{generator:'tirion',candidate:{revision,sha256:hash('old')}}}
  let requests=0
  const options={dir,report,quality:{revision,pullRequest:'3'},readHead:()=>revision,
    readCheck:()=> 'success',poll:read=>waitForCheck(read,{attempts:1}),
    async run({source,quality}){
      if(source==='old'){
        requests++
        save('recovery.request',hash(source))
        save('recovery.jsonl',JSON.stringify({revision,gate:'ERROR'})+'\n'+JSON.stringify({role:'recover',result:{action:'repair',feedback:['javascript:S2871:2']}}))
        save('recovered.mjs','new')
        save('recovery-receipt.json',JSON.stringify({original:hash(source),sha256:hash('new')}))
        return {status:'awaiting fresh scan'}
      }
      assert.equal(quality.revision,next)
      return {status:'verified',sha256:hash(source)}
    }}
  return {options,read,save,requests:()=>requests}
}
test('approval and scan timeouts resume without another generation and keep original blocked',async()=>{
  const {options,read,requests}=setup()
  assert.equal(await coordinate(options),'awaiting approval')
  options.readHead=()=>next
  assert.equal(await coordinate({...options,readCheck:()=> 'pending'}),'awaiting scan')
  assert.equal(await coordinate(options),'verified')
  assert.equal(requests(),1)
  const report=JSON.parse(read('morning.json'))
  assert.equal(report.status,'blocked')
  assert.equal(report.recovery.after,'OK')
  for(const name of ['morning.html','morning.md'])assert.match(read(name),/javascript:S2871/)
})
test('changed replacement or different PR cannot consume a saved receipt',async()=>{
  const {options,save,requests}=setup()
  await coordinate(options)
  await assert.rejects(coordinate({...options,quality:{revision,pullRequest:'4'}}),/binding/)
  save('recovered.mjs','tampered')
  await assert.rejects(coordinate(options),/receipt/)
  assert.equal(requests(),1)
})
test('bounded polling stops immediately on failure and rejects unknown responses',async()=>{
  let sleeps=0
  const values=['pending','failure','success']
  assert.equal(await waitForCheck(()=>values.shift(),{sleep:()=>sleeps++}),'failure')
  assert.equal(sleeps,1)
  await assert.rejects(waitForCheck(()=> 'unknown'))
})
test('recovery report excludes source, raw messages, and untrusted rule strings',()=>{
  const {recovery}=projectMorning({recovery:{status:'quarantined',rule:'<script>',source:'secret',message:'raw'}})
  assert.deepEqual(recovery,{status:'quarantined'})
})
