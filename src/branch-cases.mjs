export function branchCases(capture) {
  const {before, after} = capture ?? {}
  if (before?.version !== '2022-11-28' || after?.version !== '2026-03-10' ||
      before.status !== 200 || after.status !== 200 ||
      before.id !== 10270250 || after.id !== before.id ||
      typeof before.repo !== 'string' || !before.repo.trim() || after.repo !== before.repo)
    throw Error('Expected paired GitHub repository responses')

  const branch = before.body?.master_branch
  if (typeof branch !== 'string' || !branch.trim() ||
      before.body.default_branch !== branch || after.body?.default_branch !== branch ||
      Object.hasOwn(after.body, 'master_branch'))
    throw Error('Expected the same branch with master_branch removed on upgrade')

  const rows = []
  function sequence(value, legacy, current) {
    const expected = {decision:'accept', value}
    rows.push(
      {phase:'baseline', input:{v:1, body:legacy}, expected},
      {phase:'upgrade', input:{v:2, body:current}, expected},
      {phase:'rollback', input:{v:1, body:legacy}, expected}
    )
  }
  sequence(branch, before.body, after.body)
  sequence('trunk', {master_branch:'trunk'}, {default_branch:'trunk'})
  // Identical payloads must yield different answers under the two versions.
  const conflict = {master_branch:'release/v1.2', default_branch:'next'}
  const reversed = {master_branch:conflict.default_branch, default_branch:conflict.master_branch}
  sequence(conflict.master_branch, conflict, reversed)
  sequence(conflict.default_branch, reversed, conflict)

  function review(v, body) {
    rows.push({phase:'review', input:{v, body}, expected:{decision:'review'}})
  }
  for (const [v, field, other] of [[1,'master_branch','default_branch'], [2,'default_branch','master_branch']]) {
    for (const body of [null, {}, {[other]:branch}]) review(v, body)
    for (const value of [null, '', '  ', 42, true, {}, [branch]])
      review(v, {[field]:value, [other]:branch})
  }
  for (const v of [null, 0, 3, '1', '2']) review(v, conflict)
  return rows
}
