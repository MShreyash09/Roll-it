import { readFileSync } from 'node:fs'
import { reportFile } from './report-directory.mjs'

const messages = new Map([
  ['complete','Campaign complete. Open Roll it to review the report.'],
  ['ready for human review','A repair is ready for review.'],
  ['blocked','Campaign blocked. Review the evidence.'],
  ['error','A campaign needs attention.'],
  ['interrupted','Campaign interrupted. Check the last checkpoint.']
])

export async function deliver(dir, sessions, push, now = Date.now()) {
  const report = JSON.parse(readFileSync(reportFile(dir, 'morning.json'), 'utf8'))
  const message = messages.get(report.status)
  const age = now - Date.parse(report.ended)
  if (!message || !Number.isFinite(age) || age < 0 || age > 300000) return
  await push.notify(report.ended + '/' + report.status, message, sessions.list().map(row => row.id))
}

export function watchReports(dir, sessions, push) {
  let busy = false
  setInterval(() => {
    if (busy) return
    busy = true
    deliver(dir, sessions, push)
      .catch(() => console.error('No readable campaign update'))
      .finally(() => { busy = false })
  }, 10000).unref()
}
