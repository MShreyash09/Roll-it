export function session(req, sessions) {
  if (!sessions || req.headers.authorization) return undefined
  return sessions.lookup(req.headers.cookie)
}

async function subscription(req) {
  if (req.headers['content-type'] !== 'application/json') throw Error('Expected JSON')
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 4096) throw Error('Request too large')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString())
}

export async function deviceRequest(req, res, send, auth, sessions, push) {
  if (!sessions || req.headers['x-roll'] !== '1') return send(403)
  try {
    const device = sessions.lookup(req.headers.cookie)
    if (req.url === '/pair' && auth) {
      const pair = sessions.pair(auth)
      if (device) {
        sessions.revoke(device.id)
        push?.unsubscribe(device.id)
      }
      res.setHeader('Set-Cookie', pair.cookie)
      return send(204)
    }
    if (!device || device.id !== req.headers['x-device']) return send(403)
    if (req.url === '/forget') {
      sessions.revoke(device.id)
      push?.unsubscribe(device.id)
      res.setHeader('Set-Cookie', sessions.clearCookie)
    } else if (req.url === '/subscribe' && push) {
      const data = await subscription(req)
      if (sessions.lookup(req.headers.cookie)?.id !== device.id) return send(403)
      push.subscribe(device.id, data)
    } else if (req.url === '/unsubscribe' && push) {
      push.unsubscribe(device.id)
    } else return send(404)
    return send(204)
  } catch {
    return send(400)
  }
}

export function snapshotBody(read, canWrite, device, pairable, push) {
  const data = read(canWrite)
  if (device) return JSON.stringify({ ...data, device: {
    ...device, publicKey: push?.publicKey, subscribed: push?.subscribed(device.id) ?? false
  } })
  if (pairable) return JSON.stringify({ ...data, pairable: true })
  return JSON.stringify(data)
}
