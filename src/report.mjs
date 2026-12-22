import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { writeHTML, projectMorning } from './morning-store.mjs'

if (process.argv.length !== 3) throw Error('Usage: node src/report.mjs <campaign directory>')
const dir = resolve(process.argv[2])
const report = JSON.parse(readFileSync(join(dir, 'morning.json'), 'utf8'))
if (!report?.id || !report.status || report.publish !== false || !Array.isArray(report.jobs))
  throw Error('Expected a saved Omega morning report')
writeHTML(dir, projectMorning(report))
console.log(join(dir, 'morning.html'))
