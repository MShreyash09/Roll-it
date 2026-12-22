import { randomBytes } from 'node:crypto'
import { reportDirectory } from './report-directory.mjs'
import { createMonitor } from './monitor-http.mjs'
import { snapshot } from './monitor-snapshot.mjs'

if (process.argv.length !== 3) throw Error('Usage: node src/monitor.mjs <campaign directory>')
const path = process.argv[2]
reportDirectory(path)
const token = randomBytes(32).toString('base64url')
const server = createMonitor({ token, read: () => snapshot(reportDirectory(path)) })
server.listen(0, '127.0.0.1', () => {
  console.log('Private read-only monitor. Keep this link secret. Press Ctrl+C to stop.')
  console.log(`http://127.0.0.1:${server.address().port}/#${token}`)
})
