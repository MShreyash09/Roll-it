import {readFileSync,writeFileSync} from 'node:fs'
import {repair} from './repair.mjs'
import {withStages} from './stages.mjs'
import {branchOriginal,generateBranch} from './branch-repair.mjs'
import {generate} from './tirion.mjs'

export function verifyLive({consumer,rows,checkpoint},{request,run}={}){
  const github=consumer==='github-branch'
  request ??= github ? generateBranch : generate
  if(!github && consumer!=='checkout') throw Error('Expected checkout consumer')
  if(!Array.isArray(rows)||!checkpoint) throw Error('Missing checkout rows or checkpoint')
  return withStages(checkpoint,stage=>{
    // The source stage commits the generated module before any verification.
    const report=repair({consumer,original:github?branchOriginal:undefined,rows,run,stage,save(){},
      request(source,feedback,n,original){
        try{
          // A crash may lose the response after billing. An unpaired marker
          // blocks a second request even if the SQLite transaction rolls back.
          writeFileSync(checkpoint.path+'.request-'+n,'reserved\n',{flag:'wx',flush:true,mode:0o600})
        }catch(error){
          if(error.code==='EEXIST') return null
          throw error
        }
        try{return request(source,feedback,n,original)}
        catch{return null}
      }
    })
    return {consumer,status:report.status,report:{...report,generator:'tirion'}}
  })
}

if(process.argv[1]===import.meta.filename){
  const job=JSON.parse(readFileSync(0,'utf8'))
  process.stdout.write(JSON.stringify(verifyLive(job))+'\n')
}
