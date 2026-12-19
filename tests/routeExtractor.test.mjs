import test from 'node:test'
import assert from 'node:assert/strict'
import { extractRoute } from '../src/discovery/routeExtractor.mjs'

// Babel-shaped fixtures isolate extraction from parsing and traversal.
const id = name => ({ type: 'Identifier', name })
function call(...names) {
  return {
    type: 'CallExpression',
    callee: { type: 'MemberExpression', object: id('router'), property: id('get'), computed: false },
    arguments: [{ type: 'StringLiteral', value: '/products/:id' }, ...names.map(id)]
  }
}

for (const middleware of [[], ['verifyToken'], ['verifyToken', 'requireAdmin']]) {
  test('preserves order with ' + middleware.length + ' middleware', () => {
    const node = call(...middleware, 'getProduct')
    const original = structuredClone(node)
    assert.deepEqual(extractRoute(node), {
      method: 'GET', path: '/products/:id', middleware, handler: 'getProduct'
    })
    assert.deepEqual(node, original)
  })
}
test('custom router bindings must be explicitly supplied', () => {
  const node = call('verifyToken', 'removeProduct')
  node.callee.object = id('products')
  node.callee.property = id('delete')
  assert.equal(extractRoute(node), null)
  assert.equal(extractRoute(node, new Set(['products'])).method, 'DELETE')
})
test('ignores unrelated syntax, settings reads and unsupported methods', () => {
  const computed = call('fn')
  computed.callee.computed = true
  const use = call('fn')
  use.callee.property = id('use')
  for (const node of [null, {type:'StringLiteral'}, call(), computed, use]) {
    assert.equal(extractRoute(node), null)
  }
})
test('reports a dynamic path instead of inventing an endpoint', () => {
  const node = call('fn')
  node.arguments[0] = id('PRODUCT_PATH')
  assert.deepEqual(extractRoute(node), {method:'GET', unresolved:'path'})
})
test('keeps the known path when a callback cannot be named', () => {
  const node = call('auth')
  node.arguments.push({type:'ArrowFunctionExpression'})
  assert.deepEqual(extractRoute(node), {method:'GET', path:'/products/:id', unresolved:'callbacks'})
})
