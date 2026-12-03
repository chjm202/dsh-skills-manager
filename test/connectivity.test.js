import test from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../index.js'

test('search for aa recovers from a failed Skills.sh connection', async t => {
  const routes = new Map()
  apply({
    effect: register => register(),
    webServer: { register: route => routes.set(route.path, route.handler) },
    connection: { requestRejection: () => undefined },
  })
  const hosts = []
  t.mock.method(globalThis, 'fetch', async url => {
    hosts.push(url.hostname)
    assert.equal(url.searchParams.get('q'), 'aa')
    if (hosts.length === 1) throw new TypeError('connect timeout')
    return Response.json({ skills: [{ id: 'owner/repo/aa', name: 'aa', source: 'owner/repo', installs: 1 }] })
  })
  const response = {
    writeHead(code) { this.code = code; return this },
    end(body) { this.body = body },
  }
  await routes.get('/skills-manager/search')({ method: 'GET', url: '/skills-manager/search?q=aa' }, response)
  assert.equal(response.code, 200)
  assert.equal(JSON.parse(response.body)[0].name, 'aa')
  assert.deepEqual(hosts, ['skills.sh', 'www.skills.sh'])
})
