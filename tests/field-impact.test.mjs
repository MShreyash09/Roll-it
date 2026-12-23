import test from 'node:test'
import assert from 'node:assert/strict'
import {base,head} from '../replay/products.mjs'
import {example} from '../replay/reproduce-demo.mjs'
import {impact} from '../src/discovery/impact.mjs'
import {graph} from '../src/discovery/graph.mjs'
import {reproduce} from '../src/reproduce.mjs'
import {projectMorning} from '../src/morning-store.mjs'
import {renderReport} from '../src/morning-html.mjs'

function analyse(body){
  const code="async function load(){const r=await fetch('/api/products/101');\n"+body+'}'
  return impact({...base,'invoice.ts':code},head)
}
test('aliased destructuring and optional or quoted reads locate actual field sites',()=>{
  for(const body of ['const {price: cost}=await r.json();return cost',
    "const p=await r.json();return p['price']",'const p=await r.json();return p?.price',
    'return (await r.json()).price']){
    const [edge]=graph(analyse(body))
    assert.equal(edge.line,2)
    assert.equal(edge.fetchLine,1)
    assert.equal(edge.status,'potential break')
    assert.equal(edge.provider,'routes/products.js')
  }
})
test('dynamic reads, mutation, unawaited JSON and escapes cannot be cleared',()=>{
  for(const body of ['return p[key]','p.price=0','return p','delete p.price','return p.price++']){
    assert.equal(graph(analyse('const p=await r.json();'+body))[0].status,'review')
  }
  assert.equal(graph(analyse('const p=r.json();return p.price'))[0].status,'review')
})
test('same line fetch sites cannot share a fixture',()=>{
  const report=impact({...base,'invoice.ts':base['invoice.ts']+base['invoice.ts'].replace('invoice','other')},head)
  assert.ok(report.findings.slice(0,2).every(f=>f.status==='review'))
})
test('replay distinguishes value drift and missing field from preserved reads',()=>{
  for(const rename of [false,true]){
    const {report,fixtures}=example(rename)
    const evidence=reproduce(report,fixtures,fixtures.base,fixtures.head)
    assert.deepEqual(evidence.impact.map(e=>e.status),['confirmed break','preserved'])
    assert.match(evidence.impact[0].reason,rename?/missing/:/changed/)
    const [edge]=evidence.impact
    const morning=projectMorning({id:'demo',jobs:[],status:'blocked',checkout:{impact:[{...edge,field:'<script>',body:'private-data'}]}})
    const html=renderReport(morning)
    assert.match(html,/&lt;script&gt;/)
    assert.doesNotMatch(html,/private-data|<script>/)
  }
})
test('contradictory replay stays unresolved',()=>{
  const {report,fixtures}=example()
  fixtures.samples[0].after.body.price=500
  assert.equal(reproduce(report,fixtures,fixtures.base,fixtures.head).impact[0].status,'review')
})
