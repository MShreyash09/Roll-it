import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { writeMorning } from '../src/morning-store.mjs'

function render(t, report) {
  const dir = mkdtempSync(join(tmpdir(), 'roll-it-html-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeMorning(dir, report)
  return readFileSync(join(dir, 'morning.html'), 'utf8')
}

const ready = /ready for human review/i
function visibleText(html) {
  const body = html.split('<body>')[1].split('</body>')[0]
  return body.split('<').map(part => part.slice(part.indexOf('>') + 1)).join(' ').replace(/\s+/g, ' ')
}

test('morning HTML escapes evidence and excludes unprojected data even in page source', t => {
  const html = render(t, {
    mode: 'live', status: 'blocked', source: 'SECRET_SOURCE',
    jobs: [{ consumer: 'billing & <script>alert(1)</script>', output: 'SECRET_OUTPUT' }],
    checkout: {
      patched: [{ oracle: 'SECRET_ORACLE' }],
      quality: { status: 'missing', reason: 'scan <img src=x onerror=alert(2)>', messages: ['SECRET_SCAN'] },
    },
  })
  assert.match(html, /billing &amp; &lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.match(html, /scan &lt;img src=x onerror=alert\(2\)&gt;/)
  assert.doesNotMatch(html, /<script\b|<img src=x|SECRET_/i)
})

test('passing behaviour alone leaves review blocked until quality passes', t => {
  const report = {
    mode: 'live', jobs: [{ consumer: 'checkout', status: 'complete' }],
    checkout: { behaviour: 'passed', checks: 3, candidate: { revision: 'def5678', sha256: 'a'.repeat(64) } },
  }
  report.checkout.quality = { status: 'missing', reason: 'missing candidate analysis' }
  const blocked = visibleText(render(t, { ...report, status: 'blocked' }))
  assert.match(blocked, /\bpassed\b/i)
  assert.match(blocked, /\bblocked\b/i)
  assert.match(blocked, /missing candidate analysis/i)
  assert.doesNotMatch(blocked, ready)

  report.checkout.quality = { status: 'passed', analysisId: 'scan-42' }
  const passed = visibleText(render(t, { ...report, status: 'ready for human review' }))
  assert.match(passed, ready)
  assert.match(passed, /scan-42/)
})

test('offline drills and interrupted runs without evidence do not imply review readiness', t => {
  const drill = visibleText(render(t, { mode: 'offline', status: 'complete', checkout: { behaviour: 'passed' } }))
  assert.match(drill, /offline/i)
  assert.doesNotMatch(drill, ready)

  const empty = visibleText(render(t, { mode: 'live', status: 'interrupted' }))
  assert.match(empty, /interrupted/i)
  assert.doesNotMatch(empty, ready)
})
