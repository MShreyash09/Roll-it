import { devices } from './devices.mjs'
import { createPush } from './monitor-push.mjs'
import { watchReports } from './notify.mjs'
import { randomBytes } from 'node:crypto'
import { reportDirectory } from './report-directory.mjs'
import { createMonitor } from './monitor-http.mjs'
import { snapshot } from './monitor-snapshot.mjs'
import { activeControls, privateOrigin, submit } from './remote.mjs'

const [path, ...flags] = process.argv.slice(2)
if (!path || flags.some(flag => !['--control', '--tailnet'].includes(flag)))
  throw Error('Usage: node src/monitor.mjs <campaign directory> [--control] [--tailnet]')
const directory = () => reportDirectory(path)
directory()
const key = () => randomBytes(32).toString('base64url')
const token = key()
const demo = process.env.ROLL_IT_PHONE_DEMO_TOKEN
delete process.env.ROLL_IT_PHONE_DEMO_TOKEN
if (demo && (!flags.includes('--tailnet') || !/^\.roll-it\/campaign-phone-\d{13}$/.test(path) ||
    !/^[A-Za-z0-9_-]{24}$/.test(demo))) throw Error('Invalid private phone demo configuration')
const operator = flags.includes('--control') ? (demo || key()) : undefined
const tailnet = flags.includes('--tailnet') ? privateOrigin() : undefined
const sessions = tailnet && devices(directory())
const contact = process.env.ROLL_IT_PUSH_CONTACT
if (contact && !contact.startsWith('mailto:')) throw Error('Use a mailto: contact for Web Push')
const push = sessions && contact ? createPush(directory(), contact) : undefined
if (push) watchReports(directory(), sessions, push)
const server = createMonitor({
  sessions, push,
  token, operator, tailnet,
  read(canWrite) {
    const dir = directory()
    const controls = activeControls(dir)
    const data = snapshot(dir, Date.now(), controls)
    if (canWrite) data.controls = controls
    return data
  },
  write: (...args) => submit(directory(), ...args)
})
server.listen(0, '127.0.0.1', () => {
  const port = server.address().port
  const origin = tailnet ? 'https://' + tailnet.host : 'http://127.0.0.1:' + port
  if (tailnet) console.log('Run in a second terminal: tailscale serve --https=8443 ' + port)
  console.log('Private read-only monitor. Keep links secret. Press Ctrl+C to stop.')
  console.log(origin + '/#' + token)
  if (operator) console.log('Operator link (privileged)\n' + origin + '/#' + operator)
})
