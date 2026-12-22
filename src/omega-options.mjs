import {candidateBranch} from './candidate-gate.mjs'
const usage='Usage: node src/omega.mjs CAMPAIGN_ID [--controlled] [--github] [--interrupt | --interrupt-after STAGE] [--live [--quality BRANCH REVISION TASK_ID | --quality-pr PR_NUMBER FULL_HEAD_SHA] | --candidate REPO FULL_SHA FIXTURES [--sonar BRANCH TASK_ID]]'

function readCandidate(value){
  const candidate={repo:value(),revision:value(),fixtures:value()}
  if(!/^[a-f0-9]{40}$/.test(candidate.revision)) throw Error(usage)
  return candidate
}

function readQuality(value){
  const branch=value(),revision=value(),taskId=value()
  if(!/^[a-f0-9]{40}$/.test(revision)) throw Error(usage)
  if(!candidateBranch(branch)) throw Error(usage)
  return {branch,revision,taskId}
}

function readQualityPr(value){
  const pullRequest=value(),revision=value()
  if(!/^[1-9]\d*$/.test(pullRequest)||!/^[a-f0-9]{40}$/.test(revision)) throw Error(usage)
  return {pullRequest,revision}
}

export function omegaOptions(argv){
  if(!Array.isArray(argv)) throw Error(usage)
  const id=argv[0]
  if(typeof id!=='string'||!/^[a-z0-9_-]{1,48}$/.test(id)) throw Error(usage)
  const controlled = argv[1] === '--controlled'
  const index = controlled ? 2 : 1
  const github = argv[index] === '--github'
  const options = flags(id, argv.slice(index + Number(github)).reverse())
  if (github && !options.live) throw Error(usage)
  if (github) options.github = true
  if (controlled) options.controlled = true
  return options
}

function flags(id,args){
  let interrupt=false,interruptAfter,candidate,sonar,live,quality

  function value(){
    const arg=args.pop()
    if(typeof arg!=='string'||!arg.trim()||arg.startsWith('--')) throw Error(usage)
    return arg
  }
  const readers=new Map([['--quality',readQuality],['--quality-pr',readQualityPr]])
  while(args.length){
    const flag=args.pop()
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
    }else if(readers.has(flag)&&!quality){
      quality=readers.get(flag)(value)
    }else throw Error(usage)
  }
  return validate({id,interrupt,candidate,sonar},interruptAfter,live,quality)
}

function validate(options,interruptAfter,live,quality){
  if(quality&&!live) throw Error(usage)
  if(quality)options.quality=quality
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
