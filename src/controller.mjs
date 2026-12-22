import { createControls, inspectControls, transition } from './control-store.mjs'

const sleep = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250)
export const stopped = Error('Stopped by operator')

// Separate SQLite file so the monitor can request changes during an Omega job.
// Never interrupt a worker or release an uncommitted checkout as a result.
export function controller(dir, runnerId, wait = sleep) {
  createControls(dir, runnerId)
  const move = (from, to) => transition(dir, runnerId, from, to)

  function advance(target, retryConsumed) {
    if (target === 'running') return true
    if (target === 'retryable' && retryConsumed) return false
    if (move('running', target) && target === 'finalizing') return true
  }

  function step(row, target, deadline) {
    const { state, runnerId: current, retryConsumed } = row
    if (current !== runnerId || state === 'ended') throw Error('Runner changed')
    switch (state) {
      case 'running': return advance(target, retryConsumed)
      case 'stopping': throw stopped
      case 'pausing': move(state, 'paused'); break
      case 'resuming': move(state, 'running'); break
      case 'retrying':
        if (move(state, 'running')) return true
        break
      case 'paused': wait(); break
      case 'retryable':
        if (Date.now() >= deadline && move(state, 'ended')) return false
        wait()
        break
      default: throw Error('Invalid control state')
    }
  }

  function checkpoint(target = 'running') {
    const deadline = Date.now() + 300000
    let result
    while (result === undefined) result = step(inspectControls(dir), target, deadline)
    return result
  }

  function dispatch(invoke, task, input) {
    try {
      return invoke(task, input)
    } catch (error) {
      // Never retry generation, a negative verification or malformed evidence.
      if (!['invoice', 'notification'].includes(task.consumer) ||
          error.code !== 'OMEGA_WORKER_FAILED' || !checkpoint('retryable')) throw error
      return invoke(task, input)
    }
  }

  function end() {
    const { state } = inspectControls(dir)
    move(state, 'ended')
  }
  return { checkpoint, dispatch, end }
}
