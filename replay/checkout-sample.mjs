import {tool} from '../src/tools.mjs'
import {mkdtempSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'

// This reviewed fetch site passes exactly the inner order to a separate adapter.
export const client=`import {adapt} from './adapter.mjs'
export async function checkout(id){
  const response=await fetch(\`/orders/\${id}\`)
  const payload=await response.json()
  const version=response.headers.get('X-API-Version')
  return adapt({v:version==='1'?1:version==='2'?2:null,body:payload.order})
}`
export const original=`export function adapt({body}){
  return {decision:'accept',value:{id:body.customer_id,city:body.billing_city}}
}`
export const compatible=`export function adapt({v,body}){
  const id=v===1?body.customer_id:v===2?body.customer?.id:null
  const city=v===1?body.billing_city:body.customer?.billing?.city
  if(typeof id!=='string'||typeof city!=='string') return {decision:'review'}
  return {decision:'accept',value:{id,city}}
}`

const provider=v=>`import express from 'express'
const app=express()
app.get('/orders/:id',getOrder)
function getOrder(req,res){
  const {id,city,shipping}=req.app.locals.orders[req.params.id]
  res.set('X-API-Version','${v}')
  res.json({order:${v===1?'{customer_id:id,billing_city:city}':'{customer:{id,billing:{city},shipping:{city:shipping}}}'}})
}`

export function sampleRepository(){
  const dir=mkdtempSync(join(tmpdir(),'roll-it-checkout-'))
  const git=(...args)=>execFileSync(tool('git'),['-c','user.name=Fixture','-c','user.email=fixture@example.invalid',
    '-c','core.autocrlf=false',...args],{cwd:dir,encoding:'utf8'}).trim()
  git('init','-q')
  function commit(files,parent){
    if(parent)git('read-tree',parent)
    for(const [file,source] of Object.entries(files)){
      writeFileSync(join(dir,file),source)
      git('add','--',file)
    }
    return git('commit-tree',git('write-tree'),...(parent?['-p',parent]:[]),'-m','checkout fixture')
  }
  const base=commit({'client.mjs':client,'adapter.mjs':original,'provider.mjs':provider(1)})
  const head=commit({'provider.mjs':provider(2)},base)
  const candidate=commit({'adapter.mjs':compatible},head)
  return {dir,base,head,candidate,commit}
}
