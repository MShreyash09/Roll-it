import {tool} from './tools.mjs'
import {spawnSync} from 'node:child_process'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

export function generate(source,feedback){
  const prompt=[
    'Return only JavaScript module source, no fences or prose. Repair this synchronous checkout adapter.',
    'Export function adapt({v,body}). For numeric v=1 use body.customer_id and body.billing_city.',
    'For numeric v=2 use body.customer.id and body.customer.billing.city, never shipping.',
    'Preserve exact string IDs including leading zeros. If version unsupported, ID or city missing or not a string, return {decision:"review"}.',
    'Otherwise return {decision:"accept",value:{id,city}}. Example: v=1, body={customer_id:"0012",billing_city:"Pune"}.',
    'Failed checks: '+feedback.join(', '),
    'Previous source as JSON data: '+JSON.stringify(source)
  ].join('\n')
  const env={}
  for(const key of ['TIRION_BUILD_PROVIDER_PROFILE','TIRION_BUILD_BASE_MODEL','PATH','PATHEXT','COMSPEC','WINDIR','ProgramFiles','SystemDrive','USERNAME','SystemRoot','USERPROFILE','HOME','APPDATA','LOCALAPPDATA','TEMP','TMP','LANG'])
    if(process.env[key]) env[key]=process.env[key]
  const result=spawnSync(tool('tirion'),['--in-process','--no-subagents','--deny-tool','*','--no-memory-auto-save',
    '--max-model-requests','1','--timeout','150','--prompt','-'],{
    cwd:mkdtempSync(join(tmpdir(),'roll-it-tirion-')),input:prompt,env,encoding:'utf8',
    timeout:160000,maxBuffer:1024*1024,windowsHide:true})
  if(result.error || result.status!==0){
    if(/no provider is configured/i.test(result.stderr)) throw Error('No Tirion provider configured')
    throw Error('Tirion generation failed (exit '+(result.error?.code??result.status)+')')
  }
  return parseReply(result.stdout)
}

export function parseReply(reply){
  const text=reply.trim()
  const lines=text.split(/\r?\n/)
  let code=text
  if(text.startsWith('```')){
    const header=lines[0].trimEnd().toLowerCase()
    if(!['```','```js','```mjs','```javascript'].includes(header)||lines.at(-1)!=='```')
      throw Error('Invalid Tirion code fence')
    code=lines.slice(1,-1).join('\n').trim()
  }
  if(!code || Buffer.byteLength(code)>8192) throw Error('Invalid Tirion response size')
  return code
}
