import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { impact } from '../src/discovery/impact.mjs'
import { reproduce } from '../src/reproduce.mjs'

const route = '/repositories/10270250'
const endpoint = 'https://api.github.com' + route

async function capture(version, accept) {
  // Separate intermediaries' cache entries, then verify GitHub actually selected the version.
  const response = await fetch(endpoint + '?demo=' + version, {
    headers: { 'User-Agent': 'Roll-it-demo', 'X-GitHub-Api-Version': version, accept },
    redirect: 'error', signal: AbortSignal.timeout(15000)
  })
  const selected = response.headers.get('x-github-api-version-selected')
  if (response.status !== 200 || selected !== version) throw Error('Unexpected GitHub response for ' + version)
  const body = await response.json()
  if (body.id !== 10270250 || body.name !== 'react') throw Error('Repository mismatch')
  return { repo: body.full_name, version, accept, date: response.headers.get('date'), id: body.id, status: response.status,
    body: { default_branch: body.default_branch, ...(Object.hasOwn(body,'master_branch') ? {master_branch:body.master_branch} : {}) } }
}

export async function captureGitHub() {
const before = await capture('2022-11-28','application/vnd.github.beta+json')
const after = await capture('2026-03-10','application/vnd.github+json')
if (before.id !== after.id || !before.body.master_branch) throw Error('Missing paired baseline')
return {endpoint,before,after,capturedAt:new Date().toISOString()}
}

export function replayBranch({before,after},field) {
const hash = x => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const base = hash(before), head = hash(after)

  // Only the wrappers are local. The projected field values come from GitHub.
  const source = body => ({
    'provider.js': "import express from 'express';const app=express();app.get('"+route+"',show);function show(req,res){res.json("+JSON.stringify(body)+")}",
    'consumer.js': "async function load(){const r=await fetch('"+route+"');const x=await r.json();return x."+field+"}"
  })
  const report = impact(source(before.body), source(after.body))
  const sample = { file:'consumer.js', line:1, transaction:before.id, request:{method:'GET',path:route},
    expected:{[field]:before.body.master_branch}, before, after }
  return reproduce(report,{base,head,samples:[sample]},base,head)
}

if(process.argv[1]===import.meta.filename){
const capture = await captureGitHub()
const {before,after} = capture
const legacy = replayBranch(capture,'master_branch'), migrated = replayBranch(capture,'default_branch')
const evidence = {...capture,legacy,migrated}
mkdirSync('.roll-it',{recursive:true})
writeFileSync('.roll-it/github-migration.json',JSON.stringify(evidence,null,2))
for (const row of [before,after]) console.log(row.version,row.status,row.body)
console.log('Legacy read:',legacy.results[0]?.status)
console.log('Migrated read:',migrated.results[0]?.status)
if (legacy.results[0]?.status !== 'difference reproduced' || migrated.needsReview) process.exitCode = 1

}
