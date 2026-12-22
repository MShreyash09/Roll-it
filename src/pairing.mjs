import { devices } from './devices.mjs'
import { reportDirectory } from './report-directory.mjs'

const [path, action, id] = process.argv.slice(2)
const store = devices(reportDirectory(path))
if (action === 'list') console.table(store.list())
else if (action === 'revoke' && store.list().some(row => row.id === id)) {
  store.revoke(id)
  console.log('Device revoked')
} else throw Error('Usage: node src/pairing.mjs <campaign directory> list | revoke <device-id>')
