import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { install, listInstalled } from '../store.js'

const snapshot = { hash: 'release-one', files: [
  { path: 'SKILL.md', contents: '---\nname: report\ndescription: Weekly reports\n---\nRead rules/guide.md.' },
  { path: 'rules/guide.md', contents: 'Weekly reporting rules' },
] }
const source = 'team/tools/report'
test('install a complete bundle and list the managed copy', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-store-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const result = await install(root, source, snapshot, '')
  assert.equal(result.entry.name, 'report')
  assert.equal(await readFile(join(root, 'report/rules/guide.md'), 'utf8'), 'Weekly reporting rules')
  assert.deepEqual(await listInstalled(root), [result.entry])
  assert.equal((await install(root, source, snapshot, '')).suggestion, 'report (1)')
  const copy = await install(root, source, snapshot, 'report (1)')
  assert.equal(copy.entry.invocation, 'report-1')
  assert.match(await readFile(join(root, 'report-1/SKILL.md'), 'utf8'), /name: report-1/)
})
test('reject unsafe bundle paths and preserve a pre-existing directory', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-path-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await mkdir(join(root, 'report'))
  assert.equal((await install(root, source, snapshot, '')).suggestion, 'report (1)')
  for (const path of ['../bad', 'C:/bad', 'a\\b', 'bad:stream', 'NUL.txt']) {
    await assert.rejects(install(root, source, { ...snapshot, files: [...snapshot.files, { path, contents: '' }] }, 'new'))
  }
  assert.deepEqual(await listInstalled(root), [])
})
test('honours a manual skill declaration even if its folder has a different name', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-manual-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const { writeFile } = await import('node:fs/promises')
  await mkdir(join(root, 'custom-folder'))
  await writeFile(join(root, 'custom-folder/SKILL.md'), snapshot.files[0].contents)
  assert.equal((await install(root, source, snapshot, '')).suggestion, 'report (1)')
  assert.deepEqual(await listInstalled(root), [])
})
