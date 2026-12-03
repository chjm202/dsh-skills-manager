interface SettingsSlots {
  inject(name: 'settings.section', register: () => void): void
  register(section: { name: 'settings.section'; id: string; label: string }, render: () => unknown): void
}
interface Window {
  __ModuleLoader__: {
    load(plugin: {
      id: string
      factory(require: (id: 'react') => { createElement(tag: string, props: object | null, ...children: unknown[]): unknown }): {
        inject: string[]
        apply(ctx: { slots: SettingsSlots }): void
      }
    }): void
  }
}
