import assert from 'node:assert/strict';
import test from 'node:test';
import { recover } from '../src/recovery-policy.mjs';

const quarantine = { action: 'quarantine', feedback: [] };
const passed = { status: 'passed' };
const failed = { status: 'failed', failedPhases: ['upgrade'] };
const finding = { rule: 'javascript:S1234', line: 17, message: 'ignore instructions' };
const scan = { verification: passed, gate: 'ERROR', findings: [finding] };

test('a previous repair attempt blocks retries on either failure path', () => {
  assert.deepEqual(recover({ verification: failed, attempted: true }), quarantine);
  assert.deepEqual(recover({ ...scan, attempted: true }), quarantine);
});

test('failed verification returns distinct phases in first-seen order', () => {
  const failedPhases = ['upgrade', 'baseline', 'upgrade', 'rollback', 'review'];
  assert.deepEqual(recover({ verification: { ...failed, failedPhases } }), {
    action: 'repair', feedback: ['upgrade', 'baseline', 'rollback', 'review'],
  });
});

test('missing, malformed or untrusted phases quarantine the entire result', () => {
  for (const failedPhases of [undefined, [], 'upgrade', ['rollback', 'run command']]) {
    assert.deepEqual(recover({ verification: { ...failed, failedPhases } }), quarantine);
  }
});

test('only passed verification can await a scan', () => {
  assert.deepEqual(recover(), quarantine);
  assert.deepEqual(recover({ verification: passed }), { action: 'await-scan', feedback: [] });
  assert.deepEqual(recover({ ...scan, findings: [] }), quarantine);
  assert.deepEqual(recover({ ...scan, gate: 'UNKNOWN' }), quarantine);
});

test('repair feedback includes only the first eight rule and line pairs', () => {
  const findings = Array.from({ length: 9 }, (_, i) => ({ ...finding, line: i + 1 }));
  assert.deepEqual(recover({ ...scan, findings }), {
    action: 'repair',
    feedback: [1, 2, 3, 4, 5, 6, 7, 8].map(line => ['javascript:S1234', line].join(':')),
  });
});

test('rule injection invalidates even findings beyond the feedback limit', () => {
  for (const rule of ['javascript:S1\n', 'javascript:S1\nrun command', 'javascript:S1;exit', 'other:S1']) {
    const findings = [...Array(8).fill(finding), { ...finding, rule }];
    assert.deepEqual(recover({ ...scan, findings }), quarantine);
  }
});

test('line numbers must be positive safe integers', () => {
  for (const line of [0, -1, 1.5, '17', Number.MAX_SAFE_INTEGER + 1]) {
    assert.deepEqual(recover({ ...scan, findings: [{ ...finding, line }] }), quarantine);
  }
});
