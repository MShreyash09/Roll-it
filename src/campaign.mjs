import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'

export const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const consumers=['invoice','notification','checkout']

export function campaign({path,pin,makeRows,dispatch,afterCreate=()=>{}}){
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
      CREATE TABLE IF NOT EXISTS inputs(id INTEGER PRIMARY KEY CHECK(id=1), pin TEXT, fixtures TEXT, hash TEXT);
      CREATE TABLE IF NOT EXISTS jobs(consumer TEXT PRIMARY KEY, input TEXT, output TEXT, hash TEXT, session TEXT, completed TEXT);
      CREATE TABLE IF NOT EXISTS drafts(consumer TEXT PRIMARY KEY, candidate TEXT, state TEXT);
      CREATE TABLE IF NOT EXISTS receipts(consumer TEXT PRIMARY KEY, candidate TEXT);`)
    const rows=transaction(()=>{
      const saved=db.prepare('SELECT * FROM inputs').get()
      if(saved){
        if(saved.pin!==pin || digest(saved.fixtures)!==saved.hash) throw Error('Campaign inputs changed. Use a new campaign ID')
        return JSON.parse(saved.fixtures)
      }
      const fixtures=JSON.stringify(makeRows())
      db.prepare('INSERT INTO inputs VALUES(1,?,?,?)').run(pin,fixtures,digest(fixtures))
      return JSON.parse(fixtures)
    })
    const jobs=[]
    for(const consumer of consumers){
      const task=consumer==='checkout'?{consumer,rows}:{consumer}
      const input=digest([pin,task])
      const job=transaction(()=>{
        const saved=db.prepare('SELECT * FROM jobs WHERE consumer=?').get(consumer)
        if(saved){
          if(saved.input!==input || digest(saved.output)!==saved.hash) throw Error('Invalid saved verification')
          return {...saved,reused:true}
        }
        const {session,result}=dispatch(task)
        if(!session || result.consumer!==consumer) throw Error('Mismatched Omega result')
        const output=JSON.stringify(result)
        const hash=digest(output),completed=new Date().toISOString()
        db.prepare('INSERT INTO jobs VALUES(?,?,?,?,?,?)').run(consumer,input,output,hash,session,completed)
        return {consumer,input,output,hash,session,completed,reused:false}
      })
      const {output,...summary}=job
      const result=JSON.parse(output)
      jobs.push({...summary,status:result.status,attempts:result.report?.attempts})
    }
    const report={pin,jobs,publish:false,mode:'offline',status:'blocked'}
    const attempts=jobs[2].attempts
    if(jobs[0].status!=='passed'||jobs[1].status!=='passed'||jobs[2].status!=='verified'||
       attempts?.length!==2||!attempts[0].failed.includes('rollback')||attempts[1].failed.length||
       !/^[a-f0-9]{64}$/.test(attempts[1].sha256)) return report
    const candidate=attempts[1].sha256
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
