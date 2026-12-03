window.__ModuleLoader__.load({
  id: 'dsh-skills-manager',
  factory(loadModule) {
    const React = loadModule('react')
    const title = '技能管理'

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'dsh-skills-manager',
          label: title,
        }, () => React.createElement('section', { 'aria-label': title },
          React.createElement('h2', null, title),
          React.createElement('a', { href: 'https://www.skills.sh/' }, '浏览 Skills.sh 技能目录'),
        )))
      },
    }
  },
})
