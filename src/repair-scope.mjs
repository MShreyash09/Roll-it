import {execFileSync} from 'node:child_process'

const git=(...args)=>execFileSync('git',['--no-replace-objects',...args],
  {encoding:'utf8',maxBuffer:16*1024*1024})

// Check the full tree, including files ignored by source discovery.
export function repairScope(evidence,ref,adapter,consumer=adapter){
  if(!/^(?:[a-f0-9]{7,40}|HEAD)$/i.test(ref) || !adapter)
    throw Error('Expected candidate commit and repository-relative adapter path')
  const candidate=git('rev-parse','--verify',ref+'^{commit}').trim()
  const {base,head,results,unknown,unusedSamples}=evidence
  const report={candidate,adapter,publish:false}
  const reject=reason=>({...report,status:'blocked',reason})
  const resolved=row=>row.status==='difference reproduced' || row.status==='observed reads preserved'
  if(unknown.length || unusedSamples || !results.every(resolved))
    return reject('unresolved replay evidence')
  if(!results.some(row=>row.file===consumer && row.status==='difference reproduced'))
    return reject('no reproduced difference for this adapter')
  if(adapter.includes('\uFFFD') || /(^|\/)(__tests__|tests?|specs?|benchmark|coverage|node_modules)(\/|$)|\.(test|spec)\.|(^|\/)sonar[^/]*$/i.test(adapter))
    return reject('protected or ambiguous path')
  const parents=git('rev-list','--parents','-1',candidate).trim().split(' ')
  if(parents.length!==2 || parents[1]!==head)
    return reject('expected a single repair commit directly on the replay head')
  const diff=(from,to,...paths)=>git('diff-tree','--no-commit-id','--no-renames',
    '--no-ext-diff','--ignore-submodules=none','--raw','--no-abbrev','-r','-z',from,to,'--',...paths)
  if(consumer!==adapter && diff(base,head,':(top,literal)'+consumer))
    return reject('consumer changed since baseline discovery')
  if(diff(base,head,':(top,literal)'+adapter))
    return reject('adapter changed since baseline discovery')
  const [metadata,path,end,...extra]=diff(head,candidate).split('\0')
  if(path!==adapter || end!=='' || extra.length)
    return reject('expected exactly one changed file matching the approved adapter')
  const [from,to,oldBlob,newBlob,status]=metadata.split(' ')
  if(status!=='M' || !/^:100(644|755)$/.test(from) || from.slice(1)!==to)
    return reject('expected a regular file edit without mode changes')
  return {...report,status:'in scope',oldBlob,newBlob}
}
