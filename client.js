window.__ModuleLoader__.load({
  id: 'dsh-skills-manager',
  factory(loadModule) {
    const { createElement: h, useState, useEffect, useRef } = loadModule('react')
    const title = '技能管理'

    /** @param {string} path @param {AbortSignal} signal */
    async function read(path, signal) {
      const response = await fetch('/skills-manager/' + path, { signal })
      if (!response.ok) throw new Error('Request failed')
      return response.json()
    }

    /** @param {{skill: SkillResult}} props */
    function Result({ skill }) {
      const [description, setDescription] = useState('正在加载简介…')
      useEffect(() => {
        const request = new AbortController()
        read('description?id=' + encodeURIComponent(skill.id), request.signal)
          .then(data => setDescription(data.description || '暂无简介'))
          .catch(() => { if (!request.signal.aborted) setDescription('简介暂时无法加载') })
        return () => request.abort()
      }, [skill.id])
      return h('li', null,
        h('a', { href: 'https://www.skills.sh/' + skill.id, target: '_blank', rel: 'noreferrer' }, skill.name),
        h('p', null, description),
        h('small', null, skill.source + ' · 安装量 ' + skill.installs.toLocaleString()))
    }

    function SearchPanel() {
      const [query, setQuery] = useState('')
      const [status, setStatus] = useState('idle')
      const [results, setResults] = useState(/** @type {SkillResult[]} */ ([]))
      const current = useRef(/** @type {AbortController | null} */ (null))
      useEffect(() => () => current.current?.abort(), [])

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

      return h('section', { 'aria-label': title },
        h('h2', null, title),
        h('form', { onSubmit: event => { event.preventDefault(); void search() } },
          h('label', null, '搜索技能 ', h('input', { type: 'search', value: query, maxLength: 200,
            onChange: event => setQuery(event.currentTarget.value) })),
          h('button', { type: 'submit', disabled: !query.trim() }, '搜索')),
        h('div', { role: 'status' }, status === 'loading' ? '正在搜索…' :
          status === 'empty' ? '没有找到匹配的技能' : status === 'error' ? '搜索失败，请检查网络后重试。' : ''),
        status === 'error' && h('button', { onClick: search }, '重试'),
        results.length > 0 && h('ul', null, results.map(skill => h(Result, { key: skill.id, skill }))),
        h('a', { href: 'https://www.skills.sh/' }, '浏览 Skills.sh 技能目录'))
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
