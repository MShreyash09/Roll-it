// The coordinator blocks in synchronous Omega subprocess calls. Keep liveness
// independent of job completion, without reading the worker's inputs or results.
import { workerData } from 'node:worker_threads'
import { replace } from './morning-store.mjs'

function beat() {
  const { dir, id } = workerData
  replace(dir, 'runner.json', JSON.stringify({ id, at: Date.now() }))
}

beat()
setInterval(beat, 2000)
