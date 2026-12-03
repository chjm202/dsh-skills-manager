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
