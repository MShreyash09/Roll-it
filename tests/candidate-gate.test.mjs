import test from 'node:test'
import assert from 'node:assert/strict'
import {candidateGate} from '../src/candidate-gate.mjs'

const candidate=Object.freeze({project:'demo',revision:'a'.repeat(40),adapter:'src/checkout.mjs',sha256:'b'.repeat(64)})
const scan=Object.freeze({...candidate,scope:'branch',branch:'fix/checkout',analysisId:'a1',
  analyzedAt:'2026-12-20T12:00:00Z',included:true,analysisStatus:'SUCCESS',gate:'OK'})

function expectBlocked(evidence,identity=candidate){
  const result=candidateGate(identity,evidence)
  assert.equal(result.status,'blocked')
  assert.ok(result.reason)
  assert.equal(result.publish,false)
}

test('branch gate returns only the verified identity and scan metadata without authorizing publication',()=>{
  const result=candidateGate(candidate,{...scan,issues:[{message:'private'}],token:'secret'})
  assert.deepEqual(result,{status:'passed',reason:'candidate quality gate passed',publish:false,...candidate,
    scope:'branch',branch:'fix/checkout',analysisId:'a1',analyzedAt:scan.analyzedAt})
})

test('a candidate pull request targeting main can qualify',()=>{
  const pr={...scan,branch:undefined,scope:'pullRequest',pullRequest:'42',targetBranch:'main',
    analyzedAt:'2026-12-20T12:00:00.123Z'}
  const result=candidateGate(candidate,pr)
  assert.equal(result.status,'passed')
  assert.equal(result.pullRequest,'42')
  assert.equal(result.targetBranch,'main')
  assert.equal(result.publish,false)
  expectBlocked({...pr,pullRequest:''})
  expectBlocked({...pr,targetBranch:undefined})
})

test('missing evidence or a passing main scan cannot qualify',()=>{
  expectBlocked(null)
  expectBlocked(undefined)
  expectBlocked({project:candidate.project,revision:candidate.revision,analysisId:'a1',status:'OK',check:'passed'})
  for(const branch of ['main','refs/heads/main','origin/main','',undefined]) expectBlocked({...scan,branch})
  expectBlocked({...scan,scope:'main'})
  expectBlocked({...scan,scope:'pullRequest'})
})

test('a different project, commit, adapter or later repair invalidates the scan',()=>{
  for(const change of [{project:'other'},{revision:'c'.repeat(40)},{adapter:'other.mjs'},{sha256:'d'.repeat(64)}])
    expectBlocked(scan,{...candidate,...change})
})

test('missing or malformed identity cannot match itself',()=>{
  expectBlocked(scan,null)
  for(const change of [{project:' '},{revision:'HEAD'},{adapter:undefined},{sha256:'abc'}])
    expectBlocked({...scan,...change},{...candidate,...change})
  for(const key of Object.keys(scan)) expectBlocked({...scan,[key]:undefined})
})

test('stale, undated or superseded analyses block',()=>{
  for(const change of [{analysisId:' '},{stale:true},{latestAnalysisId:'a2'},
    {analyzedAt:'invalid'},{analyzedAt:'2026-02-30T00:00:00Z'}])
    expectBlocked({...scan,...change})
})

test('requires successful analysis, explicit adapter inclusion and a green quality gate',()=>{
  for(const included of [false,1,'true']) expectBlocked({...scan,included})
  for(const analysisStatus of ['PENDING','FAILED','CANCELED']) expectBlocked({...scan,analysisStatus})
  for(const gate of ['ERROR','WARN','NONE','UNKNOWN']) expectBlocked({...scan,gate})
})
