import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {rmSync,writeFileSync} from 'node:fs'
import {sampleRepository,compatible} from '../replay/checkout-sample.mjs'
import {checkoutFixtures} from '../replay/checkout-demo.mjs'
import {verifyBehaviour,verifyCheckout} from '../src/checkout.mjs'
import {branchEvidence,project} from '../src/sonar.mjs'
import {candidateGate} from '../src/candidate-gate.mjs'

const sha256=source=>createHash('sha256').update(source).digest('hex')
function scanner(candidate,overrides={}){
  let count=0
  const mock=async(url,options)=>{
    assert.equal(url.origin,'https://sonarcloud.io')
    assert.equal(options.headers.Authorization,'Bearer test')
    const params=url.searchParams
    switch(url.pathname){
      case '/api/project_branches/list':
        return Response.json({branches:[{name:'fix',isMain:overrides.main??false}]})
      case '/api/ce/task':
        assert.equal(params.get('id'),'task')
        return Response.json({task:{id:'task',componentKey:project,status:overrides.task??'SUCCESS',analysisId:'one'}})
      case '/api/project_analyses/search':
        assert.equal(params.get('branch'),'fix')
        return Response.json({analyses:[{key:++count===2&&overrides.race?'two':'one',
          revision:overrides.revision??candidate.revision,date:'2026-12-20T12:00:00+0000'}]})
      case '/api/sources/raw':
        assert.equal(params.get('key'),project+':adapter.mjs')
        assert.equal(params.get('branch'),'fix')
        return new Response(overrides.source??compatible)
      case '/api/qualitygates/project_status':
        assert.equal(params.get('analysisId'),'one')
        return Response.json({projectStatus:{status:overrides.gate??'OK'}})
      default:assert.fail(url.pathname)
    }
  }
  return branchEvidence('test',candidate,'fix','task',mock)
}

test('branch reader blocks stale, pending, changed, main, wrong bytes and failed gate',async()=>{
  const identity={project,revision:'a'.repeat(40),adapter:'adapter.mjs',sha256:sha256(compatible)}
  assert.equal(candidateGate(identity,await scanner(identity)).status,'passed')
  for(const override of [{main:true},{revision:'b'.repeat(40)},{task:'PENDING'},{race:true}])
    await assert.rejects(scanner(identity,override))
  for(const override of [{source:'different'},{source:''},{gate:'ERROR'}])
    assert.equal(candidateGate(identity,await scanner(identity,override)).status,'blocked')
})

function setup(t){
  const root=process.cwd()
  const repo=sampleRepository()
  process.chdir(repo.dir)
  t.after(()=>{process.chdir(root);rmSync(repo.dir,{recursive:true,force:true})})
  return {...repo,fixtures:checkoutFixtures(repo.base,repo.head)}
}

test('checkout only accepts a frozen client, ledger and trusted version',async t=>{
  const {fixtures,candidate,head,commit}=setup(t)
  const run=()=>assert.fail('must stop before adapter execution')
  const unsafe=commit({'client.mjs':'// changed caller','adapter.mjs':compatible},head)
  assert.match((await verifyCheckout({fixtures,candidate:unsafe,run})).reason,/exactly one/)
  fixtures.samples[0].after.version='1'
  assert.match((await verifyCheckout({fixtures,candidate,run})).reason,/version/)
  fixtures.samples[0].after.version='2'
  delete fixtures.samples[1].ledger
  assert.match((await verifyCheckout({fixtures,candidate,run})).reason,/ledger/)
})

test('checkout resumes after a saved baseline without rerunning it',t=>{
  const {fixtures,candidate}=setup(t)
  const saved=new Map(),computed=[],runs=[]
  const stage=(name,compute)=>{
    if(!saved.has(name)){
      computed.push(name)
      saved.set(name,JSON.stringify(compute()))
      if(name==='baseline')throw Error('interrupted after baseline')
    }
    return JSON.parse(saved.get(name))
  }
  const run=(source,inputs)=>{
    const patched=source===compatible
    runs.push(patched?'patched':'original')
    return inputs.map(({v,body})=>{
      let id=null
      if(v===1)id=body.customer_id
      else if(patched&&v===2)id=body.customer?.id
      const city=v===1?body.billing_city:body.customer?.billing?.city
      return typeof id==='string'&&city?{decision:'accept',value:{id,city}}:{decision:'review'}
    })
  }
  const verify=()=>verifyBehaviour({fixtures,candidate,run,stage})
  assert.throws(verify,/interrupted after baseline/)
  const result=verify()
  assert.equal(result.behaviour,'passed')
  assert.deepEqual(verify(),result)
  assert.deepEqual(computed,['scope','baseline','candidate'])
  assert.deepEqual(runs,['original','patched'])
})

test('real Git and isolation bind the scored source to the analyzed revision',
  {skip:(process.env.ROLL_IT_ISOLATION??process.env.NIGHTWATCH_ISOLATION)!=='1'},async t=>{
    const {fixtures,candidate,head,commit}=setup(t)
    writeFileSync('adapter.mjs','throw Error("ignored working copy")')
    const result=await verifyCheckout({fixtures,candidate,scan:scanner})
    assert.equal(result.status,'ready for human review')
    assert.equal(result.publish,false)
    assert.equal(result.quality.revision,candidate)
    assert.equal(result.quality.sha256,sha256(compatible))
    assert.deepEqual(result.original.slice(0,3).map(r=>r.pass),[true,false,true])
    assert.ok(result.patched.every(r=>r.pass))
    const noScan=await verifyCheckout({fixtures,candidate})
    assert.equal(noScan.behaviour,'passed')
    assert.equal(noScan.status,'blocked')
    for(const source of [compatible.replace('billing?.city','shipping?.city'),
      compatible.replace('body.customer?.billing?.city','(body.customer?.billing?.city??body.customer?.shipping?.city)'),
      compatible.replace('const id=',"if(v===1)return {decision:'review'};const id=")]){
      const mutant=commit({'adapter.mjs':source},head)
      const rejected=await verifyCheckout({fixtures,candidate:mutant,scan:()=>assert.fail()})
      assert.equal(rejected.status,'blocked')
      assert.ok(rejected.patched.some(r=>!r.pass))
    }
  })

test('a different request order cannot qualify even when replay IDs match',async t=>{
  const {fixtures,candidate}=setup(t)
  fixtures.samples[1].request.path=fixtures.samples[0].request.path
  const result=await verifyCheckout({fixtures,candidate,run:()=>assert.fail()})
  assert.match(result.reason,/transaction/)
})

test('a raw difference that preserves business outputs does not justify a patch',async t=>{
  const {fixtures,candidate}=setup(t)
  let runs=0
  const run=(_source,inputs)=>{
    runs++
    const perOrder=inputs.length/fixtures.samples.length
    return inputs.map((_,i)=>{
      const {id,city}=fixtures.samples[Math.floor(i/perOrder)].ledger
      return {decision:'accept',value:{id,city}}
    })
  }
  const result=await verifyCheckout({fixtures,candidate,run})
  assert.equal(runs,1)
  assert.equal(result.reason,'no business regression')
  assert.equal(result.status,'blocked')
})
