import { homedir } from 'node:os'
import { join } from 'node:path'
import { install, listInstalled, alreadyInstalled, update, renameSkill, uninstall } from './store.js'
import { parse } from 'node-html-parser'

class SkillsConnectionError extends Error {}

export const inject = ['webServer', 'connection']
const maxResults = 8
const origin = 'https://www.skills.sh'
const slug = /^[a-zA-Z0-9_][a-zA-Z0-9._-]*$/

/** @param {unknown} id */
function validId(id) {
  return typeof id === 'string' && id.split('/').length === 3 && id.split('/').every(part => slug.test(part))
}

/** @param {string} path */
async function readSkills(path, base = origin) {
  let url = new URL(path, base)
  const signal = AbortSignal.timeout(12000)
  for (let hop = 0; hop < 4; hop++) {
    const response = await fetch(url, { redirect: 'manual', signal })
    if (response.ok) return response
    if ([404, 410].includes(response.status)) { await response.body?.cancel(); throw new RangeError('Skills.sh 来源已失效') }
    const location = response.headers.get('location')
    await response.body?.cancel()
    if (!location || response.status < 300 || response.status >= 400) break
    url = new URL(location, url)
    if (!['https://skills.sh', origin].includes(url.origin)) break
  }
  throw new Error('Skills.sh unavailable')
}

/** @param {string} path */
async function readApi(path) {
  try {
    return await readSkills(path, 'https://skills.sh')
  } catch (error) {
    if (!(error instanceof TypeError || (error instanceof DOMException && error.name === 'TimeoutError'))) throw error
    try {
      return await readSkills(path, origin)
    } catch (retryError) {
      if (retryError instanceof TypeError || (retryError instanceof DOMException && retryError.name === 'TimeoutError'))
        throw new SkillsConnectionError('无法连接 Skills.sh，请稍后重试')
      throw retryError
    }
  }
}

/** @param {SearchHost} ctx */
export function apply(ctx) {
  /** @param {string} path @param {(params: URLSearchParams) => Promise<unknown>} read */
  function register(path, read, method = 'GET') {
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact', path: '/skills-manager/' + path,
      async handler(req, res) {
        const rejection = ctx.connection.requestRejection(req)
        if (rejection !== undefined) { res.writeHead(rejection).end(); return }
        if (req.method !== method) { res.writeHead(405, { Allow: method }).end(); return }
        const params = new URL(req.url || '/', 'http://localhost').searchParams
        try {
          const value = await read(params)
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(value))
        } catch (error) {
          res.writeHead(error instanceof RangeError ? 400 : 502, { 'content-type': 'application/json' })
            .end(JSON.stringify({ error: error instanceof RangeError || error instanceof SkillsConnectionError ? error.message : '来源暂时不可用或操作失败' }))
        }
      },
    }))
  }
  const root = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'skills')
  register('installed', () => listInstalled(root))
  register('install', async params => {
    const id = params.get('id') || ''
    if (!validId(id)) throw new RangeError('无效的技能来源')
    const name = params.get('name')?.trim() || ''
    if (!name) {
      const duplicate = await alreadyInstalled(root, id)
      if (duplicate) return duplicate
    }
    const bundle = await (await readApi('/api/download/' + id)).json()
    return install(root, id, bundle, name)
  }, 'POST')
  /** @param {URLSearchParams} params */
  async function getRevision(params) {
    const item = (await listInstalled(root)).find(entry => entry.invocation === params.get('invocation'))
    if (!item || !validId(item.source)) throw new RangeError('找不到已安装的技能')
    const bundle = await (await readApi('/api/download/' + item.source)).json()
    if (typeof bundle.hash !== 'string' || !bundle.hash) throw new Error('Invalid snapshot')
    return { item, bundle }
  }
  register('check', async params => {
    const { item, bundle } = await getRevision(params)
    return { current: bundle.hash === item.hash, from: item.hash, to: bundle.hash }
  })
  register('update', async params => {
    const { item, bundle } = await getRevision(params)
    if (params.get('from') !== item.hash || params.get('to') !== bundle.hash)
      throw new RangeError('版本已变化，请重新检查并确认')
    return { entry: await update(root, item, bundle) }
  }, 'POST')
  /** @param {URLSearchParams} params */
  function selection(params) {
    return { version: 1, invocation: params.get('invocation') || '', source: params.get('source') || '',
      name: params.get('name') || '', hash: params.get('hash') || '', instanceId: params.get('instanceId') || undefined }
  }
  register('rename', async params => ({ entry: await renameSkill(root, selection(params), params.get('label') || '') }), 'POST')
  register('uninstall', params => uninstall(root, selection(params)), 'POST')
  register('search', async params => {
    const q = params.get('q')?.trim()
    if (!q || q.length > 200) throw new RangeError()
    const data = await (await readApi('/api/search?' + new URLSearchParams({ q, limit: String(maxResults) }))).json()
    if (!Array.isArray(data.skills)) throw new Error('Invalid directory data')
    return data.skills.filter((/** @type {SkillResult} */ row) => row && validId(row.id) &&
      typeof row.name === 'string' && typeof row.source === 'string' && Number.isFinite(row.installs))
      .slice(0, maxResults).map((/** @type {SkillResult} */ { id, name, source, installs }) => ({ id, name, source, installs }))
  })
  register('description', async params => {
    const id = params.get('id')
    if (!validId(id)) throw new RangeError()
    const html = await (await readSkills('/' + id)).text()
    const meta = parse(html).querySelector('meta[name="description"]')
    return { description: meta?.getAttribute('content')?.trim() || null }
  })
}
