export function recover({ verification, gate, findings, attempted } = {}) {
  const quarantine = { action: 'quarantine', feedback: [] };
  if (attempted === true || !verification ||
      typeof verification !== 'object' || Array.isArray(verification)) {
    return quarantine;
  }

  if (verification.status === 'failed') {
    const { failedPhases } = verification;
    const allowed = new Set(['baseline', 'upgrade', 'rollback', 'review']);
    if (!Array.isArray(failedPhases) || !failedPhases.length) return quarantine;
    const feedback = new Set();
    for (const phase of failedPhases) {
      if (!allowed.has(phase)) return quarantine;
      feedback.add(phase);
    }
    return { action: 'repair', feedback: [...feedback] };
  }

  if (verification.status !== 'passed') return quarantine;
  if (gate == null) return { action: 'await-scan', feedback: [] };
  if (gate !== 'ERROR' || !Array.isArray(findings) || !findings.length) {
    return quarantine;
  }

  return findingFeedback(findings, quarantine);
}

function findingFeedback(findings, quarantine) {
  const feedback = [];
  for (const finding of findings) {
    if (!finding || typeof finding !== 'object' || Array.isArray(finding)) {
      return quarantine;
    }
    const { rule, line } = finding;
    if (typeof rule !== 'string' || !/^javascript:S\d+(?![\s\S])/.test(rule) ||
        !Number.isSafeInteger(line) || line <= 0) return quarantine;
    if (feedback.length < 8) feedback.push(`${rule}:${line}`);
  }
  return { action: 'repair', feedback };
}