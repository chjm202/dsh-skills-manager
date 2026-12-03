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
        h('footer', null, h('span', null, skill.source), h('span', null, '安装量 ' + skill.installs.toLocaleString())))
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

      return h('section', { 'aria-label': title, className: 'dsh-skill-search' },
        h('style', null, styles),
        h('header', null, h('h2', null, title),
          h('a', { href: 'https://www.skills.sh/', target: '_blank', rel: 'noreferrer' }, 'Skills.sh 目录 ↗')),
        h('form', { onSubmit: event => { event.preventDefault(); void search() } },
          h('input', { type: 'search', 'aria-label': '搜索技能', placeholder: '按关键词搜索技能', value: query, maxLength: 200,
            onChange: event => setQuery(event.currentTarget.value) }),
          h('button', { type: 'submit', disabled: !query.trim() }, '搜索')),
        h('div', { role: 'status' }, status === 'loading' ? '正在搜索…' :
          status === 'empty' ? '没有找到匹配的技能' : status === 'error' ? '搜索失败，请检查网络后重试。' : ''),
        status === 'error' && h('button', { onClick: search }, '重试'),
        results.length > 0 && h('ul', null, results.map(skill => h(Result, { key: skill.id, skill }))))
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
