import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { install, update, listInstalled } from '../store.js'

const snapshot = hash => ({ hash, files: [
  { path: 'SKILL.md', contents: '---\nname: report\ndescription: Summary\n---\n' + hash },
  { path: hash + '.txt', contents: hash },
] })
test('update only the confirmed local copy; an invalid update leaves the old copy usable', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-update-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const source = 'team/tools/report'
  const first = (await install(root, source, snapshot('old'), '')).entry
  const copy = (await install(root, source, snapshot('old'), '周报助手')).entry
  const next = snapshot('new')
  await assert.rejects(update(root, copy, { ...next, files: [...next.files, { path: '../outside', contents: 'bad' }] }))
  assert.equal(await readFile(join(root, copy.invocation, 'old.txt'), 'utf8'), 'old')
  const entry = await update(root, copy, next)
  assert.equal(entry.name, '周报助手')
  assert.equal(entry.invocation, copy.invocation)
  assert.equal(entry.hash, 'new')
  assert.equal(await readFile(join(root, copy.invocation, 'new.txt'), 'utf8'), 'new')
  await assert.rejects(readFile(join(root, copy.invocation, 'old.txt')), { code: 'ENOENT' })
  assert.equal(await readFile(join(root, first.invocation, 'old.txt'), 'utf8'), 'old')
  await assert.rejects(update(root, copy, snapshot('stale')))
  assert.equal((await listInstalled(root)).length, 2)
})
test('restore the old directory when publication fails after moving it aside', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-rollback-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const item = (await install(root, 'team/tools/report', snapshot('old'), '')).entry
  const { default: fs } = await import('node:fs/promises')
  const { syncBuiltinESMExports } = await import('node:module')
  const rename = fs.rename
  const stub = t.mock.method(fs, 'rename', async (from, to) => {
    if (from.endsWith('bundle') && to === join(root, item.invocation)) throw new Error('test publish failure')
    return rename(from, to)
  })
  syncBuiltinESMExports()
  try {
    await assert.rejects(update(root, item, snapshot('new')), /test publish failure/)
  } finally { stub.mock.restore(); syncBuiltinESMExports() }
  assert.deepEqual(await listInstalled(root), [item])
  assert.equal(await readFile(join(root, item.invocation, 'old.txt'), 'utf8'), 'old')
})
test('a restarted host restores a copy interrupted between the two renames', async t => {
  const { spawnSync } = await import('node:child_process')
  const { mkdir, rename } = await import('node:fs/promises')
  const root = await mkdtemp(join(tmpdir(), 'dsh-interrupted-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const item = (await install(root, 'team/tools/report', snapshot('old'), '')).entry
  const ended = spawnSync(process.execPath, ['-e', ''], { windowsHide: true })
  assert.equal(ended.status, 0)
  const stage = join(root, '.dsh-update-' + ended.pid + '-abcdef')
  await mkdir(stage)
  await rename(join(root, item.invocation), join(stage, 'previous'))
  assert.deepEqual(await listInstalled(root), [item])
  assert.equal(await readFile(join(root, item.invocation, 'old.txt'), 'utf8'), 'old')
})
test('concurrent confirmations can only replace the expected local revision once', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-concurrent-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const item = (await install(root, 'team/tools/report', snapshot('old'), '')).entry
  const results = await Promise.allSettled(['next', 'other'].map(hash => update(root, item, snapshot(hash))))
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
  const [installed] = await listInstalled(root)
  assert.equal(await readFile(join(root, item.invocation, installed.hash + '.txt'), 'utf8'), installed.hash)
})
