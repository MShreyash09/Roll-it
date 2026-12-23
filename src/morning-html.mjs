import { readFileSync } from 'node:fs'
import { migrationFields, nextAction, recoveryAction, recoveryFields } from './morning.mjs'
import { landscape, icon } from './morning-art.mjs'

const missing = 'Not recorded'
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => entities[char])
export const text = value => escape(value == null || value === '' ? missing : value)
const capitalize = value => typeof value === 'string' && value
  ? value[0].toUpperCase() + value.slice(1)
  : value

const ist = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

export function time(value) {
  if (value == null || value === '') return missing
  if (typeof value !== 'string' && typeof value !== 'number') return 'Invalid timestamp'
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Invalid timestamp'
  return `<time datetime="${escape(date.toISOString())}">${escape(ist.format(date))} IST</time>`
}

const row = (label, html) => `<div class="row"><dt>${label}</dt><dd>${html}</dd></div>`
const field = (label, value) => row(label, text(value))
const count = values => Array.isArray(values) ? values.length : missing

function list(values, renderItem, empty) {
  if (!Array.isArray(values)) return `<p>${missing}</p>`
  return values.length ? values.map(item => renderItem(item)).join('') : `<p>${empty}</p>`
}

function failures(values) {
  if (!Array.isArray(values)) return missing
  if (!values.length) return 'None recorded'
  const items = values.map(value => `<li>${text(value)}</li>`).join('')
  return `<ul>${items}</ul>`
}

function badge(status) {
  const kind = ['verified', 'passed'].includes(status) ? 'good' : ''
  const alert = ['failed', 'blocked', 'error', 'rejected', 'quarantined'].includes(status) ? 'warn' : ''
  return `<span class="badge ${kind || alert}">${text(status)}</span>`
}

function reuse(value) {
  if (value === true) return 'Reused'
  return value === false ? 'New' : 'Reuse not recorded'
}

function jobCaption(job) {
  const decisions = [...new Set((job.decisions ?? []).map(item => item.decision).filter(Boolean))]
  return [reuse(job.reused), ...decisions].map(value => text(value)).join(' · ')
}

function consumer(job) {
  return `<details class="job" data-key="consumer-${text(job.consumer)}">
    <summary>${icon('box')}<span>${text(job.consumer)}
      <small>${jobCaption(job)}</small></span>${badge(job.status)}${icon('chevron')}</summary>
    <dl>
      ${row('Original completion', time(job.completed))}
      ${field('Hash', job.hash)}
      ${field('Session', job.session)}
    </dl>
    ${job.decisions?.length ? `<h3>Decisions</h3><dl>
      ${job.decisions.map(decision => row(text(decision.name), text(decision.decision))).join('')}
    </dl>` : ''}
    ${job.stages?.length ? '<h3>Stage timeline</h3>' : ''}
    ${Array.isArray(job.stages) && job.stages.length ? `<ol class="timeline">
      ${job.stages.map(stage => `<li>
        <strong>${text(capitalize(stage?.name))}</strong>
        <dl>
          ${row('Completed', time(stage?.completed))}
          ${row('Reuse', reuse(stage?.reused))}
          ${job.reused === true ? row('Context', 'Historical stage from a reused job') : ''}
          ${field('Hash', stage?.hash)}
        </dl>
      </li>`).join('')}
    </ol>` : ''}
  </details>`
}

function checkoutPanel(checkout, job, label) {
  if (!checkout && !job) return `<section class="panel">
    <h2>${icon('shield')}${label} verification</h2>
    <p>No ${label === 'Checkout' ? 'checkout' : label} outcome recorded yet.</p>
  </section>`
  const heading = label === 'Checkout' ? 'checkout-heading' : 'github-heading'
  const { quality, candidate } = checkout ?? {}
  return `<section class="panel" aria-labelledby="${heading}">
    <h2 id="${heading}">${icon('shield')}${label} verification</h2>
    <dl>
      ${row(label + ' status', badge(checkout?.status))}
      ${field('Generator', capitalize(checkout?.generator))}
      ${row('Behaviour', badge(checkout?.behaviour))}
      ${field('Checks', checkout?.checks)}
      ${row('SonarQube quality', badge(quality?.status))}
      ${row('Attempts', count(job?.attempts))}
    </dl>
    <details class="evidence" data-key="evidence">
      <summary><strong>Review evidence</strong>${icon('arrow')}</summary>
      <dl>
        ${row('Baseline failures', failures(checkout?.baselineFailures))}
        ${field(label + ' reason', checkout?.reason)}
        ${field('Candidate revision', candidate?.revision)}
        ${field('Candidate SHA-256', candidate?.sha256)}
        ${field('Quality reason', quality?.reason)}
        ${field('Analysis ID', quality?.analysisId)}
        ${row('Analyzed at', time(quality?.analyzedAt))}
      </dl>
      <h3>Attempt evidence</h3>
      ${list(job?.attempts, attempt => `<dl>
        ${field('Attempt number', attempt?.number)}
        ${row('Failed phases', failures(attempt?.failed))}
        ${field('SHA-256', attempt?.sha256)}
        ${field('Output digest', attempt?.outputDigest)}
      </dl>`, 'No attempts recorded')}
    </details>
  </section>`
}

const controlGuidance = new Map([
  ['paused', 'Work is paused at a checkpoint. An operator can resume or stop the run.'],
  ['pausing', 'Omega will pause at the next job boundary.'],
  ['resuming', 'Waiting for Omega to resume.'],
  ['stopping', 'Omega will stop at the next job boundary.'],
  ['retryable', 'A worker failed. An operator can retry once within five minutes.'],
  ['retrying', 'Omega is preparing the requested retry.'],
  ['finalizing', 'All jobs are recorded. Waiting for the final decision.']
])

function briefing(report) {
  if (controlGuidance.has(report.status)) return controlGuidance.get(report.status)
  if(report.recovery)return recoveryAction(report.recovery.status)
  const { status, mode, checkout, reason } = report
  const quality = checkout?.quality
  if (status === 'ready for human review' && checkout?.behaviour === 'passed' &&
      quality?.status === 'passed' && checkout.checks > 0) {
    return `${report.migration ? 'GitHub branch verification' : 'Checkout'} passed ${checkout.checks} isolated checks and the SonarQube gate. Review the repair before approval.`
  }
  const action = nextAction(status, mode, quality?.reason).replaceAll('`', '')
  const issue = quality?.reason || reason
  if (status === 'blocked' && issue) return `${capitalize(issue)}. ${action}`
  return action
}

function modeLabel(mode) {
  if (mode === 'offline' || mode === 'offline-drill') return 'Offline drill'
  if (mode === 'live' || mode === 'live-run') return 'Live run snapshot'
  return capitalize(mode)
}

export function renderReport(report, timeline = '') {
  const { id, mode, version, revision, status, reason, started, ended, publish, jobs, checkout, migration } = report ?? {}
  const target = migration ? 'github-branch' : 'checkout'
  const checkoutJob = jobs?.find(job => job?.consumer === target)
  const title = timeline ? 'Campaign monitor' : 'Morning report'


  return `<header class="brand">
    <span>${icon('logo')} Roll it</span>
    <div>${icon('clock')}<small>${ended ? time(ended) : 'Started ' + time(started)}</small></div>
  </header>
  <main>
    <section class="hero" aria-labelledby="report-heading">
      <div aria-hidden="true">${landscape}</div>
      <div class="hero-copy">
        <small class="eyebrow">Omega &nbsp; / &nbsp; ${text(modeLabel(mode))}</small>
        <h1 id="report-heading">${migration ? 'GitHub branch migration' : title}</h1>
        <div class="status"><span class="dot" aria-hidden="true"></span>${text(timeline && status === 'running' ? 'Last recorded · Running' : capitalize(status))}</div>
        <p>${text(briefing(report))}</p>
      </div>
    </section>
    ${timeline}
    <div class="grid">
      <section class="panel" aria-labelledby="consumers-heading">
        ${migration ? `<h2>${icon('box')}GitHub API</h2>
          <dl>${migrationFields(migration).map(([name, value]) => field(name, value)).join('')}</dl>` : ''}
        <h2 id="consumers-heading">${icon('box')}Consumers <small>${count(jobs)}${jobs.length === 1 ? ' job' : ' jobs'}</small></h2>
        ${list(jobs, job => consumer(job ?? {}), 'No consumer jobs recorded')}
      </section>
      ${checkoutPanel(checkout, checkoutJob, migration ? 'GitHub branch' : 'Checkout')}
    </div>
    ${report.recovery ? `<section class="panel recovery" aria-labelledby="recovery-heading">
      <h2 id="recovery-heading">${icon('shield')}Recovery ${badge(report.recovery.status)}</h2>
      <dl>${recoveryFields(report.recovery).map(([name, value]) => field(name, value)).join('')}</dl>
    </section>` : ''}
    <details class="run" data-key="run">
      <summary>${icon('activity')}Run details${icon('chevron')}</summary>
      <dl>
        ${field('Campaign ID', id)}
        ${field('Version', version)}
        ${field('Revision', revision)}
        ${row('Started', time(started))}
        ${row('Ended', time(ended))}
        ${field('Reason', reason)}
        ${field('Publication', publish === false ? 'Disabled' : missing)}
      </dl>
    </details>
  </main>
  <footer><small>Publication disabled · ${migration ? 'Verification covers the captured GitHub response projections and guard cases only.' : 'Synthetic fixtures do not establish production behaviour.'}</small></footer>`
}

export const styles = readFileSync(new URL('./morning.css', import.meta.url), 'utf8')

export function morningHTML(report) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Roll it · ${report.migration ? 'GitHub branch migration' : 'Morning report'} · ${text(report.id)}</title>
<style>${styles}</style>
</head>
<body>${renderReport(report)}</body>
</html>\n`
}
