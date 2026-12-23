import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { captureGitHub, replayBranch } from '../replay/github-branch.mjs'
import { branchCases } from './branch-cases.mjs'
import { digest } from './campaign.mjs'

export async function githubInputs(dir) {
  const path = join(dir, 'github.json')
  const saved = existsSync(path)
  const pair = saved ? JSON.parse(readFileSync(path,'utf8')) : await captureGitHub()
  const rows = branchCases(pair)
  const legacy = replayBranch(pair,'master_branch')
  if (legacy.results[0]?.status !== 'difference reproduced')
    throw Error('Missing evidence of the original branch regression')
  if (!saved) writeFileSync(path, JSON.stringify(pair), {flag:'wx',mode:0o600})
  const migrated=replayBranch(pair,'default_branch')
  if(migrated.needsReview)throw Error('Replacement field could not be verified')
  const impact=[...legacy.impact,...migrated.impact]
  return {rows, migration:{impact,
    repo:pair.before.repo, endpoint:pair.endpoint, beforeVersion:pair.before.version,
    afterVersion:pair.after.version, branch:pair.before.body.master_branch,
    sha256:digest(pair), realChecks:3, guardChecks:rows.length-3
  }}
}
