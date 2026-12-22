import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { branchCases } from '../src/branch-cases.mjs'
import { omegaOptions } from '../src/omega-options.mjs'
import { replayBranch } from '../replay/github-branch.mjs'
import { verifyLive } from '../src/live-worker.mjs'
import { liveCampaign } from '../src/generated-quality.mjs'
import { renderReport } from '../src/morning-html.mjs'
import { projectMorning } from '../src/morning-store.mjs'

const repo = {repo:'react/react',id:10270250,status:200}
const capture={
  before:{...repo,version:'2022-11-28',body:{master_branch:'main',default_branch:'main'}},
  after:{...repo,version:'2026-03-10',body:{default_branch:'main'}}
}

test('GitHub migration requires matching records, trusted versions and a real removal',()=>{
  assert.throws(()=>omegaOptions(['demo','--github']))
  assert.ok(omegaOptions(['demo','--github','--live']).github)
  for(const bad of [{id:1},{version:'2022-11-28'},{status:404},{body:capture.before.body},{body:{default_branch:'other'}}])
    assert.throws(()=>branchCases({...capture,after:{...capture.after,...bad}}))
  assert.equal(replayBranch(capture,'master_branch').results[0].status,'difference reproduced')
  assert.equal(replayBranch(capture,'default_branch').needsReview,false)
})

test('single GitHub job fails closed without quality and reuses its candidate on resume',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'roll-github-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const rows=branchCases(capture)
  const options={path:join(dir,'state.sqlite'),pin:'github',github:true,makeRows:()=>rows,
    dispatch(task,input){
      assert.equal(task.consumer,'github-branch')
      const result=verifyLive({...task,checkpoint:{input,path:join(dir,'stages.sqlite')}},{
        request:()=> 'test candidate',
        run:source=>source==='test candidate'?rows.map(row=>row.expected):rows.map(row=>
          ({decision:'accept',value:row.input.body?.master_branch}))
      })
      return {session:'test',result}
    }}
  const first=await liveCampaign(options)
  assert.equal(first.status,'blocked')
  assert.equal(first.jobs.length,1)
  assert.equal(first.checkout.status,'verified')
  assert.equal(first.checkout.checks,37)
  assert.equal(first.publish,false)
  const again=await liveCampaign({...options,makeRows:assert.fail,dispatch:assert.fail})
  assert.equal(again.jobs[0].reused,true)
  assert.equal(again.status,'blocked')
  const html=renderReport(projectMorning({...again,migration:{repo:'react/react',realChecks:3,guardChecks:34}}))
  assert.match(html,/GitHub branch migration/)
  assert.doesNotMatch(html,/Checkout verification|ready for human review/i)
})
