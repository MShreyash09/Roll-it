import {readFileSync} from 'node:fs'
import {verifyCheckout} from './checkout.mjs'
import {branchEvidence} from './sonar.mjs'

const [candidate,branch,taskId,...extra]=process.argv.slice(2)
if(!candidate||Boolean(branch)!==Boolean(taskId)||extra.length)
  throw Error('Usage: node check-checkout.mjs CANDIDATE [BRANCH TASK_ID] < fixtures.json')
const token=process.env.SONAR_TOKEN
delete process.env.SONAR_TOKEN
const fixtures=JSON.parse(readFileSync(0,'utf8').replace(/^\uFEFF/,''))
const scan=branch?identity=>branchEvidence(token,identity,branch,taskId):undefined
const report=await verifyCheckout({fixtures,candidate,scan})
console.log(JSON.stringify(report,null,2))
if(report.status==='blocked')process.exitCode=2
