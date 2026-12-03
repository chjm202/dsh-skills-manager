# DSH 技能管理插件

在 DSH WebUI 的设置中打开「技能管理」，进入 Skills.sh 技能目录。

## 安装

```sh
dsh plugin --profile web add github:chjm202/dsh-skills-manager
```

安装后运行 `dsh web`，打开设置，在插件设置中选择「技能管理」。本阶段提供设置入口和 Skills.sh 目录链接。

## 本地验证

```sh
npm ci
npm run typecheck
npm test
npm run build
```

构建命令生成可分发的 npm 压缩包。浏览器端使用 DSH 提供的 React 和 settings.section 扩展接口。
