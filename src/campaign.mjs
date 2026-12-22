import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'

export const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const consumers=['invoice','notification','checkout']
const validDigest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)

function verifiedCandidate(attempts){
  if(!Array.isArray(attempts)||attempts.length<1||attempts.length>2) return
  for(const [index,attempt] of attempts.entries()){
    if(attempt?.number!==index+1||!validDigest(attempt.sha256)||!validDigest(attempt.outputDigest)) return
    const {failed}=attempt
    if(!Array.isArray(failed)||failed.some(reason=>typeof reason!=='string'||!reason.trim())) return
    // Repair stops at the first pass, so only the final attempt may pass.
    if((failed.length===0)!==(index===attempts.length-1)) return
  }
  return attempts.at(-1).sha256
}

function liveEvidence(checkout){
  const failures=checkout?.baselineFailures
  return checkout?.generator==='tirion'&&checkout.status==='verified'&&checkout.publish===false&&
    Array.isArray(failures)&&failures.includes('upgrade')&&!failures.includes('baseline')&&!failures.includes('rollback')
}

function completedCandidate(mode,jobs,checkout){
  if(mode==='live' && jobs.length===1 && jobs[0].consumer==='github-branch'){
    if(liveEvidence(checkout) && jobs[0].status==='verified') return verifiedCandidate(jobs[0].attempts)
    return
  }
  if(mode!=='offline' && (mode!=='live'||!liveEvidence(checkout)))return
  if(jobs[0].status!=='passed'||jobs[1].status!=='passed'||jobs[2].status!=='verified')return
  return verifiedCandidate(jobs[2].attempts)
}

function isAdapter(consumer){
  return consumer==='github-branch'||consumer==='checkout'
}

function campaignConsumers(github,mode,deferDraft){
  if(github && (mode!=='live'||!deferDraft))throw Error('GitHub requires live verification')
  return github ? ['github-branch'] : consumers
}

export function campaign({path,pin,makeRows,dispatch,afterCreate=()=>{},mode='offline',deferDraft=false,github=false,onProgress=()=>{}}){
  const selected = campaignConsumers(github,mode,deferDraft)
  const db=new DatabaseSync(path)
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE')
    try{
      const result=fn()
      db.exec('COMMIT')
      return result
    }catch(error){
      db.exec('ROLLBACK')
      throw error
    }
  }
  try{
    db.exec(`PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS timeline(id INTEGER PRIMARY KEY CHECK(id=1), started TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS inputs(id INTEGER PRIMARY KEY CHECK(id=1), pin TEXT, fixtures TEXT, hash TEXT);
      CREATE TABLE IF NOT EXISTS jobs(consumer TEXT PRIMARY KEY, input TEXT, output TEXT, hash TEXT, session TEXT, completed TEXT);
      CREATE TABLE IF NOT EXISTS drafts(consumer TEXT PRIMARY KEY, candidate TEXT, state TEXT);
      CREATE TABLE IF NOT EXISTS receipts(consumer TEXT PRIMARY KEY, candidate TEXT);`)
    const rows=transaction(()=>{
      db.prepare('INSERT OR IGNORE INTO timeline VALUES(1,?)').run(new Date().toISOString())
      const saved=db.prepare('SELECT * FROM inputs').get()
      if(saved){
        if(saved.pin!==pin || digest(saved.fixtures)!==saved.hash) throw Error('Campaign inputs changed. Use a new campaign ID')
        return JSON.parse(saved.fixtures)
      }
      const fixtures=JSON.stringify(makeRows())
      db.prepare('INSERT INTO inputs VALUES(1,?,?,?)').run(pin,fixtures,digest(fixtures))
      return JSON.parse(fixtures)
    })
    const {started}=db.prepare('SELECT started FROM timeline').get()
    const jobs=[]
    onProgress({started,mode,jobs})
    let checkout
    for(const consumer of selected){
      const task={consumer}
      if(isAdapter(consumer)){
        if(mode==='candidate') task.candidate=rows
        else task.rows=rows
      }
      const input=digest([pin,task])
      const job=transaction(()=>{
        const saved=db.prepare('SELECT * FROM jobs WHERE consumer=?').get(consumer)
        if(saved){
          if(saved.input!==input || digest(saved.output)!==saved.hash) throw Error('Invalid saved verification')
          return {...saved,reused:true}
        }
        const {session,result}=dispatch(task,input)
        if(!session || result.consumer!==consumer) throw Error('Mismatched Omega result')
        const output=JSON.stringify(result)
        const hash=digest(output),completed=new Date().toISOString()
        db.prepare('INSERT INTO jobs VALUES(?,?,?,?,?,?)').run(consumer,input,output,hash,session,completed)
        return {consumer,input,output,hash,session,completed,reused:false}
      })
      const {output,...summary}=job
      const result=JSON.parse(output)
      if(isAdapter(consumer)) checkout=result.report
      const decisions=Array.isArray(result.report)?result.report.map(({name,decision})=>({name,decision})):undefined
      jobs.push({...summary,status:result.status,decisions,attempts:result.report?.attempts,stages:result.stages})
      onProgress({started,mode,jobs,checkout})
    }
    const report={pin,jobs,started,publish:false,mode,status:'blocked'}
    if(mode==='live'||mode==='candidate')report.checkout=checkout
    const candidate=completedCandidate(mode,jobs,checkout)
    if(!candidate) return report
    // The CLI verifies live source and fresh Sonar evidence outside the job
    // transaction. Never create a draft on that path.
    if(deferDraft)return {...report,verifiedSha256:candidate}
    // Simulate a separately committed remote side effect before our receipt.
    const created=transaction(()=>{
      const draft=db.prepare('SELECT * FROM drafts WHERE consumer=?').get('checkout')
      if(draft){
        if(draft.state!=='open'||draft.candidate!==candidate) throw Error('Closed or conflicting draft')
        return false
      }
      if(db.prepare('SELECT 1 FROM receipts').get()) throw Error('Missing recorded draft')
      db.prepare("INSERT INTO drafts VALUES('checkout',?,'open')").run(candidate)
      return true
    })
    if(created) afterCreate()
    db.prepare("INSERT OR IGNORE INTO receipts VALUES('checkout',?)").run(candidate)
    return {...report,status:'complete',simulatedDraft:{candidate,created}}
  }finally{db.close()}
}
