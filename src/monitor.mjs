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
const operator = flags.includes('--control') ? key() : undefined
const tailnet = flags.includes('--tailnet') ? privateOrigin() : undefined
const server = createMonitor({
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
