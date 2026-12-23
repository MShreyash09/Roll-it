import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {isolated} from './isolate.mjs'

export function verify(source,rows){
  const sha256=createHash('sha256').update(source).digest('hex')
  const checks=rows.length
  if(!checks)return {sha256,status:'unavailable',checks,failedPhases:[]}
  const inputs=rows.map(row=>row.input)
  let output
  try {output=isolated(source,inputs)}
  catch {return {sha256,status:'unavailable',checks,failedPhases:[]}}
  const valid=Array.isArray(output)&&output.length===checks
  const failedPhases=[...new Set(rows
    .filter((row,i)=>!valid||!isDeepStrictEqual(output[i],row.expected))
    .map(row=>row.phase))]
  return {sha256,status:failedPhases.length?'failed':'passed',checks,failedPhases}
}
