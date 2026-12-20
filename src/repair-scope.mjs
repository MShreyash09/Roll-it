import {git,commitId} from './git.mjs'

const protectedNames=new Set(['__tests__','test','tests','spec','specs','benchmark','coverage','node_modules'])
export function protectedPath(path){
  if(typeof path!=='string'||path.includes('\\')||path.includes('\uFFFD'))return true
  const parts=path.toLowerCase().split('/')
  if(parts.some(part=>!part||part==='.'||part==='..'||protectedNames.has(part)))return true
  return parts.at(-1).startsWith('sonar')||path.toLowerCase().includes('.test.')||path.toLowerCase().includes('.spec.')
}
// Check the full tree, including files ignored by source discovery.
export function repairScope(evidence,ref,adapter,consumer=adapter){
  if(!adapter)throw Error('Expected repository-relative adapter path')
  const candidate=commitId(ref)
  const {base,head,results,unknown,unusedSamples}=evidence
  if(![base,head].every(id=>typeof id==='string'&&/^[a-f0-9]{40}$/.test(id)))
    throw Error('Expected full replay commit IDs')
  const report={candidate,adapter,publish:false}
  const reject=reason=>({...report,status:'blocked',reason})
  const resolved=row=>row.status==='difference reproduced' || row.status==='observed reads preserved'
  if(unknown.length || unusedSamples || !results.every(resolved))
    return reject('unresolved replay evidence')
  if(!results.some(row=>row.file===consumer && row.status==='difference reproduced'))
    return reject('no reproduced difference for this adapter')
  if(protectedPath(adapter))
    return reject('protected or ambiguous path')
  const parents=git('rev-list','--parents','-1',candidate).trim().split(' ')
  if(parents.length!==2 || parents[1]!==head)
    return reject('expected a single repair commit directly on the replay head')
  // Compare complete names locally. An adapter or consumer never becomes a Git pathspec.
  const diff=(from,to,format)=>git('diff-tree','--no-commit-id','--no-renames',
    '--no-ext-diff','--ignore-submodules=none',format,'--no-abbrev','-r','-z',from,to,'--').split('\0')
  const changed=new Set(diff(base,head,'--name-only'))
  if(consumer!==adapter && changed.has(consumer))
    return reject('consumer changed since baseline discovery')
  if(changed.has(adapter))
    return reject('adapter changed since baseline discovery')
  const [metadata,path,end,...extra]=diff(head,candidate,'--raw')
  if(path!==adapter || end!=='' || extra.length)
    return reject('expected exactly one changed file matching the approved adapter')
  const [from,to,oldBlob,newBlob,status]=metadata.split(' ')
  if(status!=='M' || !/^:100(644|755)$/.test(from) || from.slice(1)!==to)
    return reject('expected a regular file edit without mode changes')
  return {...report,status:'in scope',oldBlob,newBlob}
}
