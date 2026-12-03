# DSH 技能管理插件

在 DSH WebUI 的设置中打开「技能管理」，按关键词搜索 Skills.sh 技能。

## 安装

本插件已在 Node.js 24.12、DSH 0.2.2-rc.5 和 pnpm 11.25 上验证。请在运行插件安装命令的同一终端检查 `dsh --version` 和 `pnpm --version`。如果缺少命令，先安装 Node.js，再运行 `npm install -g @deepseek-ai/dsh@0.2.2-rc.5 pnpm@11.25.0`，并确保 npm 的全局命令目录在 PATH 中。

```sh
dsh plugin --profile web add github:chjm202/dsh-skills-manager
```

安装后运行 `dsh web`，首次启动可能需要等待；终端显示本地网址后，在浏览器打开账号菜单 → 设置，选择「技能管理」。输入关键词后点击「搜索」。结果展示技能名称、来源、安装量和详情链接，简介随后加载。搜索失败时可点击「重试」。

## 本地验证

```sh
npm ci
npm run typecheck
npm test
npm run build
```

构建命令生成可分发的 npm 压缩包。浏览器端使用 DSH 提供的 React 和 settings.section 扩展接口。
