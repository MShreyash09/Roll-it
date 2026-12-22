import test from 'node:test'
import assert from 'node:assert/strict'
import { reportDirectory } from '../src/report-directory.mjs'

test('report CLI rejects paths outside the fixed campaign and recheck namespaces', () => {
  for (const value of ['..', 'C:/data', '/tmp', '.roll-it', '.roll-it/.', '.roll-it/other',
    '.roll-it/campaign-a/../b', '.roll-it/campaign-x\\..', '.roll-it/campaign-foo/morning.json',
    '.roll-it/campaign-foo\n', '.roll-it/campaign-' + 'a'.repeat(49)]) {
    assert.throws(() => reportDirectory(value), /Invalid report directory/)
  }
})
