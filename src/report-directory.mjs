import { lstatSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../.roll-it', import.meta.url))
const reportPath = /^(?:\.[\\/])?\.roll-it[\\/](campaign-[a-z0-9_-]{1,48}|pr[1-9][0-9]{0,9}-recheck-[A-Za-z0-9]{6})$/

export function reportDirectory(value) {
  const match = typeof value === 'string' && reportPath.exec(value)
  if (!match) throw new Error('Invalid report directory')

  const rootStat = lstatSync(root)
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
    throw new Error('Invalid .roll-it directory')
  }

  const entry = readdirSync(root, { withFileTypes: true }).find(
    (item) => item.name === match[1] && item.isDirectory() && !item.isSymbolicLink(),
  )
  if (!entry) throw new Error('Report directory not found')

  const directory = join(root, entry.name)
  const stat = lstatSync(directory)
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    throw new Error('Invalid report directory')
  }
  return directory
}

export function reportFile(directory, name) {
  const path = join(directory, name)
  const stat = lstatSync(path)
  if (stat.isSymbolicLink() || !stat.isFile()) throw Error('Expected regular report file')
  return path
}
