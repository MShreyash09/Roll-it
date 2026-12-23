import { randomUUID } from 'node:crypto'
import { readFileSync, closeSync, mkdirSync, openSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { morningHTML } from './morning-html.mjs'
import { morningMarkdown } from './morning.mjs'

function pick(source, fields) {
  const result = {}
  for (const key of fields.split(' ')) {
    const value = source?.[key]
    if ((key === 'failed' || key === 'baselineFailures') && Array.isArray(value))
      result[key] = value.filter(phase => typeof phase === 'string')
    if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) result[key] = value
  }
  return result
}

function utc(record, source, ...keys) {
  for (const key of keys) {
    const value = source?.[key]
    if (!(value instanceof Date) && typeof value !== 'string') continue
    const time = new Date(value)
    if (Number.isFinite(time.getTime())) record[key] = time.toISOString()
  }
  return record
}

const rows = (value, project) => Array.isArray(value) ? value.filter(row => row && typeof row === 'object').map(row => project(row)) : []

export function replace(dir, name, text) {
  const temp = join(dir, `.${name}.${randomUUID()}.tmp`)
  const fd = openSync(temp, 'wx', 0o600)
  try {
    try { writeFileSync(fd, text, 'utf8'); } finally { closeSync(fd); }
    renameSync(temp, join(dir, name))
  } catch (error) {
    try { unlinkSync(temp); } catch { /* Preserve the original error. */ }
    throw error
  }
}

function projectRecovery(morning,report){
  const recovery=report?.recovery
  if(!['awaiting approval','awaiting scan','verified','quarantined'].includes(recovery?.status))return
  const card=morning.recovery={status:recovery.status}
  if(recovery.before==='ERROR')card.before='ERROR'
  if(['OK','ERROR'].includes(recovery.after))card.after=recovery.after
  if(typeof recovery.rule==='string'&&/^javascript:S\d{1,8}$/.test(recovery.rule))card.rule=recovery.rule
  if(typeof recovery.sha256==='string'&&/^[a-f0-9]{64}$/.test(recovery.sha256))card.sha256=recovery.sha256
  for(const key of ['line','checks'])if(Number.isSafeInteger(recovery[key])&&recovery[key]>0)card[key]=recovery[key]
}

export function projectMorning(report) {
  const morning = utc(pick(report, 'id mode version revision status started ended reason'), report, 'started', 'ended')
  if (report?.status === 'running' && typeof report.runnerId === 'string') morning.runnerId = report.runnerId
  if (Array.isArray(report?.resumes)) {
    morning.resumes = rows(report.resumes.slice(-32), row =>
      utc(pick(row, 'status'), row, 'ended', 'resumed'))
  }
  if (report?.migration) morning.migration = pick(report.migration,
    'repo beforeVersion afterVersion branch endpoint sha256 realChecks guardChecks')
  const impact = report?.impact ?? report?.migration?.impact ?? report?.checkout?.impact
  if (Array.isArray(impact)) morning.impact = rows(impact, edge =>
    pick(edge, 'endpoint provider providerLine file fetchLine line field status reason'))
  projectRecovery(morning,report)
  morning.publish = false
  morning.jobs = rows(report?.jobs, job => ({
    ...utc(pick(job, 'consumer input hash completed session reused status'), job, 'completed'),
    decisions: rows(job.decisions, row => pick(row, 'name decision')),
    attempts: rows(job.attempts, row => pick(row, 'number sha256 outputDigest failed')),
    stages: rows(job.stages, row => utc(pick(row, 'name completed hash reused'), row, 'completed')),
  }))
  const checkout = report?.checkout
  if (checkout) {
    const summary = pick(checkout, 'status behaviour reason baselineFailures generator')
    morning.checkout = summary
    if (Number.isInteger(checkout.checks)) summary.checks = checkout.checks
    else if (Array.isArray(checkout.patched)) summary.checks = checkout.patched.length
    if (checkout.candidate) summary.candidate = pick(checkout.candidate, 'revision sha256')
    if (checkout.quality) summary.quality = utc(pick(checkout.quality, 'status reason analysisId analyzedAt'), checkout.quality, 'analyzedAt')
  }
  return morning
}

export function writeMorning(dir, report) {
  const morning = projectMorning(report)
  const json = `${JSON.stringify(morning, null, 2)}\n`
  const markdown = morningMarkdown(morning)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  replace(dir, 'morning.json', json)
  replace(dir, 'morning.md', markdown)
  writeHTML(dir, morning)
}

export function writeHTML(dir, morning) {
  replace(dir, 'morning.html', morningHTML(morning))
}

// Diagnostic history only. Omega's checkpoint stores remain authoritative.
export function resumeHistory(dir, id, started) {
  try {
    const previous = JSON.parse(readFileSync(join(dir, 'morning.json'), 'utf8'))
    if (previous.id !== id || previous.started !== started) return []
    const { status, ended, resumes = [] } = projectMorning(previous)
    return [...resumes, { status, ended, resumed: new Date().toISOString() }].slice(-32)
  } catch {
    return []
  }
}
