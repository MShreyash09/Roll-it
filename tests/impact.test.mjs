import {tool} from '../src/tools.mjs'
import {example} from '../replay/reproduce-demo.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {impact} from '../src/discovery/impact.mjs'
import {discover} from '../src/discovery/discover.mjs'
import {base,head} from '../replay/products.mjs'
test('mounted Express route excludes comments, strings and shadowed variables',()=>{
 const {endpoints}=discover(base)
 assert.equal(endpoints.length,1)
 assert.equal(endpoints[0].path,'/api/products/:id')
 assert.deepEqual(endpoints[0].middleware,['auth'])
})
test('removed price affects invoice only',()=>{
 const {findings}=impact(base,head)
 assert.deepEqual(findings.map(f=>f.status),['affected','no detected removal'])
 assert.deepEqual(findings[0].broken,['price'])
})
test('invalid candidate syntax blocks conclusions',()=>{
 const result=impact(base,{...head,'app.js':'const ='})
 assert.equal(result.unknown[0].reason,'parse error')
 assert.ok(result.findings.every(f=>f.status==='review'))
})
test('dynamic reads and deleted endpoints require review',()=>{
 const dynamic={...base,'invoice.ts':base['invoice.ts'].replace('p.price','p[key]')}
 assert.equal(impact(dynamic,head).findings[0].status,'review')
 assert.equal(impact(base,{}).findings[0].status,'review')
})
test('changing numeric scale is invisible to field comparison',()=>{
 const other={...base,'routes/products.js':base['routes/products.js'].replace('500','50000')}
 assert.equal(impact(base,other).findings[0].status,'no detected removal')
})
import {execFileSync,spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync,mkdirSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
test('CLI compares committed snapshots even with uncommitted edits',t=>{
 const cwd=mkdtempSync(join(tmpdir(),'roll-it-git-'))
 t.after(()=>rmSync(cwd,{recursive:true,force:true}))
 const git=(...args)=>execFileSync(tool('git'),args,{cwd,encoding:'utf8'}).trim()
 git('init','-q')
 mkdirSync(join(cwd,'routes'))
 function commit(files){
   for(const [name,source] of Object.entries(files))writeFileSync(join(cwd,name),source)
   git('add','.')
   git('-c','user.name=Fixture','-c','user.email=test@example.invalid','-c','commit.gpgSign=false','commit','-qm','fixture')
   return git('rev-parse','HEAD')
 }
 const first=commit(base),second=commit(head)
 writeFileSync(join(cwd,'app.js'),'broken working copy!')
 const run=spawnSync(process.execPath,[join(import.meta.dirname,'../src/impact.mjs'),first],{cwd,encoding:'utf8'})
 assert.equal(run.status,2,run.stderr)
 const report=JSON.parse(run.stdout)
 assert.equal(report.head,second)
 assert.deepEqual(report.findings[0].broken,['price'])
 const {fixtures}=example()
 fixtures.base=first
 fixtures.head=second
 const replay=spawnSync(process.execPath,[join(import.meta.dirname,'../src/impact.mjs'),first,second,'--replay'],{cwd,encoding:'utf8',input:JSON.stringify(fixtures)})
 assert.equal(replay.status,2,replay.stderr)
 assert.deepEqual(JSON.parse(replay.stdout).results.map(r=>r.status),['difference reproduced','observed reads preserved'])
})

test('repair scope checks the entire candidate tree without executing it',t=>{
 const cwd=mkdtempSync(join(tmpdir(),'roll-it-scope-'))
 t.after(()=>rmSync(cwd,{recursive:true,force:true}))
 const git=(...args)=>execFileSync(tool('git'),['-c','user.name=Fixture','-c','user.email=test@example.invalid',...args],{cwd,encoding:'utf8'}).trim()
 git('init','-q')
 mkdirSync(join(cwd,'routes'))
 function revision(files,parent,mode){
   if(parent) git('read-tree',parent)
   for(const [name,source] of Object.entries(files)){
     writeFileSync(join(cwd,name),source)
     git('add','--',name)
   }
   if(mode) git('update-index','--chmod=+x','invoice.ts')
   return git('commit-tree',git('write-tree'),...(parent?['-p',parent]:[]),'-m','fixture')
 }
 const first=revision(base),second=revision(head,first)
 const patch={'invoice.ts':base['invoice.ts'].replace('p.price','p.amount')}
 const candidate=revision(patch,second)
 function check(sha,adapter='invoice.ts',target=second,editSamples){
   const {fixtures}=example()
   fixtures.base=first
   fixtures.head=target
   editSamples?.(fixtures.samples)
   const run=spawnSync(process.execPath,[join(import.meta.dirname,'../src/impact.mjs'),first,target,'--scope',sha,adapter],
     {cwd,encoding:'utf8',input:JSON.stringify(fixtures)})
   assert.equal(run.status,2,run.stderr)
   const report=JSON.parse(run.stdout)
   assert.equal(report.publish,false)
   assert.equal(report.needsReview,true)
   assert.equal(report.repair.candidate,sha)
   return report.repair
 }
 const valid=check(candidate)
 assert.equal(valid.status,'in scope')
 assert.equal(valid.newBlob,git('rev-parse',candidate+':invoice.ts'))
 assert.match(check(candidate,'title.jsx').reason,/no reproduced/)
 assert.match(check(candidate,'invoice.ts',second,samples=>samples.pop()).reason,/unresolved/)
 const mixed=check(candidate,'invoice.ts',second,samples=>{
   const title=samples.find(sample=>sample.file==='title.jsx')
   title.after={...title.after,status:500}
 })
 assert.equal(mixed.status,'blocked')
 assert.match(mixed.reason,/unresolved/)
 assert.match(check(revision({...patch,'sonar-project.properties':'x'},second)).reason,/exactly one/)
 assert.match(check(revision(patch,second,true)).reason,/mode/)
 assert.match(check(revision({},second)).reason,/exactly one/)
 assert.match(check(revision(patch,first)).reason,/directly/)
 const drift=revision({...head,'invoice.ts':base['invoice.ts']+' // changed'},first)
 assert.match(check(revision(patch,drift),'invoice.ts',drift).reason,/since baseline/)
})
