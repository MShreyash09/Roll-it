import {DatabaseSync} from 'node:sqlite'
import {digest} from './campaign.mjs'

// The coordinator's job transaction may roll back. Use a separate database
// so each completed checkout stage survives independently of that transaction.
export function withStages({path,input,interruptAfter},compute){
  if(!path||typeof input!=='string'||!/^[0-9a-f]{64}$/.test(input))
    throw Error('Invalid checkout checkpoint identity')
  const db=new DatabaseSync(path)
  const stages=[]
  let previous=input
  try{
    db.exec(`PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS stages(
        position INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL,
        input TEXT NOT NULL, output TEXT NOT NULL, hash TEXT NOT NULL, completed TEXT NOT NULL
      )`)
    const read=db.prepare('SELECT * FROM stages WHERE position=?')
    const insert=db.prepare('INSERT INTO stages VALUES(?,?,?,?,?,?)')
    function stage(name,work){
      const position=stages.length+1
      const key=digest([input,previous,position,name])
      db.exec('BEGIN IMMEDIATE')
      let entry
      try{
        const saved=read.get(position)
        if(saved){
          if(saved.name!==name||saved.input!==key||saved.hash!==digest([key,saved.output]))
            throw Error('Invalid saved checkout stage: '+name)
          entry={...saved,reused:true}
        }else{
          if(db.prepare('SELECT 1 FROM stages WHERE position>?').get(position))
            throw Error('Missing intermediate checkout stage')
          const value=work()
          if(value===undefined||typeof value?.then==='function') throw Error('Expected synchronous stage result')
          const output=JSON.stringify(value)
          const hash=digest([key,output]),completed=new Date().toISOString()
          insert.run(position,name,key,output,hash,completed)
          entry={name,output,hash,completed,reused:false}
        }
        db.exec('COMMIT')
      }catch(error){
        db.exec('ROLLBACK')
        throw error
      }
      const {completed,hash,reused}=entry
      stages.push({name,completed,hash,reused})
      previous=hash
      if(!reused && interruptAfter===name) process.exit(73)
      return JSON.parse(entry.output)
    }
    const result=compute(stage)
    if(read.get(stages.length+1)) throw Error('Unexpected trailing checkout stage')
    return {...result,stages}
  }finally{db.close()}
}
