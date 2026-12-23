import {isDeepStrictEqual} from 'node:util'

function verdict(finding,field,samples){
  if(finding.status==='review'||field==null)return ['review',finding.reason??'Unresolved read']
  const removed=finding.broken?.includes(field)
  if(!samples.length)return removed?['potential break','Field removed, no replay']:
    ['unverified','No replay coverage']
  if(samples.some(s=>!s.observations||s.status==='blocked'||s.status==='review'))
    return ['review','Incomplete or conflicting replay']
  const values=samples.map(s=>s.observations.find(row=>row.field===field))
  if(values.some(v=>!v))return ['review','Missing observation']
  if(values.some(v=>v.after.missing))return ['confirmed break','Field missing in replay']
  if(values.some(v=>!isDeepStrictEqual(v.expected,v.after.value)))
    return ['confirmed break','Value changed in replay']
  return ['preserved','Matched recorded expectations']
}

// One edge per read site. Request matching still uses the fetch line.
export function graph(report,results=[]){
  return report.findings.flatMap(finding=>{
    const {consumer,route}=finding
    const samples=results.filter(s=>s.file===consumer.file&&s.line===consumer.line)
    const sites=consumer.sites?.length?consumer.sites:[{line:consumer.line}]
    return sites.map(({field,line})=>{
      const [status,reason]=verdict(finding,field,samples)
      return {endpoint:consumer.method+' '+(route?.path??consumer.path),provider:route?.file,
        providerLine:route?.line,file:consumer.file,fetchLine:consumer.line,line,field,status,reason}
    })
  })
}
