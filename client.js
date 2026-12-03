window.__ModuleLoader__.load({
  id: 'dsh-skills-manager',
  factory(loadModule) {
    const { createElement: h, useState, useEffect, useRef } = loadModule('react')
    const title = '技能管理'


    const styles = `
      .dsh-skill-search {
        --muted: var(--dsw-alias-label-secondary, #626670);
        --line: var(--dsw-alias-border-l2, #dedfe3);
        --accent: var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4166d5);
        color: var(--dsw-alias-label-primary, inherit);
        font: inherit; min-width: 0; font-size: 14px;
      }
      .dsh-skill-search header, .dsh-skill-search form, .dsh-skill-search footer {
        display: flex; align-items: center; gap: 10px;
      }
      .dsh-skill-search header { justify-content: space-between; flex-wrap: wrap; margin-bottom: 16px; }
      .dsh-skill-search .local-actions, .dsh-skill-search .local-edit { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
      .dsh-skill-search .local-actions button { height: 30px; padding-inline: 10px; }
      .dsh-skill-search .confirm-remove { color: var(--dsw-alias-state-error-primary, #b42318); }
      .dsh-skill-search h2 { margin: 0; font-size: 18px; font-weight: 600; }
      .dsh-skill-search a { color: inherit; text-decoration: none; }
      .dsh-skill-search header a { font-size: 13px; color: var(--muted); }
      .dsh-skill-search a:hover { color: var(--accent); text-decoration: underline; }
      .dsh-skill-search :is(a, input, button):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
      .dsh-skill-search input, .dsh-skill-search button {
        box-sizing: border-box; height: 36px; border: 1px solid var(--line);
        border-radius: var(--dsw-radius-md, 8px); font: inherit; color: inherit;
      }
      .dsh-skill-search input { min-width: 0; flex: 1; padding: 0 12px; background: transparent; }
      .dsh-skill-search button { padding: 0 16px; background: var(--dsw-alias-bg-layer-2, transparent); cursor: pointer; }
      .dsh-skill-search button:hover:enabled { background: var(--dsw-alias-interactive-bg-hover, #eee); }
      .dsh-skill-search .dsh-skill-back { margin-bottom: 12px; padding: 0 6px; height: 28px; background: transparent; border-color: transparent; color: var(--muted); }
      .dsh-skill-search button:disabled { opacity: .5; cursor: default; }
      .dsh-skill-search [role=status]:not(:empty) { margin: 14px 0 8px; color: var(--muted); }
      .dsh-skill-search ul { list-style: none; padding: 0; margin: 16px 0 0; }
      .dsh-skill-search li { padding: 14px 0; border-top: 1px solid var(--line); overflow-wrap: anywhere; }
      .dsh-skill-search li a { font-weight: 600; line-height: 1.5; }
      .dsh-skill-search li p { color: var(--muted); font-size: 13px; line-height: 1.55; margin: 4px 0 8px; }
      .dsh-skill-search footer { flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; font-size: 12px; color: var(--muted); }
    `

    /** @param {string} path @param {AbortSignal} signal */
    async function read(path, signal) {
      const response = await fetch('/skills-manager/' + path, { signal })
      if (!response.ok) throw new Error('Request failed')
      return response.json()
    }

    /** @param {{item:InstalledSkill, onUpdated:(entry:InstalledSkill)=>void, onBusy?:(busy:boolean)=>void}} props */
    function UpdateControl({ item, onUpdated, onBusy }) {
      const [busy, setBusy] = useState(false)
      const [notice, setNotice] = useState('')
      const [revision, setRevision] = useState(/** @type {{from:string,to:string}|null} */ (null))

      async function run(confirm = false) {
        if (confirm && !revision) return
        setBusy(true)
        onBusy?.(true)
        setNotice(confirm ? '正在更新…' : '正在检查…')
        const params = new URLSearchParams({ invocation: item.invocation })
        if (confirm && revision) {
          params.set('from', revision.from)
          params.set('to', revision.to)
        }
        try {
          const action = confirm ? 'update' : 'check'
          const response = await fetch('/skills-manager/' + action + '?' + params, { method: confirm ? 'POST' : 'GET' })
          const data = await response.json()
          if (!response.ok) throw new Error(data.error || '请求失败，请重试')
          if (confirm) {
            onUpdated(data.entry)
            setRevision(null)
            setNotice('已更新')
          } else {
            setRevision(data.current ? null : { from: data.from, to: data.to })
            setNotice(data.current ? '已是最新版本' : '有可用更新。确认替换「' + item.name + '」的本地文件？')
          }
        } catch (error) {
          setRevision(null)
          setNotice(error instanceof Error ? error.message : '无法连接来源，请重试')
        } finally { setBusy(false); onBusy?.(false) }
      }

      return h('div', null,
        notice && h('p', { role: 'status' }, notice),
        revision ? h('div', null,
          h('button', { disabled: busy, onClick: () => run(true) }, '确认更新'),
          h('button', { disabled: busy, onClick: () => { setRevision(null); setNotice('已取消') } }, '取消')) :
          h('button', { disabled: busy, onClick: () => run() }, '检查更新'))
    }

    /** @param {{skill: SkillResult, onInstalled: (entry:InstalledSkill)=>void}} props */
    function Result({ skill, onInstalled }) {
      const [description, setDescription] = useState('正在加载简介…')
      useEffect(() => {
        const request = new AbortController()
        read('description?id=' + encodeURIComponent(skill.id), request.signal)
          .then(data => setDescription(data.description || '暂无简介'))
          .catch(() => { if (!request.signal.aborted) setDescription('简介暂时无法加载') })
        return () => request.abort()
      }, [skill.id])
      const [notice, setNotice] = useState('')
      const [busy, setBusy] = useState(false)
      const [rename, setRename] = useState(false)
      const [name, setName] = useState('')
      const [existing, setExisting] = useState(/** @type {InstalledSkill|null} */ (null))

      async function add(localName = '') {
        setBusy(true)
        try {
          const query = new URLSearchParams({ id: skill.id, name: localName })
          const response = await fetch('/skills-manager/install?' + query, { method: 'POST' })
          const data = await response.json()
          if (!response.ok) throw new Error(data.error || '安装失败，请重试')
          if (data.entry) {
            onInstalled(data.entry)
            setNotice('已安装 ' + data.entry.name)
            setRename(false)
            setExisting(null)
          } else {
            setName(data.suggestion)
            setExisting(data.existing)
            setRename(!data.existing || !!localName)
            setNotice(data.existing ? '同一来源已安装' : '已有同名技能，请确认新名称')
          }
        } catch (error) { setNotice(error instanceof Error ? error.message : '安装失败，请重试') }
        finally { setBusy(false) }
      }

      return h('li', null,
        h('a', { href: 'https://www.skills.sh/' + skill.id, target: '_blank', rel: 'noreferrer' }, skill.name),
        h('p', null, description),
        h('footer', null, h('span', null, skill.source), h('span', null, '安装量 ' + skill.installs.toLocaleString()),
          h('button', { disabled: busy, onClick: () => add() }, busy ? '处理中…' : '安装')),
        notice && h('p', { role: 'status' }, notice),
        existing && !rename && h('div', null,
          h(UpdateControl, { item: existing, onUpdated: entry => { setExisting(entry); onInstalled(entry) } }),
          h('button', { onClick: () => setRename(true) }, '另存为副本')),
        rename && h('form', { onSubmit: e => { e.preventDefault(); void add(name.trim()) } },
          h('input', { 'aria-label': '本地名称', value: name, onChange: e => setName(e.currentTarget.value) }),
          h('button', { disabled: busy || !name.trim() }, '确认安装'),
          h('button', { type: 'button', disabled: busy, onClick: () => { setRename(false); setNotice(''); setExisting(null) } }, '取消')))
    }

    /** @param {{item:InstalledSkill, onChange:(entry:InstalledSkill)=>void, onRemove:(id:string,warning?:string)=>void}} props */
    function LocalSkill({ item, onChange, onRemove }) {
      const [mode, setMode] = useState('')
      const [label, setLabel] = useState(item.name)
      const [notice, setNotice] = useState('')
      const [busy, setBusy] = useState(false)

      async function save() {
        const params = new URLSearchParams({ invocation: item.invocation, name: item.name,
          source: item.source, hash: item.hash, instanceId: item.instanceId || '', label })
        setBusy(true)
        try {
          const response = await fetch('/skills-manager/' + mode + '?' + params, { method: 'POST' })
          const data = await response.json()
          if (!response.ok) throw new Error(data.error || '操作失败')
          if (mode === 'uninstall') onRemove(item.invocation, data.warning)
          else { onChange(data.entry); setNotice('名称已保存') }
          setMode('')
        } catch (error) { setNotice(error instanceof Error ? error.message : '操作失败，请重试') }
        finally { setBusy(false) }
      }

      return h('li', null, h('strong', null, item.name), h('p', null, 'DSH 调用名：' + item.invocation),
        h('small', null, item.source),
        !mode && h('div', { className: 'local-actions' }, h(UpdateControl, { item, onUpdated: onChange, onBusy: setBusy }),
          h('button', { disabled: busy, onClick: () => { setLabel(item.name); setNotice(''); setMode('rename') } }, '重命名'),
          h('button', { disabled: busy, onClick: () => { setNotice(''); setMode('uninstall') } }, '卸载')),
        mode && h('form', { className: 'local-edit', onSubmit: event => { event.preventDefault(); if (!busy) void save() } },
          mode === 'rename' ? h('label', null, '本地显示名 ', h('input', { value: label, maxLength: 100, autoFocus: true,
            onChange: event => setLabel(event.currentTarget.value) })) :
            h('p', null, '确认卸载「' + item.name + '」并删除该副本的所有本地文件？'),
          h('button', { type: 'submit', className: mode === 'uninstall' ? 'confirm-remove' : undefined, disabled: busy || (mode === 'rename' && !label.trim()) }, mode === 'rename' ? '保存名称' : '确认卸载'),
          h('button', { type: 'button', disabled: busy, onClick: () => { setMode(''); setNotice('') } }, '取消')),
        notice && h('p', { role: 'status' }, notice))
    }

    function SearchPanel() {
      const [searchOpen, setSearchOpen] = useState(false)
      const [query, setQuery] = useState('')
      const [status, setStatus] = useState('idle')
      const [results, setResults] = useState(/** @type {SkillResult[]} */ ([]))
      const current = useRef(/** @type {AbortController | null} */ (null))
      useEffect(() => () => current.current?.abort(), [])

      const [installed, setInstalled] = useState(/** @type {InstalledSkill[]} */ ([]))
      const [listNotice, setListNotice] = useState('')
      const [listError, setListError] = useState(false)
      useEffect(() => {
        const controller = new AbortController()
        read('installed', controller.signal).then(rows => setInstalled(prev => [
          ...prev, ...rows.filter((/** @type {InstalledSkill} */ row) => !prev.some(item => item.invocation === row.invocation)),
        ])).catch(() => { if (!controller.signal.aborted) setListError(true) })
        return () => controller.abort()
      }, [])

      async function search() {
        const keyword = query.trim()
        if (!keyword) return
        current.current?.abort()
        const request = new AbortController()
        current.current = request
        setResults([])
        setStatus('loading')
        try {
          const rows = await read('search?q=' + encodeURIComponent(keyword), request.signal)
          if (request.signal.aborted) return
          setResults(rows)
          setStatus(rows.length ? 'ready' : 'empty')
        } catch {
          if (!request.signal.aborted) setStatus('error')
        }
      }

      /** @param {InstalledSkill} entry */
      function record(entry) {
        setInstalled(prev => [...prev.filter(item => item.invocation !== entry.invocation), entry])
      }

      if (!searchOpen) return h('section', { 'aria-label': title, className: 'dsh-skill-search' },
        h('style', null, styles),
        h('header', null, h('h2', null, title),
          h('button', { type: 'button', onClick: () => setSearchOpen(true) }, '搜索技能')),
        h('h3', null, '本机技能'),
        listError && h('p', null, '未能读取本机列表'),
        listNotice && h('p', { role: 'status' }, listNotice),
        installed.length ? h('ul', null, installed.map(item => h(LocalSkill, { key: item.invocation, item, onChange: record,
          onRemove: (id, warning) => {
            setInstalled(prev => prev.filter(entry => entry.invocation !== id))
            setListNotice(warning || '已卸载「' + item.name + '」')
          } }))) : !listError && h('p', null, '尚未安装技能'))

      return h('section', { 'aria-label': title, className: 'dsh-skill-search' },
        h('style', null, styles),
        h('button', { type: 'button', className: 'dsh-skill-back', onClick: () => setSearchOpen(false) }, '← 返回技能管理'),
        h('header', null, h('h2', null, '搜索技能'),
          h('a', { href: 'https://www.skills.sh/', target: '_blank', rel: 'noreferrer' }, 'Skills.sh 目录 ↗')),
        h('form', { onSubmit: event => { event.preventDefault(); void search() } },
          h('input', { type: 'search', 'aria-label': '搜索技能', placeholder: '按关键词搜索技能', value: query, maxLength: 200,
            onChange: event => setQuery(event.currentTarget.value) }),
          h('button', { type: 'submit', disabled: !query.trim() }, '搜索')),
        h('div', { role: 'status' }, status === 'loading' ? '正在搜索…' :
          status === 'empty' ? '没有找到匹配的技能' : status === 'error' ? '搜索失败，请检查网络后重试。' : ''),
        status === 'error' && h('button', { onClick: search }, '重试'),
        results.length > 0 && h('ul', null, results.map(skill => h(Result, { key: skill.id, skill,
          onInstalled: record }))))
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: 'dsh-skills-manager', label: title,
        }, () => h(SearchPanel)))
      },
    }
  },
})
