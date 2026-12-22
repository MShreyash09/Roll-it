import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {pullRequestEvidence} from '../src/sonar-pr.mjs'
import {candidateGate} from '../src/candidate-gate.mjs'
import {project} from '../src/sonar.mjs'
import {omegaOptions} from '../src/omega-options.mjs'

const revision='a'.repeat(40)
const bytes=new TextEncoder().encode('export default 1\n')
const sha256=createHash('sha256').update(bytes).digest('hex')
const candidate={project,adapter:'adapter.mjs',revision,sha256}
const analyzedAt='2026-01-01T00:00:00.000Z'
const head={branch:'feature/demo',checkId:7,completedAt:analyzedAt}
const pr={key:'12',branch:head.branch,base:'main',commit:{sha:revision},
  analysisDate:analyzedAt,status:{qualityGateStatus:'OK'}}

function fixture({rows=()=>[pr],raw=bytes,gate='OK',identity=candidate,
  liveRevision=revision,nextHead=head}={}){
  const requests=[],heads=[]
  let lists=0
  const fetch=async input=>{
    const url=new URL(input.url??input)
    const path=url.pathname.split('/').slice(-2).join('/')
    requests.push([path,[...url.searchParams].sort(([a],[b])=>a.localeCompare(b))])
    if(path==='project_pull_requests/list') return Response.json({pullRequests:rows(++lists)})
    if(path==='sources/raw') return new Response(raw)
    if(path==='qualitygates/project_status') return Response.json({projectStatus:{status:gate}})
    assert.fail(`Unexpected Sonar endpoint: ${url.pathname}`)
  }
  const readHead=async (key,committed)=>{
    heads.push([key,committed])
    if(committed.revision!==liveRevision) throw Error('Candidate is not the current PR head')
    return heads.length===1?head:nextHead
  }
  return {requests,heads,read:()=>pullRequestEvidence('test',identity,'12',fetch,readHead)}
}

test('only the exact stable PR snapshot passes, with no main-branch fallback',async ()=>{
  const {read,requests,heads}=fixture()
  const scope={scope:'pullRequest',pullRequest:'12',targetBranch:'main'}
  const analysisId='github-check-7'
  const evidence=await read()
  assert.deepEqual(evidence,{...candidate,...scope,analysisId,analysisStatus:'SUCCESS',
    analyzedAt,latestAnalysisId:analysisId,included:true,gate:'OK'})
  assert.deepEqual(candidateGate(candidate,evidence),{...candidate,...scope,analysisId,analyzedAt,
    status:'passed',reason:'candidate quality gate passed',publish:false})
  assert.deepEqual(heads,[['12',candidate],['12',candidate]])
  const list=['project_pull_requests/list',[['project',project]]]
  assert.deepEqual(requests,[list,
    ['sources/raw',[['key',`${project}:adapter.mjs`],['pullRequest','12']]],
    ['qualitygates/project_status',[['projectKey',project],['pullRequest','12']]],list])
})

for(const [name,options,error] of [
  ['missing SHA',{rows:()=>[{...pr,commit:{}}]},/missing or stale/i],
  ['target other than main',{rows:()=>[{...pr,base:'release'}]},/missing or stale/i],
  ['cross-PR evidence',{rows:()=>[{...pr,key:'13'}]},/missing or stale/i],
  ['duplicate PR',{rows:()=>[pr,{...pr}]},/missing or stale/i],
  ['mismatched project',{identity:{...candidate,project:project+'-other'}},/invalid pull request scan identity/i],
  ['non-current head',{liveRevision:'b'.repeat(40)},/not the current PR head/i],
  ['analysis checkpoint change',{rows:n=>[n===1?pr:{...pr,analysisDate:'2026-01-02T00:00:00Z'}]},/changed while reading/i],
  ['head checkpoint change',{nextHead:{...head,checkId:8}},/changed while reading/i],
  ['disagreeing quality gate',{gate:'ERROR'},/quality gate status mismatch/i],
]){
  test(`rejects ${name}`,async ()=>assert.rejects(fixture(options).read(),error))
}

for(const [name,options,reason] of [
  ['wrong bytes',{raw:new TextEncoder().encode('export default 2\n')},'candidate analysis mismatch: sha256'],
  ['failing quality gate',{gate:'ERROR',rows:()=>[{...pr,status:{qualityGateStatus:'ERROR'}}]},
    'candidate quality gate did not pass'],
]){
  test(`blocks ${name}`,async ()=>{
    assert.deepEqual(candidateGate(candidate,await fixture(options).read()),
      {status:'blocked',reason,publish:false})
  })
}

test('omega CLI accepts a live PR and rejects invalid PR arguments and combinations',()=>{
  assert.deepEqual(omegaOptions(['demo','--live','--quality-pr','12',revision]).quality,
    {pullRequest:'12',revision})
  for(const args of [
    ['demo','--quality-pr','12',revision],
    ['demo','--live','--quality-pr','0',revision],
    ['demo','--live','--quality-pr','12'],
    ['demo','--live','--quality-pr','12','main'],
    ['demo','--live','--quality-pr','12',revision,'--quality-pr','13',revision],
    ['demo','--live','--quality-pull-request','12',revision],
      ['demo','--live','--quality','fix',revision,'task','--quality-pr','12',revision],
    ['demo','--live','--quality-pr','12',revision,'--quality','fix',revision,'task'],
  ]) assert.throws(()=>omegaOptions(args),/Usage:/,JSON.stringify(args))
})

test('Sonar may append exactly one LF to the verified GitHub source',async ()=>{
  for(const source of ['export default 1','export default 1\n']){
    const identity={...candidate,sha256:createHash('sha256').update(source).digest('hex')}
    for(const suffix of ['', '\n', '\n\n', '\r\n', ' ', ' \n', '2\n']){
      const evidence=await fixture({identity,raw:source+suffix}).read()
      const expected=suffix===''||suffix==='\n'?'passed':'blocked'
      assert.equal(candidateGate(identity,evidence).status,expected,JSON.stringify({source,suffix}))
    }
  }
  const withoutLF=await fixture({raw:'export default 1'}).read()
  assert.equal(candidateGate(candidate,withoutLF).status,'blocked')
})
