interface SkillResult { id: string; name: string; source: string; installs: number }
interface SearchHost {
  effect(setup: () => () => void): void
  connection: { requestRejection(req: import('node:http').IncomingMessage): number | undefined }
  webServer: { register(route: { kind: 'exact'; path: string; handler(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse): Promise<void> }): () => void }
}
interface SettingsSlots {
  inject(name: 'settings.section', register: () => void): void
  register(section: { name: 'settings.section'; id: string; label: string }, render: () => unknown): void
}
interface Window {
  __ModuleLoader__: {
    load(plugin: {
      id: string
      factory(require: (id: 'react') => typeof import('react')): {
        inject: string[]
        apply(ctx: { slots: SettingsSlots }): void
      }
    }): void
  }
}
interface SkillBundle { hash: string; files: {path: string; contents: string}[] }
interface InstalledSkill { instanceId?: string; originalName?: string; version: number; source: string; name: string; invocation: string; hash: string }
