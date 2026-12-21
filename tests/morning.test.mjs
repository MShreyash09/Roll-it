import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { writeMorning } from '../src/morning-store.mjs'

function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), 'roll-it-morning-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

const read = (dir, ext) => readFileSync(join(dir, `morning.${ext}`), 'utf8')
const digest = digit => digit.repeat(64)

test('writes a redacted live report and replaces both artifacts on resume', t => {
  const dir = workspace(t)
  const completed = ['2026-04-08T19:05:00.000Z', '2026-04-08T19:10:00.000Z', '2026-04-08T19:15:00.000Z']
  const attempts = [
    { number: 1, sha256: digest('a'), outputDigest: digest('b'), failed: ['rollback'] },
    { number: 2, sha256: digest('c'), outputDigest: digest('d'), failed: [] },
  ]
  const jobs = [['invoice', 'compatible'], ['notification', 'unaffected'], ['checkout', 'retry']].map(([consumer, decision], i) => ({
    consumer, status: 'complete', completed: completed[i], decisions: [{ name: 'adapter', decision }],
  }))
  Object.assign(jobs[2], {
    attempts, session: 'checkout-session-42', hash: `${digest('e')}`,
    output: 'PRIVATE_TOKEN_79', stages: [{ name: 'isolate', completed: completed[2], reused: false }],
  })
  const report = {
    id: 'live-42', mode: 'live', version: '1.4.0', revision: 'abc1234', status: 'blocked', publish: true,
    started: '2026-04-09T00:15:00+05:30', ended: completed[2], source: 'RAW_ADAPTER_SOURCE_79', jobs,
    checkout: { behaviour: 'isolated', baselineFailures: ['upgrade'], patched: [{ oracle: 'PRIVATE_ORACLE_79' }],
      candidate: { revision: 'def5678', sha256: digest('f') },
      quality: { status: 'missing', reason: 'missing candidate analysis', messages: ['PRIVATE_SCAN_MESSAGE_79'] } },
  }
  writeMorning(dir, report)
  const raw = read(dir, 'json'), md = read(dir, 'md'), saved = JSON.parse(raw)
  assert.equal(saved.publish, false)
  assert.equal(saved.mode, 'live')
  assert.equal(saved.status, 'blocked')
  assert.equal(saved.started, '2026-04-08T18:45:00.000Z')
  assert.equal(saved.ended, completed[2])
  assert.deepEqual(saved.jobs.map(job => [job.consumer, job.decisions]), jobs.map(job => [job.consumer, job.decisions]))
  assert.deepEqual(saved.jobs[2].attempts, attempts)
  assert.equal(saved.jobs[2].session, jobs[2].session)
  assert.equal(saved.jobs[2].hash, jobs[2].hash)
  assert.deepEqual(saved.checkout.baselineFailures, ['upgrade'])
  assert.deepEqual(saved.checkout.quality, { status: 'missing', reason: 'missing candidate analysis' })
  assert.equal(saved.checkout.checks, 1)
  for (const value of ['publish: false', '`invoice`', '`notification`', '`checkout`', 'adapter → `compatible`',
    'adapter → `unaffected`', 'adapter → `retry`', '`upgrade`', '`rollback`', '`missing`', '--quality',
    jobs[2].session, digest('e').slice(0, 12), ...attempts.map(attempt => attempt.sha256)]) assert.ok(md.includes(value), value)
  assert.match(md, /09 Apr 2026.*00:15:00 IST.*09 Apr 2026.*00:45:00 IST/)
  for (const value of ['RAW_ADAPTER_SOURCE_79', 'PRIVATE_TOKEN_79', 'PRIVATE_ORACLE_79', 'PRIVATE_SCAN_MESSAGE_79']) {
    assert.ok(!raw.includes(value), value)
    assert.ok(!md.includes(value), value)
  }

  jobs[0].reused = true
  jobs[0].stages = [{ name: 'stale-stage', reused: true }]
  jobs[2].stages[0].reused = true
  writeMorning(dir, { ...report, status: 'ready for human review', ended: '2026-04-08T20:00:00Z',
    checkout: { ...report.checkout, quality: { status: 'passed', analysisId: 'scan-42' } } })
  const resumed = JSON.parse(read(dir, 'json')), updated = read(dir, 'md')
  assert.equal(resumed.status, 'ready for human review')
  assert.equal(resumed.ended, '2026-04-08T20:00:00.000Z')
  assert.deepEqual(resumed.jobs.map(job => job.completed), completed)
  assert.equal(resumed.jobs[0].reused, true)
  assert.equal(resumed.jobs[2].stages[0].reused, true)
  assert.deepEqual(resumed.checkout.quality, { status: 'passed', analysisId: 'scan-42' })
  assert.match(updated, /`ready for human review`/)
  assert.match(updated, /\| `invoice` .*\| reused \| .*00:35:00 IST \|/)
  assert.match(updated, /\| `checkout` .*\| new \| .*00:45:00 IST \|/)
  assert.match(updated, /Reused checkout stages .*isolate/)
  assert.ok(!updated.includes('stale-stage') && !updated.includes('`blocked`'))
})

test('writes an interrupted partial report without inventing completion or checkout results', t => {
  const dir = workspace(t)
  writeMorning(dir, { mode: 'live', status: 'interrupted', jobs: [{ consumer: 'invoice', status: 'complete' }] })
  const saved = JSON.parse(read(dir, 'json')), md = read(dir, 'md')
  assert.deepEqual(saved, { mode: 'live', status: 'interrupted', publish: false,
    jobs: [{ consumer: 'invoice', status: 'complete', decisions: [], attempts: [], stages: [] }] })
  assert.match(md, /`interrupted`.*resume/i)
  assert.match(md, /\| `invoice` \| `complete` \|/)
})
