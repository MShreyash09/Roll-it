import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {isolated} from '../src/isolate.mjs'
import {branchCases} from '../src/branch-cases.mjs'
import {cases} from './cases.mjs'

const {kind,first,count,adapter,capture}=JSON.parse(readFileSync(0,'utf8'))
if(!['github','checkout'].includes(kind)) throw Error('Unknown contract')
const hash=data=>createHash('sha256').update(data).digest('hex')
const source=readFileSync('.roll-it/frozen/'+kind+'.mjs','utf8')
const projection=readFileSync('.roll-it/frozen/github.json','utf8')
if(hash(source)!==adapter || hash(projection)!==capture) throw Error('Inputs changed')
const rows=kind==='github' && first===1 ? branchCases(JSON.parse(projection)) : []
for(let n=first;n<first+count;n++) rows.push(...cases(kind,n))
const actual=isolated(source,rows.map(row=>row.input))
if(!Array.isArray(actual)||actual.length!==rows.length) throw Error('Invalid isolated output')
const failures={}
let example
for(const [i,row] of rows.entries()){
  if(isDeepStrictEqual(actual[i],row.expected)) continue
  failures[row.phase]=(failures[row.phase]??0)+1
  example??=i
}
console.log(JSON.stringify({kind,first,checks:rows.length,failures,example,
  oracle:hash(JSON.stringify(rows)),output:hash(JSON.stringify(actual))}))

