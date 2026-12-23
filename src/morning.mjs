const ist = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: 'short', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})
const text = value => String(value ?? '').replace(/[\r\n\u2028\u2029`|<>]+/g, ' ').trim() || 'not recorded'
const code = value => `\`${text(value)}\``
const time = value => value ? `${ist.format(new Date(value))} IST` : 'not recorded'

function phases(values) {
  if (!values) return 'not recorded'
  return values.map(code).join(', ') || 'none'
}

export function nextAction(status, mode, reason = '') {
  if (status === 'error' || status === 'interrupted') return 'Inspect the run and resume unfinished work.'
  if (status === 'ready for human review') return 'Review the candidate and its evidence before approving it.'
  if (mode === 'offline' && status === 'complete') return 'Use this report as a drill only.'
  if (status === 'running') return 'Wait for the unfinished jobs or resume after a stop.'
  if (reason === 'Sonar token required on the host') return 'Set SONAR_TOKEN only on the host and repeat the same quality check.'
  if (reason === 'missing candidate analysis' && mode === 'live') return 'Scan `adapter.mjs` and resume with `--quality-pr` or `--quality`.'
  if (reason === 'missing candidate analysis') {
    const flag = mode === 'candidate' ? '--sonar' : '--quality'
    return `Scan \`adapter.mjs\` and resume with ${code(flag)}.`
  }
  if (reason === 'candidate scan unavailable') return 'Check Sonar access and the current branch or pull request analysis, then resume.'
  return 'Review the recorded outcomes before proceeding.'
}

export function migrationFields(migration) {
  return [
    ['Repository', migration.repo],
    ['API versions', [migration.beforeVersion, migration.afterVersion].map(v => v ?? 'unknown').join(' → ')],
    ['Field change', 'master_branch → default_branch'],
    ['Default branch', migration.branch],
    ['Endpoint', migration.endpoint],
    ['Checks on projections of real GitHub HTTP responses', migration.realChecks],
    ['Guard checks', migration.guardChecks],
    ['Evidence SHA-256', migration.sha256],
  ]
}

export function recoveryAction(status){
  if(status==='verified')return 'The original candidate stays blocked. The replacement passed verification and SonarQube. Review it before merging.'
  if(status==='awaiting approval')return 'Review the saved replacement and its SHA-256 before updating the same PR.'
  if(status==='awaiting scan')return 'Wait for SonarQube to check the updated PR.'
  return 'Keep the repair quarantined and inspect the recovery evidence.'
}

export function recoveryFields(recovery) {
  return [
    ['Original gate', recovery.before],
    ['Recovery gate', recovery.after],
    ['Rule', recovery.rule],
    ['Line', recovery.line],
    ['Checks', recovery.checks],
    ['SHA-256', recovery.sha256],
  ]
}

function consumers(jobs, label) {
  if (!jobs.length) return ['No consumer outcomes recorded.']
  const lines = ['| Consumer | Outcome | This run | Original completion | Evidence |',
    '| --- | --- | --- | --- | --- |']
  for (const job of jobs) {
    const decisions = job.decisions?.map(({name,decision}) => `${text(name)} → ${code(decision)}`).join(' · ')
    const hash = job.hash?.slice(0,12)
    const outcome = decisions ? `${code(job.status)} · ${decisions}` : code(job.status)
    lines.push(`| ${code(job.consumer)} | ${outcome} | ${job.reused ? 'reused' : 'new'} | ${time(job.completed)} | ${code(hash)} |`)
  }
  const stages = jobs.filter(job => !job.reused).flatMap(job => job.stages ?? []).filter(stage => stage.reused)
  if (stages.length) lines.push('', `Reused ${label} stages · ${phases(stages.map(stage => stage.name))}`)
  return lines
}

function appendQuality(lines, quality, mode) {
  if (quality) {
    const reason = quality.reason ? ` — ${text(quality.reason)}` : ''
    const analysis = quality.analysisId ? ` · Analysis ID: ${code(quality.analysisId)}` : ''
    lines.push(`- Quality: ${code(quality.status)}${reason}${analysis}`)
  } else {
    lines.push(mode === 'offline' ? '- Quality: offline drill only.' : '- Quality: not recorded.')
  }
}

function appendCheckout(lines, checkout, checkoutJob, quality, mode, label) {
  if (checkout || checkoutJob) {
    const checks = checkout?.patched?.length ?? checkout?.checks
    if (checkout?.reason && checkout.reason !== quality?.reason) lines.push(text(checkout.reason), '')
    lines.push(`- Isolation: ${code(checkout?.behaviour ?? checkoutJob?.status)} · Isolated checks: ${text(checks)}`)
    if (checkout?.baselineFailures) lines.push(`- Original failed phases (baseline): ${phases(checkout.baselineFailures)}`)
    for (const attempt of checkoutJob?.attempts ?? []) {
      lines.push(`- Attempt ${text(attempt.number)}: SHA-256 ${code(attempt.sha256)} · Failed phases on this attempt: ${phases(attempt.failed)}`)
    }
    appendQuality(lines, quality, mode)
    const candidate = checkout?.candidate
    if (candidate?.revision) lines.push(`- Candidate revision: ${code(candidate.revision)}`)
    if (candidate?.sha256) lines.push(`- Candidate SHA-256: ${code(candidate.sha256)}`)
  } else {
    lines.push(`No ${label} outcome recorded.`)
  }
}

function appendImpact(lines, report) {
  if (report.impact?.length) {
    lines.push('## Change impact', '')
    for (const edge of report.impact) lines.push('- ' + [edge.endpoint, edge.field, edge.file + ':' + edge.line, edge.status, edge.reason].map(code).join(' → '))
    lines.push('')
  }
}

export function morningMarkdown(report) {
  const { status, mode, checkout, migration, jobs = [] } = report
  const quality = checkout?.quality
  const label = migration ? 'GitHub branch' : 'checkout'
  const checkoutJob = jobs.find(job => job.consumer === (migration ? 'github-branch' : 'checkout'))
  const lines = [migration ? '# Omega morning report · GitHub branch migration' : '# Omega morning report', '',
    `**Status:** ${code(status)} · **Next:** ${report.recovery ? recoveryAction(report.recovery.status) : nextAction(status, mode, quality?.reason)}`, '',
    `Campaign ${code(report.id)} · Mode ${code(mode)} · Start: ${time(report.started)} · End: ${time(report.ended)}`,
    `Git SHA: ${code(report.revision)} · Omega version: ${code(report.version)} · Publication disabled (\`publish: false\`)`,
    '', '## Consumers', '',
  ]
  if (mode === 'impact') {
    const summary = ['# API impact analysis', '', 'Head ' + code(report.revision), '', text(report.reason), '']
    appendImpact(summary, report)
    return summary.join('\n')
  }
  lines.push(...consumers(jobs, label))
  appendImpact(lines, report)
  if (migration) {
    lines.push('', '## GitHub branch migration', '')
    for (const [name, value] of migrationFields(migration)) lines.push(`- ${name}: ${code(value)}`)
  }
  lines.push('', migration ? '## GitHub branch verification' : '## Checkout', '')
  appendCheckout(lines, checkout, checkoutJob, quality, mode, label)
  if (report.recovery) {
    lines.push('', '## Recovery', '', `- Status: ${code(report.recovery.status)}`)
    for (const [name, value] of recoveryFields(report.recovery)) lines.push(`- ${name}: ${code(value)}`)
  }
  if (jobs.length) {
    lines.push('', '## Omega sessions', '')
    for (const job of jobs) lines.push(`- ${text(job.consumer)} · ${code(job.session)}`)
  }
  lines.push('', migration ? '**Scope:** Verification covers the captured GitHub response projections and guard cases only.' : '**Uncertainty:** Synthetic fixtures do not establish production behaviour.')
  return `${lines.join('\n')}\n`
}
