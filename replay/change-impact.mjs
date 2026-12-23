import {execFileSync} from 'node:child_process'
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {base,head} from './products.mjs'
import {example} from './reproduce-demo.mjs'
import {tool} from '../src/tools.mjs'
import {snapshot} from '../src/snapshot.mjs'
import {impact} from '../src/discovery/impact.mjs'
import {reproduce} from '../src/reproduce.mjs'
import {writeMorning} from '../src/morning-store.mjs'

const root=resolve(import.meta.dirname,'..','.roll-it')
mkdirSync(root,{recursive:true})
const dir=mkdtempSync(join(root,'impact-'))
const repo=join(dir,'sample')
mkdirSync(repo)
process.chdir(repo)
const git=(...args)=>execFileSync(tool('git'),['-c','user.name=Fixture','-c','user.email=fixture@example.invalid',
  '-c','commit.gpgSign=false',...args],{encoding:'utf8'}).trim()
git('init','-q')
mkdirSync('routes')
function commit(files,message){
  for(const [file,code] of Object.entries(files))writeFileSync(file,code)
  git('add','.')
  git('commit','-qm',message)
  return snapshot('HEAD')
}
const before=commit(base,'Serve price and name')
const after=commit(head,'Replace price with amount')
const {fixtures}=example()
fixtures.base=before.sha
fixtures.head=after.sha
writeFileSync(join(dir,'fixtures.json'),JSON.stringify(fixtures,null,2))
const report=impact(before.files,after.files)
const evidence=reproduce(report,fixtures,before.sha,after.sha)
console.table(evidence.impact.map(({file,line,field,status,reason})=>({file,line,field,status,reason})))
writeMorning(dir,{id:'git-impact',mode:'impact',ended:new Date().toISOString(),revision:after.sha,jobs:[],publish:false,
  status:evidence.needsReview?'blocked':'complete',impact:evidence.impact,
  reason:'Synthetic Git change. Replay checks recorded reads only.'})
console.log('Base',before.sha,'Head',after.sha)
console.log(join(dir,'morning.html'))
