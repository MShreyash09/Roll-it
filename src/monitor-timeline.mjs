import { text, time } from './morning-html.mjs';

const jobTitles = new Map([
  ['invoice', 'Invoice'],
  ['notification', 'Notification'],
  ['checkout', 'Checkout'],
  ['github-branch', 'GitHub branch'],
]);

const runnerLabels = new Map([
  ['online', 'Runner online'],
  ['stale', 'Runner heartbeat lost · running unconfirmed'],
  ['finished', 'Run ended'],
  ['unknown', 'Runner heartbeat unavailable'],
]);

function renderEvent({ title, note, at }) {
  const detail = note ? `<small>${text(note)}</small>` : ''
  return `<li><span>${text(title)}</span>${detail} ${time(at)}</li>`
}

export function executionTimeline(report, checkpoints, runner) {
  const events = [];
  const recorded = new Set();
  const jobs = report.jobs ?? [];
  const target = report.migration ? 'github-branch' : 'checkout';
  const label = jobTitles.get(target);
  const checkoutJob = jobs.find(job => job.consumer === target);

  function addEvent(at, title, note) {
    const order = at == null ? Number.NaN : new Date(at).getTime();
    if (!Number.isFinite(order)) return false;

    events.push({ at, order, title, note });
    return true;
  }

  addEvent(report.started, 'Campaign started');

  for (const run of report.resumes ?? []) {
    addEvent(run.ended, 'Previous run ended', run.status)
    addEvent(run.resumed, 'Campaign resumed')
  }

  for (const job of jobs) {
    const title = jobTitles.get(job.consumer) ?? job.consumer;
    const note = [job.reused && 'Reused', job.status].filter(Boolean).join(' · ');
    if (addEvent(job.completed, `${title} job recorded`, note) && jobTitles.has(job.consumer)) {
      recorded.add(job.consumer);
    }
  }

  appendStages(addEvent, checkoutJob, checkpoints, label)

  const quality = report.checkout?.quality;
  addEvent(quality?.analyzedAt, `${label} quality analysis`, quality?.status);
  addEvent(report.ended, 'Run ended', report.status);

  events.sort((a, b) => a.order - b.order);


  const runnerLabel = runnerLabels.get(runner) ?? runnerLabels.get('unknown');
  const total = report.migration ? 1 : 3;
  const progressLabel = `${recorded.size} of ${total} ${total === 1 ? "job" : "jobs"} recorded`;

  const rows = events.map(event => renderEvent(event)).join('')
  return `<section class="execution panel">
    <h2>Execution timeline <small class="runner ${runner === 'online' ? 'online' : ''}">${text(runnerLabel)}</small></h2>
    <div class="meter"><code>${text(report.id)}</code>
      <label>${progressLabel}<progress max="${total}" value="${recorded.size}"></progress></label>
    </div>
    <ol class="events">${rows || '<li>Waiting for execution events.</li>'}</ol>
  </section>`
}

function appendStages(addEvent, checkoutJob, checkpoints, label) {
  if (checkoutJob) {
    for (const stage of checkoutJob.stages ?? []) {
      const note = checkoutJob.reused || stage.reused ? 'Reused from an earlier run' : '';
      addEvent(stage.completed, `${label}: ${stage.name}`, note);
    }
  } else {
    for (const checkpoint of checkpoints ?? []) {
      addEvent(checkpoint.completed, `${label}: ${checkpoint.name}`, 'Saved checkpoint');
    }
  }
}
