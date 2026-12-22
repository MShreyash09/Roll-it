import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { reportDirectory, reportFile } from './report-directory.mjs'
import { writeHTML, projectMorning } from './morning-store.mjs'

if (process.argv.length !== 3) throw Error('Usage: node src/report.mjs <campaign directory>')
const dir = reportDirectory(process.argv[2])
const report = JSON.parse(readFileSync(reportFile(dir, 'morning.json'), 'utf8'))
if (!report?.id || !report.status || report.publish !== false || !Array.isArray(report.jobs))
  throw Error('Expected a saved Omega morning report')
writeHTML(dir, projectMorning(report))
console.log(join(dir, 'morning.html'))
