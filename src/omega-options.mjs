const usage='Usage: node src/omega.mjs CAMPAIGN_ID [--interrupt] [--candidate REPO FULL_SHA FIXTURES [--sonar BRANCH TASK_ID]]'

export function omegaOptions(argv){
  if(!Array.isArray(argv)) throw Error(usage)
  const id=argv[0]
  if(typeof id!=='string'||!/^[a-z0-9_-]{1,48}$/.test(id)) throw Error(usage)
  let interrupt=false,candidate,sonar
  let i=1
  function value(){
    const arg=argv[i++]
    if(typeof arg!=='string'||!arg.trim()||arg.startsWith('--')) throw Error(usage)
    return arg
  }
  while(i<argv.length){
    const flag=argv[i++]
    if(flag==='--interrupt'&&!interrupt){
      interrupt=true
    }else if(flag==='--candidate'&&!candidate){
      candidate={repo:value(),revision:value(),fixtures:value()}
      if(!/^[a-f0-9]{40}$/.test(candidate.revision)) throw Error(usage)
    }else if(flag==='--sonar'&&!sonar){
      sonar={branch:value(),taskId:value()}
    }else throw Error(usage)
  }
  if(sonar&&!candidate) throw Error(usage)
  return {id,interrupt,candidate,sonar}
}
