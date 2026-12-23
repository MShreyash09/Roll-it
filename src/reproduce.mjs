import {graph} from './discovery/graph.mjs'
import {isDeepStrictEqual as equal} from 'node:util'
import {createHash} from 'node:crypto'

const digest = data => createHash('sha256').update(JSON.stringify(data)).digest('hex')
const own = (obj,key) => obj != null && Object.hasOwn(obj,key)
const record = obj => obj !== null && typeof obj === 'object' && !Array.isArray(obj)

function matches(path,request) {
  const segments = path.split('/')
  const actual = request.split('/')
  return segments.length === actual.length && segments.every((segment,i) =>
    /^:\w+$/.test(segment) ? Boolean(actual[i]) : segment === actual[i])
}

function compare(finding, sample) {
  const {consumer,route,current} = finding
  const {request,expected,before,after} = sample
  const blocked = reason => ({status:'blocked',reason})
  if (!record(request) || typeof request.path !== 'string' ||
      request.method !== consumer.method || !matches(route.path,request.path) ||
      !matches(consumer.path,request.path) || !matches(current.path,request.path)) {
    return blocked('request does not match the discovered endpoint')
  }
  if (![expected,before,after].every(record) || !record(before.body) || !record(after.body) ||
      !own(before,'id') || before.id == null || before.id !== after.id ||
      before.id !== sample.transaction) return blocked('unpaired transaction or missing body')
  if (before.status !== 200 || after.status !== 200) return blocked('expected HTTP 200 pair')
  if (consumer.fields.some(field=>!own(expected,field))) return blocked('missing expected value')
  const observations=consumer.fields.map(field=>({
    field,expected:expected[field],
    before:own(before.body,field)?{value:before.body[field]}:{missing:true},
    after:own(after.body,field)?{value:after.body[field]}:{missing:true}
  }))
  const bad = side => observations.some(row=>row[side].missing || !equal(row[side].value,row.expected))
  if (bad('before')) return {...blocked('baseline violates approved expectation'),observations}
  if (finding.broken?.some(field=>own(after.body,field))) {
    return {...blocked('snapshot contradicts static removal'),observations}
  }
  return {status:bad('after')?'difference reproduced':'observed reads preserved',observations}
}

// Fixtures are data only. Never load or execute code from either inspected revision.
export function reproduce(report, fixtures, base, head) {
  if (!record(fixtures) || fixtures.base!==base || fixtures.head!==head ||
      !Array.isArray(fixtures.samples)) throw Error('Expected samples pinned to both revisions')
  const results=[]
  const unused=new Set(fixtures.samples)
  for (const finding of report.findings) {
    const {consumer,status}=finding
    const location={file:consumer.file,line:consumer.line,staticStatus:status}
    const samples=fixtures.samples.filter(s=>s?.file===consumer.file && s.line===consumer.line)
    if (status==='review'||!samples.length||!consumer.fields?.length) {
      results.push({...location,status:'review',reason:finding.reason??'missing replay coverage'})
      continue
    }
    for (const sample of samples) {
      unused.delete(sample)
      results.push({...location,transaction:sample.transaction,...compare(finding,sample)})
    }
  }
  const complete=results.length>0 && !unused.size && !report.unknown.length &&
    results.every(r=>r.status==='observed reads preserved')
  return {base,head,impact:graph(report,results),fixtureDigest:digest(fixtures),scope:'recorded top-level reads only',
    results,unknown:report.unknown,unusedSamples:unused.size,needsReview:!complete,publish:false}
}
