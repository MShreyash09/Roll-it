import {execFileSync} from 'node:child_process'
import {supported} from './discovery/discover.mjs'
const git=(...args)=>execFileSync('git',['--no-replace-objects',...args],{encoding:'utf8',maxBuffer:16*1024*1024})
export function snapshot(ref){
  if(!ref||!/^([a-f0-9]{7,40}|HEAD)$/i.test(ref))throw Error('Use a commit SHA or HEAD')
  const sha=git('rev-parse','--verify',ref+'^{commit}').trim()
  const files={}
  for(const file of git('ls-tree','-r','-z','--name-only',sha).split('\0')){
    if(!supported(file)||/(^|\/)(node_modules|dist|build|coverage|vendor)\//.test(file))continue
    files[file]=git('cat-file','blob',sha+':'+file)
  }
  return {sha,files}
}
