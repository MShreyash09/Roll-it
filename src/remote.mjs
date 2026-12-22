import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { reportFile } from './report-directory.mjs'
import { inspectControls, command } from './control-store.mjs'
import { runnerState } from './monitor-snapshot.mjs'
import { tool } from './tools.mjs'

export function privateOrigin() {
  const status = JSON.parse(execFileSync(tool('tailscale'), ['status', '--json'],
    { encoding: 'utf8', timeout: 5000, windowsHide: true }))
  const domain = status.Self?.DNSName?.replace(/\.$/, '')
  const login = status.User?.[status.Self?.UserID]?.LoginName
  if (status.BackendState !== 'Running' || !login || !domain?.endsWith('.ts.net') ||
      !status.CertDomains?.includes(domain)) throw Error('Tailscale login and HTTPS required')
  return { host: domain + ':8443', login }
}

export function activeControls(dir) {
  const report = JSON.parse(readFileSync(reportFile(dir, 'morning.json'), 'utf8'))
  let controls
  try {
    controls = inspectControls(dir)
  } catch {
    return null
  }
  if (controls.state === 'ended' && report.status !== 'running') return { ...controls, actions: [] }
  if (controls.runnerId !== report.runnerId || runnerState(dir, report, Date.now()) !== 'online')
    return null
  return controls
}

export function submit(dir, runnerId, version, action, actor) {
  const current = activeControls(dir)
  if (current?.runnerId !== runnerId || !current.actions.includes(action)) throw Error('Inactive runner')
  command(dir, runnerId, version, action, actor)
}
