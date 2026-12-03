import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import { JSDOM } from 'jsdom'
import * as React from 'react'

test('search shows results, preserves rows when details fail, and retries a failed search', async t => {
  const dom = new JSDOM('<main></main>')
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const { createRoot } = await import('react-dom/client')
  const root = createRoot(document.querySelector('main'))
  t.after(async () => {
    await React.act(() => root.unmount())
    dom.window.close()
    delete globalThis.window
    delete globalThis.document
    delete globalThis.IS_REACT_ACT_ENVIRONMENT
  })
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url)))
  const source = await readFile(new URL('../' + manifest.exports['./client'], import.meta.url), 'utf8')
  let section
  const slots = {
    inject(name, callback) { assert.equal(name, 'settings.section'); callback() },
    register(metadata, render) { section = { metadata, render } },
  }
  let response
  const loader = { load(entry) {
    assert.equal(entry.id, manifest.name)
    entry.factory(() => React).apply({ slots })
  } }
  const fetch = async path => {
    if (path === '/skills-manager/installed') return { ok: true, json: async () => [{ name: '本地示例', invocation: 'local', source: 'a/b/c', hash: 'one' }] }
    if (path.startsWith('/skills-manager/description?')) {
      if (path.endsWith('guide')) return { ok: true, json: async () => ({ description: 'Reference guide' }) }
      throw new Error('offline')
    }
    assert.equal(path, '/skills-manager/search?q=react')
    return response
  }
  runInNewContext(source, { window: { __ModuleLoader__: loader }, fetch, AbortController })
  assert.equal(section.metadata.label, '技能管理')
  await React.act(() => root.render(section.render()))
  const navigate = async label => {
    const button = [...document.querySelectorAll('button')].find(item => item.textContent === label)
    assert.ok(button, label)
    await React.act(() => button.click())
  }
  assert.match(document.body.textContent, /本机技能/)
  await navigate('卸载')
  assert.match(document.body.textContent, /确认卸载「本地示例」/)
  await navigate('取消')
  assert.match(document.body.textContent, /DSH 调用名：local/)
  await navigate('搜索技能')
  const input = document.querySelector('input[type=search]')
  await React.act(() => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(input, 'react')
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  })
  const submit = () => React.act(() => document.querySelector('form').dispatchEvent(
    new dom.window.Event('submit', { bubbles: true, cancelable: true })))
  const pending = Promise.withResolvers()
  response = pending.promise
  await submit()
  assert.match(document.body.textContent, /正在搜索/)
  await React.act(() => pending.resolve({ ok: false }))
  assert.match(document.body.textContent, /搜索失败/)
  response = { ok: true, json: async () => [] }
  await React.act(() => [...document.querySelectorAll('button')].find(b => b.textContent === '重试').click())
  assert.match(document.body.textContent, /没有找到/)
  response = { ok: true, json: async () => [{ id: 'team/tools/react', name: 'React Tools', source: 'team/tools', installs: 32 },
    { id: 'team/tools/guide', name: 'Guide', source: 'team/tools', installs: 12 }] }
  await submit()
  assert.match(document.querySelectorAll('li')[1].textContent, /Reference guide/)
  assert.equal(document.querySelector('li a').href, 'https://www.skills.sh/team/tools/react')
  assert.match(document.querySelector('li').textContent, /React Tools.*简介暂时无法加载.*team\/tools.*32/)
  await navigate('← 返回技能管理')
  assert.match(document.body.textContent, /本机技能/)
  assert.equal(document.querySelector('input[type=search]'), null)
  await navigate('搜索技能')
  assert.equal(document.querySelector('input[type=search]').value, 'react')
  assert.match(document.querySelector('li').textContent, /React Tools/)
})
