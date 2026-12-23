import {graph} from './discovery/graph.mjs'
import {morningHTML} from './morning-html.mjs'
import {repairScope} from './repair-scope.mjs'
import {readFileSync} from 'node:fs'
import {reproduce} from './reproduce.mjs'
import {snapshot} from './snapshot.mjs'

import {impact} from './discovery/impact.mjs'
const base=snapshot(process.argv[2]),head=snapshot(process.argv[3]??'HEAD')
const result=impact(base.files,head.files)
const mode=process.argv[4]
if(mode==='--scope' && process.argv.length!==7)
  throw Error('Usage: BASE HEAD --scope CANDIDATE ADAPTER')
if (mode==='--report' || mode==='--replay' || mode==='--scope') {
  const fixtures=JSON.parse(readFileSync(0,'utf8').replace(/^\uFEFF/,''))
  const evidence=reproduce(result,fixtures,base.sha,head.sha)
  if(mode==='--scope'){
    evidence.repair=repairScope(evidence,process.argv[5],process.argv[6])
    if(evidence.repair.status==='blocked') evidence.needsReview=true
  }
  if(mode==='--report'){
    console.log(morningHTML({id:'git-impact',mode:'impact',ended:new Date().toISOString(),revision:head.sha,jobs:[],publish:false,
      status:evidence.needsReview?'blocked':'complete',impact:evidence.impact,
      reason:'Recorded field reads only. No adapter was executed.'}))
  }else console.log(JSON.stringify(evidence,null,2))
  if(evidence.needsReview)process.exitCode=2
} else {
  if(process.argv[4])throw Error('Expected --replay or --scope')
  console.log(JSON.stringify({base:base.sha,head:head.sha,impact:graph(result),...result},null,2))
  if(!result.findings.length||result.unknown.length||result.findings.some(f=>f.status!=='no detected removal'))process.exitCode=2
}
