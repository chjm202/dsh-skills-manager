import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'

test('the web entry registers a named settings section and renders the directory link', async () => {
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url)))
  const source = await readFile(new URL('../' + manifest.exports['./client'], import.meta.url), 'utf8')
  let section
  const slots = {
    inject(name, callback) {
      assert.equal(name, 'settings.section')
      callback()
    },
    register(metadata, render) { section = { metadata, render } },
  }
  const loader = { load(entry) {
    assert.equal(entry.id, manifest.name)
    const plugin = entry.factory(() => ({ createElement: (tag, props, ...children) => ({ tag, props, children }) }))
    plugin.apply({ slots })
  } }
  runInNewContext(source, { window: { __ModuleLoader__: loader } })
  assert.equal(section.metadata.label, '技能管理')
  assert.equal(section.metadata.name, 'settings.section')
  const link = section.render().children.find(element =>
    element.tag === 'a' && element.children.includes('浏览 Skills.sh 技能目录'))
  assert.ok(link, 'renders a link to the skill directory')
  assert.equal(link.props.href, 'https://www.skills.sh/')
})
