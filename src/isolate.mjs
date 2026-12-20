import {tool} from './tools.mjs'
import {resolve} from 'node:path'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,readFileSync} from 'node:fs'

const hostRoot=resolve(import.meta.dirname,'..')
const preferred='.roll-it/runtime/package/bin/node'
// Keep previously installed WSL runtimes usable after the rename.
const runtime=existsSync(resolve(hostRoot,preferred))?preferred:'.nightwatch/runtime/package/bin/node'
export const runtimeDigest=()=>createHash('sha256').update(readFileSync(resolve(hostRoot,runtime))).digest('hex')

// Only source and public input values cross the boundary. No oracle or repository mount.
const worker=[
  "import {existsSync,readFileSync} from 'node:fs'",
  "const {source,inputs}=JSON.parse(readFileSync(0,'utf8'))",
  "const {adapt}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))",
  "console.log(JSON.stringify(inputs.map(x=>adapt(x))))"
].join('\n')

export function isolated(source,inputs){
  const cmd=['/usr/bin/timeout','-k','1','9','/usr/bin/prlimit','--cpu=5','--nproc=64',
    '--nofile=64','--core=0','--data=393216000','--','/usr/bin/bwrap',
    '--unshare-all','--unshare-user','--disable-userns','--die-with-parent','--new-session',
    '--clearenv','--cap-drop','ALL','--ro-bind','/usr/lib','/usr/lib',
    '--ro-bind','/usr/lib64','/usr/lib64','--symlink','usr/lib','/lib',
    '--symlink','usr/lib64','/lib64','--ro-bind',runtime,'/node','--dev','/dev',
    '--remount-ro','/','/node','--permission','--max-old-space-size=64','--input-type=module','-e',worker]
  if(process.platform==='win32') cmd.unshift(tool('wsl'),'--exec')
  const result=spawnSync(cmd[0],cmd.slice(1),{cwd:hostRoot,input:JSON.stringify({source,inputs}),
    encoding:'utf8',timeout:15000,maxBuffer:1024*1024,windowsHide:true})
  if(result.error || result.status!==0){
    if(result.error || [125,126,127].includes(result.status) || /^(bwrap|prlimit|wsl):/im.test(result.stderr))
      throw Error('Isolation unavailable or resource limit exceeded')
    return null
  }
  try {return JSON.parse(result.stdout)} catch {return null}
}
