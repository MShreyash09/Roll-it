import {execFileSync} from 'node:child_process'
import {tool} from './tools.mjs'

function readGit(args,input){
  return execFileSync(tool('git'),['--no-replace-objects',...args],
    {input,encoding:'utf8',maxBuffer:16*1024*1024})
}

export const git=(...args)=>readGit(args)
export function commitId(ref){
  if(typeof ref!=='string'||!/^(?:[a-f0-9]{7,40}|HEAD)$/i.test(ref))
    throw Error('Use a commit SHA or HEAD')
  // Resolve a single revision over stdin. Only Git's full object ID can become an argument.
  const result=readGit(['cat-file','--batch-check=%(objectname) %(objecttype)'],ref+'^{commit}\n')
  const match=/^([a-f0-9]{40}) commit\r?\n$/.exec(result)
  if(!match)throw Error('Expected a unique commit')
  return match[1]
}
