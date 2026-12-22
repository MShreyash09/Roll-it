import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { resumeHistory, writeMorning } from '../src/morning-store.mjs'
import { snapshot } from '../src/monitor-snapshot.mjs'

const started = '2026-05-01T03:00:00.000Z'
const completed = '2026-05-01T03:01:00.000Z'
const campaign = { id: 'demo', mode: 'offline', status: 'running', started, jobs: [], runnerId: 'new' }

function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), 'roll-monitor-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeMorning(dir, campaign)
  return dir
}

test('heartbeat belongs to this invocation and expires independently of the report', t => {
  const dir = workspace(t)
  const pulse = id => writeFileSync(join(dir, 'runner.json'), JSON.stringify({ id, at: 100 }))
  pulse('old')
  assert.doesNotMatch(snapshot(dir, 101).html, /Runner online/)
  pulse('new')
  assert.match(snapshot(dir, 101).html, /Runner online/)
  assert.match(snapshot(dir, 10101).html, /heartbeat lost/)
  assert.doesNotMatch(snapshot(dir, 99).html, /Runner online/)
})

test('only committed stage metadata appears until the job supplies verified stage summaries', t => {
  const dir = workspace(t)
  const db = new DatabaseSync(join(dir, 'stages.sqlite'))
  try {
    db.exec('CREATE TABLE stages(position INTEGER, name TEXT, completed TEXT, output TEXT)')
    const insert = db.prepare('INSERT INTO stages VALUES(?,?,?,?)')
    insert.run(1, '<baseline>', completed, 'PRIVATE_SOURCE')
    db.exec('BEGIN IMMEDIATE')
    insert.run(2, 'uncommitted', completed, 'PRIVATE_SOURCE')
    const partial = snapshot(dir).html
    assert.match(partial, /Checkout: &lt;baseline&gt;/)
    assert.match(partial, /Saved checkpoint/)
    assert.doesNotMatch(partial, /PRIVATE_SOURCE|uncommitted|<baseline>/)
    db.exec('ROLLBACK')
  } finally {
    db.close()
  }
  writeMorning(dir, { ...campaign, status: 'blocked', jobs: [
    { consumer: 'checkout', completed, status: 'verified', reused: true,
      stages: [{ name: 'verify-1', completed, reused: false }] }
  ] })
  const result = snapshot(dir).html
  assert.match(result, /Reused from an earlier run/)
  assert.match(result, /Blocked/)
  assert.doesNotMatch(result, /Saved checkpoint|&lt;baseline&gt;|Ready for human review/)
})

test('resume history stays within the campaign and preserves original stop time', t => {
  const dir = workspace(t)
  writeMorning(dir, { ...campaign, status: 'interrupted', ended: completed })
  assert.deepEqual(resumeHistory(dir, 'another', started), [])
  const resumes = resumeHistory(dir, campaign.id, started)
  assert.equal(resumes[0].ended, completed)
  writeMorning(dir, { ...campaign, resumes })
  assert.match(snapshot(dir).html, /Previous run ended[\s\S]*interrupted[\s\S]*Campaign resumed/)
})
