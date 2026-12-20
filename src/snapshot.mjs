import {git,commitId} from './git.mjs'
import {supported} from './discovery/discover.mjs'
export function snapshot(ref){
  const sha=commitId(ref)
  const files={}
  for(const file of git('ls-tree','-r','-z','--name-only',sha).split('\0')){
    if(!supported(file)||/(^|\/)(node_modules|dist|build|coverage|vendor)\//.test(file))continue
    files[file]=git('cat-file','blob',sha+':'+file)
  }
  return {sha,files}
}
