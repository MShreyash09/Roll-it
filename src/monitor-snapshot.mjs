import { readFileSync } from 'node:fs'
import { reportFile } from './report-directory.mjs'
import { DatabaseSync } from 'node:sqlite'
import { projectMorning } from './morning-store.mjs'
import { renderReport } from './morning-html.mjs'
import { executionTimeline } from './monitor-timeline.mjs'

function readCheckpoints(dir) {
  let db
  try {
    db = new DatabaseSync(reportFile(dir, 'stages.sqlite'), { readOnly: true })
    return db.prepare('SELECT name, completed FROM stages ORDER BY position').all()
  } catch {
    // A worker may still be creating or locking the store. Retry on the next poll.
    return []
  } finally {
    db?.close()
  }
}

export function runnerState(dir, saved, now) {
  if (saved.status !== 'running') return 'finished'
  if (!saved.runnerId) return 'unknown'
  try {
    const pulse = JSON.parse(readFileSync(reportFile(dir, 'runner.json'), 'utf8'))
    const age = now - pulse.at
    if (pulse.id === saved.runnerId && age >= 0 && age <= 10000) return 'online'
  } catch { /* No heartbeat yet, or it could not be read. */ }
  return 'stale'
}

export function snapshot(dir, now = Date.now(), controls) {
  const saved = JSON.parse(readFileSync(reportFile(dir, 'morning.json'), 'utf8'))
  if (!saved?.id || !saved.status || saved.publish !== false || !Array.isArray(saved.jobs))
    throw Error('Expected a saved Omega report')
  const report = projectMorning(saved)
  const runner = runnerState(dir, saved, now)
  const checkpoints = report.jobs.some(job => job.consumer === (report.migration ? 'github-branch' : 'checkout')) ? [] : readCheckpoints(dir)
  if (controls && runner === 'online' && controls.runnerId === saved.runnerId &&
      !['ended', 'running'].includes(controls.state)) report.status = controls.state
  const timeline = executionTimeline(report, checkpoints, runner)
  return { observedAt: new Date(now).toISOString(), html: renderReport(report, timeline) }
}
