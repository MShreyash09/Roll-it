import {withStages} from './stages.mjs'
import {readFileSync} from 'node:fs'
import {verifyBehaviour} from './checkout.mjs'
import {digest} from './campaign.mjs'

// Omega receives the fixture location and digest, never the ledger on argv.
// This trusted worker alone loads the ledger. Only inputs reach the adapter.
const {consumer,candidate,checkpoint}=JSON.parse(readFileSync(0,'utf8'))
if(consumer!=='checkout'||!candidate) throw Error('Expected pinned checkout task')
const fixtures=JSON.parse(readFileSync(candidate.fixtures,'utf8').replace(/^\uFEFF/,''))
if(digest(fixtures)!==candidate.fixtureDigest) throw Error('Checkout fixtures changed after dispatch')
process.chdir(candidate.repo)
const result=withStages(checkpoint,stage=>{
  const report=verifyBehaviour({fixtures,candidate:candidate.revision,stage})
  return {consumer,status:report.behaviour??'blocked',report}
})
console.log(JSON.stringify(result))
