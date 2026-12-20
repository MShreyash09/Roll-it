import {repairScope} from './repair-scope.mjs'
import {readFileSync} from 'node:fs'
import {reproduce} from './reproduce.mjs'
import {execFileSync} from 'node:child_process'
import {supported} from './discovery/discover.mjs'
import {impact} from './discovery/impact.mjs'
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:16*1024*1024})
function snapshot(ref){
  if(!ref||!/^([a-f0-9]{7,40}|HEAD)$/i.test(ref))throw Error('Use a commit SHA or HEAD')
  const sha=git('rev-parse','--verify',ref+'^{commit}').trim()
  const files={}
  for(const file of git('ls-tree','-r','-z','--name-only',sha).split('\0')){
    if(!supported(file)||/(^|\/)(node_modules|dist|build|coverage|vendor)\//.test(file))continue
    files[file]=git('cat-file','blob',sha+':'+file)
  }
  return {sha,files}
}
const base=snapshot(process.argv[2]),head=snapshot(process.argv[3]??'HEAD')
const result=impact(base.files,head.files)
const mode=process.argv[4]
if(mode==='--scope' && process.argv.length!==7)
  throw Error('Usage: BASE HEAD --scope CANDIDATE ADAPTER')
if (mode==='--replay' || mode==='--scope') {
  const fixtures=JSON.parse(readFileSync(0,'utf8').replace(/^\uFEFF/,''))
  const evidence=reproduce(result,fixtures,base.sha,head.sha)
  if(mode==='--scope'){
    evidence.repair=repairScope(evidence,process.argv[5],process.argv[6])
    if(evidence.repair.status==='blocked') evidence.needsReview=true
  }
  console.log(JSON.stringify(evidence,null,2))
  if(evidence.needsReview)process.exitCode=2
} else {
  if(process.argv[4])throw Error('Expected --replay or --scope')
  console.log(JSON.stringify({base:base.sha,head:head.sha,...result},null,2))
  if(!result.findings.length||result.unknown.length||result.findings.some(f=>f.status!=='no detected removal'))process.exitCode=2
}
