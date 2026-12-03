import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, mkdir, readFile, writeFile, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { install, listInstalled, renameSkill, uninstall, update } from '../store.js'

test('rename offline, reject stale confirmations, uninstall only the selected copy', async t => {
  const base = await mkdtemp(join(tmpdir(), 'dsh-manage-'))
  t.after(() => rm(base, { recursive: true, force: true }))
  const root = join(base, 'skills')
  const bundle = { hash: 'one', files: [{path: 'SKILL.md', contents: '---\nname: report\ndescription: Weekly report\n---\nHello'}] }
  const first = (await install(root, 'team/tools/report', bundle, '')).entry
  const copy = (await install(root, first.source, bundle, 'Report (1)')).entry
  await mkdir(join(root, 'manual'))
  await writeFile(join(root, 'manual/SKILL.md'), 'manual')
  await assert.rejects(renameSkill(root, copy, first.name))
  const renamed = await renameSkill(root, copy, '我的周报')
  assert.equal(renamed.invocation, copy.invocation)
  assert.equal(renamed.source, first.source)
  assert.equal((await listInstalled(root)).some(item => item.name === '我的周报'), true)
  for (const invocation of ['../manual', 'manual']) await assert.rejects(uninstall(root, {...renamed, invocation}))
  await assert.rejects(uninstall(root, copy))
  const refreshed = await update(root, renamed, { ...bundle, hash: "two" })
  assert.equal(refreshed.name, renamed.name)
  await assert.rejects(uninstall(root, renamed))
  const ext = join(base, 'external')
  await mkdir(ext)
  await writeFile(join(ext, 'sentinel'), 'untouched')
  await symlink(ext, join(root, refreshed.invocation, 'linked'), 'junction')
  await uninstall(root, refreshed)
  assert.equal(await readFile(join(ext, 'sentinel'), 'utf8'), 'untouched')
  await assert.rejects(readFile(join(root, copy.invocation, 'SKILL.md')), {code:'ENOENT'})
  assert.deepEqual(await listInstalled(root), [first])
  assert.equal(await readFile(join(root, 'manual/SKILL.md'), 'utf8'), 'manual')
})
