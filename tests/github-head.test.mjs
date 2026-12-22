import test from 'node:test'
import assert from 'node:assert/strict'
import {project} from '../src/sonar.mjs'
import {githubHead} from '../src/github-head.mjs'

const repo='MShreyash09/Roll-it'
const revision='a'.repeat(40)
const blobSha='b'.repeat(40)
const candidate={revision,adapter:'adapter.mjs',project,
  sha256:'2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824'}
const branch='sonar/adapter-check'
const dashboard=`https://sonarcloud.io/dashboard?id=${candidate.project}`

function fixture(){
  const pr={state:'open',head:{repo:{full_name:repo},ref:branch,sha:revision},
    base:{ref:'main'},changed_files:1}
  const files=[{filename:'adapter.mjs',status:'modified',sha:blobSha}]
  const blob={encoding:'base64',content:'aGVs\nbG8='}
  const check={id:42,head_sha:revision,name:'SonarCloud Code Analysis',
    app:{id:12526,slug:'sonarqubecloud'},status:'completed',conclusion:'success',
    completed_at:'2026-01-01T00:00:00Z',details_url:dashboard+'&pullRequest=12'}
  const checks=[check]
  const routes={
    [`repos/${repo}/pulls/12`]:()=>pr,
    [`repos/${repo}/pulls/12/files`]:()=>files,
    [`repos/${repo}/git/blobs/${blobSha}`]:()=>blob,
    [`repos/${repo}/commits/${revision}/check-runs?per_page=100&filter=all`]:
      ()=>({total_count:checks.length,check_runs:checks})
  }
  function api(path){
    if(!Object.hasOwn(routes,path))throw Error(`Unexpected API path: ${path}`)
    return routes[path]()
  }
  return {api,pr,files,blob,check,checks}
}

test('verifies the candidate PR head, adapter blob and SonarCloud check',()=>{
  assert.throws(()=>githubHead('0',candidate,fixture().api),/Invalid pull request number/)
  const {api,check}=fixture()
  assert.deepEqual(githubHead('12',candidate,api),
    {branch,checkId:42,completedAt:check.completed_at})
})

const prError='Pull request does not match the candidate'
const checkError='Latest SonarCloud check did not verify the candidate'
for(const [name,mutate,message] of [
  ['a fork',({pr})=>{pr.head.repo.full_name='someone/Roll-it'},prError],
  ['a replaced head',({pr})=>{pr.head.sha='c'.repeat(40)},prError],
  ['another changed file',({files})=>{
    files.push({...files[0],filename:'README.md'})
  },'Pull request must change only the adapter'],
  ['different blob bytes',({blob})=>{blob.content='d29ybGQ='},
    'Adapter blob does not match the candidate'],
  ['an unrelated app',({check})=>{check.app={id:1,slug:'other-app'}},checkError],
  ['a newer pending check',({check,checks})=>{
    checks.push({...check,id:43,status:'in_progress',conclusion:null,completed_at:null})
  },checkError],
  ['a newer failed check',({check,checks})=>{
    checks.push({...check,id:43,conclusion:'failure'})
  },checkError],
  ['a main check',({check})=>{check.details_url=dashboard},checkError],
  ['a PR ID mismatch',({check})=>{check.details_url=dashboard+'&pullRequest=13'},checkError],
  ['a target mismatch',({check})=>{
    check.details_url='https://sonarcloud.io/dashboard?id=other-project&pullRequest=12'
  },checkError]
]){
  test(`rejects ${name}`,()=>{
    const evidence=fixture()
    mutate(evidence)
    assert.throws(()=>githubHead('12',candidate,evidence.api),{message})
  })
}

test('sanitizes API failures',()=>{
  const failure=Error('private API response')
  assert.throws(()=>githubHead('12',candidate,()=>{throw failure}),error=>{
    assert.equal(error.message,'Unable to read GitHub evidence')
    assert.equal(error.cause,undefined)
    return true
  })
})
