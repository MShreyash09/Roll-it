const usage='Usage: node src/omega.mjs CAMPAIGN_ID [--interrupt | --interrupt-after STAGE] [--live | --candidate REPO FULL_SHA FIXTURES [--sonar BRANCH TASK_ID]]'

function readCandidate(value){
  const candidate={repo:value(),revision:value(),fixtures:value()}
  if(!/^[a-f0-9]{40}$/.test(candidate.revision)) throw Error(usage)
  return candidate
}

export function omegaOptions(argv){
  if(!Array.isArray(argv)) throw Error(usage)
  const id=argv[0]
  if(typeof id!=='string'||!/^[a-z0-9_-]{1,48}$/.test(id)) throw Error(usage)
  let interrupt=false,interruptAfter,candidate,sonar,live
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
    }else if(flag==='--interrupt-after'&&!interruptAfter){
      interruptAfter=value()
    }else if(flag==='--candidate'&&!candidate){
      candidate=readCandidate(value)
    }else if(flag==='--sonar'&&!sonar){
      sonar={branch:value(),taskId:value()}
    }else if(flag==='--live'&&!live){
      live=true
    }else throw Error(usage)
  }
  return validate({id,interrupt,candidate,sonar},interruptAfter,live)
}

function validate(options,interruptAfter,live){
  const {interrupt,candidate,sonar}=options
  if(live)options.live=true
  if((sonar&&!candidate)||(live&&(candidate||sonar))) throw Error(usage)

  if(interruptAfter){
    const stages=candidate ? ['scope','baseline','candidate'] : ['baseline','source-1','verify-1','source-2','verify-2']
    if(interrupt||!stages.includes(interruptAfter)) throw Error(usage)
    options.interruptAfter=interruptAfter
  }
  return options
}
