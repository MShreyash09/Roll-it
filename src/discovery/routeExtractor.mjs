const methods = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options'])

// The caller supplies known Express bindings. A method name alone could also
// belong to a Map, an HTTP client, or another unrelated object.
export function extractRoute(node, routers = new Set(['router'])) {
  if (node?.type !== 'CallExpression') return null

  const { callee, arguments: args } = node
  if (callee?.type !== 'MemberExpression' || callee.computed) return null
  if (callee.object?.type !== 'Identifier' || !routers.has(callee.object.name)) return null
  if (callee.property?.type !== 'Identifier' || !methods.has(callee.property.name)) return null

  // A single argument can be a settings lookup, e.g. app.get('env').
  if (!Array.isArray(args) || args.length < 2) return null
  const method = callee.property.name.toUpperCase()
  const [path, ...callbacks] = args
  if (path?.type !== 'StringLiteral' || typeof path.value !== 'string') {
    return { method, unresolved: 'path' }
  }
  if (callbacks.some(fn => fn?.type !== 'Identifier' || !fn.name)) {
    return { method, path: path.value, unresolved: 'callbacks' }
  }

  // Nightwatch convention: the last named callback is the controller.
  return {
    method,
    path: path.value,
    middleware: callbacks.slice(0, -1).map(fn => fn.name),
    handler: callbacks.at(-1).name
  }
}
