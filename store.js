import { mkdir, lstat, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { createHash } from 'node:crypto'
import { parseDocument } from 'yaml'

const marker = '.dsh-skills-manager.json'
const validInvocation = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i
/** @param {string} s */
function safePart(s) {
  return !!s && s !== '.' && s !== '..' && !/[<>:"/\\|?*\x00-\x1f]/.test(s) &&
    !/[ .]$/.test(s) && !reserved.test(s) && s.length <= 180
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

/** @param {string} root @returns {Promise<InstalledSkill[]>} */
export async function listInstalled(root) {
  const items = []
  for (const dir of await directories(root)) {
    if (!dir.isDirectory() || !validInvocation.test(dir.name)) continue
    const file = join(root, dir.name, marker)
    try {
      if (!(await lstat(file)).isFile()) continue
      const data = JSON.parse(await readFile(file, 'utf8'))
      if (data.version === 1 && data.invocation === dir.name && typeof data.name === 'string' &&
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

/** @param {string} root @param {string} source @param {SkillBundle} bundle @param {string} alias */
export async function install(root, source, bundle, alias) {
  if (!bundle || !Array.isArray(bundle.files) || typeof bundle.hash !== 'string') throw new RangeError('来源没有返回完整技能包')
  const skill = bundle.files.find(file => file.path === 'SKILL.md')
  const match = skill && /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(skill.contents)
  if (!match) throw new RangeError('技能缺少 SKILL.md 声明')
  const doc = parseDocument(match[1])
  const base = doc.get('name')
  const description = doc.get('description')
  if (doc.errors.length || typeof base !== 'string' || !validInvocation.test(base) ||
      typeof description !== 'string' || !description.trim()) throw new RangeError('DSH 无法识别此技能声明')
  const name = alias || base
  if (!safePart(name) || name.length > 100) throw new RangeError('请使用有效的本地名称')
  const id = invocation(name, base)
  const dirs = await directories(root)
  const occupied = new Set(dirs.map(d => d.name.toLowerCase().replace(/\.md$/, '')))
  const installed = await listInstalled(root)
  const existing = installed.find(item => item.source === source)
  const original = base
  function conflict() {
    let n = 1
    while (occupied.has(invocation(original + ' (' + n + ')', original))) n++
    return { suggestion: base + ' (' + n + ')', existing: existing || null }
  }
  if (occupied.has(id) || (!alias && existing)) return conflict()

  const paths = new Set()
  for (const file of bundle.files) {
    if (typeof file.path !== 'string' || typeof file.contents !== 'string' ||
        !file.path.split('/').every(safePart) || file.path.toLowerCase() === marker ||
        paths.has(file.path.toLowerCase())) throw new RangeError('技能包包含无效或重复的文件路径')
    paths.add(file.path.toLowerCase())
  }
  await mkdir(root, { recursive: true })
  await directories(root)
  const target = join(root, id)
  try { await mkdir(target) } catch (e) {
    if (hasCode(e, 'EEXIST')) { occupied.add(id); return conflict() }
    throw e
  }
  try {
    for (const file of bundle.files) {
      if (file.path === 'SKILL.md') continue
      const dest = join(target, file.path)
      await mkdir(dirname(dest), { recursive: true })
      await writeFile(dest, file.contents, { flag: 'wx' })
    }
    const entry = { version: 1, source, name, invocation: id, hash: bundle.hash }
    doc.set('name', id)
    await writeFile(join(target, 'SKILL.md'), id === base ? skill.contents :
      '---\n' + doc.toString() + '---\n' + skill.contents.slice(match[0].length), { flag: 'wx' })
    await writeFile(join(target, marker), JSON.stringify(entry), { flag: 'wx' })
    return { entry }
  } catch (e) {
    await rm(target, { recursive: true, force: true })
    throw e
  }
}
