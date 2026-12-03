import { lock } from 'proper-lockfile'
import { mkdir, mkdtemp, rename, lstat, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { parseDocument } from 'yaml'

const marker = '.dsh-skills-manager.json'
const validInvocation = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i
/** @param {string} s */
function safePart(s) {
  return !!s && s !== '.' && s !== '..' && !/[<>:"/\\|?*\x00-\x1f]/.test(s) &&
    !/[ .]$/.test(s) && !reserved.test(s) && s.length <= 180
}
/** @param {string} name */
function validateName(name) {
  if (!safePart(name) || name.length > 100) throw new RangeError('请输入有效名称（最多 100 个字符）')
}
/** @param {unknown} error @param {string} code */
function hasCode(error, code) { return error instanceof Error && 'code' in error && error.code === code }

/** @param {string} root */
async function directories(root) {
  try {
    if (!(await lstat(root)).isDirectory()) throw new RangeError('技能根目录必须是普通目录')
    return await readdir(root, { withFileTypes: true })
  } catch (e) { if (hasCode(e, 'ENOENT')) return []; throw e }
}

/** Restore a backup left between the two publication renames by an interrupted host.
 * @param {string} root @param {import('node:fs').Dirent[]} dirs */
async function recoverInterrupted(root, dirs) {
  let restored = false
  for (const dir of dirs) {
    const match = /^\.dsh-update-(\d+)-[A-Za-z0-9]{6}$/.exec(dir.name)
    if (!dir.isDirectory() || !match) continue
    try { process.kill(Number(match[1]), 0); continue } catch (e) { if (!hasCode(e, 'ESRCH')) continue }
    const previous = join(root, dir.name, 'previous')
    try {
      if (!(await lstat(previous)).isDirectory() || !(await lstat(join(previous, marker))).isFile()) continue
      const data = JSON.parse(await readFile(join(previous, marker), 'utf8'))
      if (data?.version !== 1 || typeof data.invocation !== 'string' || !validInvocation.test(data.invocation)) continue
      const target = join(root, data.invocation)
      try { await lstat(target); continue } catch (e) { if (!hasCode(e, 'ENOENT')) throw e }
      await rename(previous, target)
      restored = true
    } catch (e) { if (!hasCode(e, 'ENOENT') && !(e instanceof SyntaxError)) throw e }
  }
  return restored
}

/** Serialize directory publication and crash recovery across hosts using this skill root.
 * @template T @param {string} root @param {()=>Promise<T>} work */
async function withStoreLock(root, work) {
  await directories(root)
  const release = await lock(root, {
    lockfilePath: join(root, '.dsh-skills-manager.lock'), stale: 10000,
    retries: { retries: 28, minTimeout: 100, maxTimeout: 500 },
  })
  try { return await work() } finally { await release() }
}

/** @param {string} root @returns {Promise<InstalledSkill[]>} */
export async function listInstalled(root) {
  if (!(await directories(root)).length) return []
  return withStoreLock(root, () => listInsideLock(root))
}

/** @param {string} root @returns {Promise<InstalledSkill[]>} */
async function listInsideLock(root) {
  const items = []
  let dirs = await directories(root)
  if (await recoverInterrupted(root, dirs)) dirs = await directories(root)
  for (const dir of dirs) {
    if (!dir.isDirectory() || !validInvocation.test(dir.name)) continue
    const file = join(root, dir.name, marker)
    try {
      if (!(await lstat(file)).isFile()) continue
      const data = JSON.parse(await readFile(file, 'utf8'))
      if (data && typeof data === 'object' && data.version === 1 && data.invocation === dir.name && typeof data.name === 'string' &&
        typeof data.source === 'string' && typeof data.hash === 'string') items.push(data)
    } catch (e) { if (!hasCode(e, 'ENOENT') && !(e instanceof SyntaxError)) throw e }
  }
  return items.sort((a,b) => a.name.localeCompare(b.name))
}

/** @param {string} label @param {string} base */
function invocation(label, base) {
  const normalized = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return normalized && !reserved.test(normalized) ? normalized :
    base + '-' + createHash('sha256').update(label).digest('hex').slice(0, 8)
}

/** Include declared names from manually installed files whose directory name may differ.
 * @param {string} root @param {import('node:fs').Dirent[]} dirs */
async function occupiedNames(root, dirs) {
  const names = new Set(dirs.map(dir => dir.name.toLowerCase().replace(/\.md$/, '')))
  for (const dir of dirs) {
    const file = dir.isDirectory() ? join(root, dir.name, 'SKILL.md') :
      dir.isFile() && dir.name.endsWith('.md') ? join(root, dir.name) : null
    if (!file) continue
    try {
      if (!(await lstat(file)).isFile()) continue
      const header = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(await readFile(file, 'utf8'))
      const declared = header && parseDocument(header[1]).get('name')
      if (typeof declared === 'string') names.add(declared)
    } catch (e) { if (!hasCode(e, 'ENOENT')) throw e }
  }
  return names
}

/** @param {string} base @param {Set<string>} occupied @param {InstalledSkill | undefined} existing */
function conflict(base, occupied, existing) {
  let n = 1
  let suggestion
  do {
    const suffix = ' (' + n++ + ')'
    suggestion = base.slice(0, 100 - suffix.length) + suffix
  } while (occupied.has(invocation(suggestion, base)))
  return { suggestion, existing: existing || null }
}

/** @param {string} root @param {string} source */
export async function alreadyInstalled(root, source) {
  const existing = (await listInstalled(root)).find(item => item.source === source)
  if (!existing) return null
  return conflict(existing.originalName || existing.invocation, await occupiedNames(root, await directories(root)), existing)
}

/** @param {SkillBundle} bundle */
function inspectBundle(bundle) {
  if (!bundle || !Array.isArray(bundle.files) || typeof bundle.hash !== 'string') throw new RangeError('来源没有返回完整技能包')
  const skill = bundle.files.find(file => file.path === 'SKILL.md')
  const match = skill && /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(skill.contents)
  if (!match) throw new RangeError('技能缺少 SKILL.md 声明')
  const doc = parseDocument(match[1])
  const base = doc.get('name')
  const description = doc.get('description')
  if (doc.errors.length || typeof base !== 'string' || !validInvocation.test(base) ||
      typeof description !== 'string' || !description.trim()) throw new RangeError('DSH 无法识别此技能声明')
  const paths = new Set()
  for (const file of bundle.files) {
    if (typeof file.path !== 'string' || typeof file.contents !== 'string' ||
        !file.path.split('/').every(safePart) || file.path.toLowerCase() === marker ||
        paths.has(file.path.toLowerCase())) throw new RangeError('技能包包含无效或重复的文件路径')
    paths.add(file.path.toLowerCase())
  }
  return { skill, match, doc, base, bundle }
}

/** @param {string} prepared @param {ReturnType<typeof inspectBundle>} content @param {InstalledSkill} entry */
async function writeBundle(prepared, content, entry) {
  const { skill, match, doc, base, bundle } = content
  const id = entry.invocation
  await mkdir(prepared)
  for (const file of bundle.files) {
    if (file.path === 'SKILL.md') continue
    const dest = join(prepared, file.path)
    await mkdir(dirname(dest), { recursive: true })
    await writeFile(dest, file.contents, { flag: 'wx' })
  }
  doc.set('name', id)
  await writeFile(join(prepared, 'SKILL.md'), id === base ? skill.contents :
    '---\n' + doc.toString() + '---\n' + skill.contents.slice(match[0].length), { flag: 'wx' })
  await writeFile(join(prepared, marker), JSON.stringify(entry), { flag: 'wx' })
}

/** @param {string} root @param {string} source @param {SkillBundle} bundle @param {string} alias */
export async function install(root, source, bundle, alias) {
  await mkdir(root, { recursive: true })
  return withStoreLock(root, () => installInsideLock(root, source, bundle, alias))
}

/** @param {string} root @param {string} source @param {SkillBundle} bundle @param {string} alias */
async function installInsideLock(root, source, bundle, alias) {
  const content = inspectBundle(bundle)
  const { base } = content
  const name = alias || base
  validateName(name)
  const id = invocation(name, base)
  const installed = await listInsideLock(root)
  const occupied = await occupiedNames(root, await directories(root))
  for (const entry of installed) occupied.add(invocation(entry.name, base))
  const existing = installed.find(item => item.source === source)
  if (occupied.has(id) || (!alias && existing)) return conflict(base, occupied, existing)

  await mkdir(root, { recursive: true })
  await directories(root)
  const target = join(root, id)
  // DSH scans immediate children. Nest staged files one level deeper until publication.
  const stage = await mkdtemp(join(root, '.dsh-install-'))
  const prepared = join(stage, 'bundle')
  try {
    const entry = { version: 1, instanceId: randomUUID(), source, name, originalName: base, invocation: id, hash: bundle.hash }
    await writeBundle(prepared, content, entry)
    try {
      await lstat(target)
      occupied.add(id)
      return conflict(base, occupied, existing)
    } catch (e) { if (!hasCode(e, 'ENOENT')) throw e }
    try { await rename(prepared, target) } catch (e) {
      if (!await lstat(target).catch(() => null)) throw e
      occupied.add(id)
      return conflict(base, occupied, existing)
    }
    return { entry }
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}

/** Replace one confirmed revision, retaining the previous directory until publication succeeds.
 * @param {string} root @param {InstalledSkill} expected @param {SkillBundle} bundle */
export async function update(root, expected, bundle) {
  return withStoreLock(root, () => updateInsideLock(root, expected, bundle))
}

/** @param {string} root @param {InstalledSkill} expected @param {SkillBundle} bundle */
async function updateInsideLock(root, expected, bundle) {
  const content = inspectBundle(bundle)
  const current = (await listInsideLock(root)).find(item => item.invocation === expected.invocation)
  if (!current || current.source !== expected.source || current.hash !== expected.hash)
    throw new RangeError('本地版本已变化，请重新检查更新')
  if (current.hash === bundle.hash) return current
  const target = join(root, current.invocation)
  const stage = await mkdtemp(join(root, '.dsh-update-' + process.pid + '-'))
  const previous = join(stage, 'previous')
  const prepared = join(stage, 'bundle')
  const entry = { ...current, originalName: content.base, hash: bundle.hash }
  let retainBackup = false
  try {
    await writeBundle(prepared, content, entry)
    await rename(target, previous)
    retainBackup = true
    try {
      // Recheck the directory actually moved: another updater may have published while we staged.
      if (!(await lstat(previous)).isDirectory() || !(await lstat(join(previous, marker))).isFile())
        throw new RangeError('本地技能目录已变化')
      const moved = JSON.parse(await readFile(join(previous, marker), 'utf8'))
      if (moved.hash !== expected.hash || moved.source !== expected.source || moved.invocation !== expected.invocation)
        throw new RangeError('本地版本已变化，请重新检查更新')
      await rename(prepared, target)
    } catch (error) {
      await rename(previous, target)
      retainBackup = false
      throw error
    }
    retainBackup = false
    return entry
  } finally {
    if (!retainBackup) await rm(stage, { recursive: true, force: true }).catch(() => {
      console.warn('DSH skills manager: temporary update files could not be removed:', stage)
    })
  }
}
/** @param {InstalledSkill[]} installed @param {InstalledSkill} expected */
function confirmedCopy(installed, expected) {
  const item = installed.find(row => row.invocation === expected.invocation)
  if (!item || item.source !== expected.source || item.name !== expected.name ||
      item.hash !== expected.hash || item.instanceId !== expected.instanceId)
    throw new RangeError('该副本已变化，请重新打开技能管理后再操作')
  return item
}

/** @param {string} root @param {InstalledSkill} expected @param {string} label */
export function renameSkill(root, expected, label) {
  return withStoreLock(root, async () => {
    const installed = await listInsideLock(root)
    const item = confirmedCopy(installed, expected)
    const name = label.trim()
    validateName(name)
    if (installed.some(row => row !== item && row.name.toLowerCase() === name.toLowerCase()))
      throw new RangeError('已有同名副本，请选择其他名称')
    if (item.name === name) return item
    const entry = { ...item, name }
    const stage = await mkdtemp(join(root, '.dsh-rename-'))
    try {
      const next = join(stage, 'entry.json')
      await writeFile(next, JSON.stringify(entry), { flag: 'wx' })
      await rename(next, join(root, item.invocation, marker))
    } finally { await rm(stage, {recursive:true, force:true}) }
    return entry
  })
}

/** @param {string} root @param {InstalledSkill} expected */
export function uninstall(root, expected) {
  return withStoreLock(root, async () => {
    const item = confirmedCopy(await listInsideLock(root), expected)
    const stage = await mkdtemp(join(root, '.dsh-uninstall-'))
    try {
      await rename(join(root, item.invocation), join(stage, 'removed'))
    } catch (error) {
      await rm(stage, { recursive: true, force: true })
      throw error
    }
    try {
      await rm(stage, { recursive: true, force: true, maxRetries: 3 })
      return { removed: true }
    } catch {
      return { removed: true, warning: '副本已卸载，部分暂存文件仍待清理' }
    }
  })
}
