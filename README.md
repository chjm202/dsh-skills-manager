# DSH 技能管理插件

在 DSH WebUI 的设置中打开「技能管理」，按关键词搜索 Skills.sh 技能。

[开发总览](https://github.com/chjm202/dsh-skills-manager/issues/6) 记录了各阶段的开发进度、关键技术决定和验收结果。

## 安装

本插件已在 Node.js 24.12、DSH 0.2.2-rc.5 和 pnpm 11.25 上验证。请在运行插件安装命令的同一终端检查 `dsh --version` 和 `pnpm --version`。如果缺少命令，先安装 Node.js，再运行 `npm install -g @deepseek-ai/dsh@0.2.2-rc.5 pnpm@11.25.0`，并确保 npm 的全局命令目录在 PATH 中。

```sh
dsh plugin --profile web add github:chjm202/dsh-skills-manager
```

安装后运行 `dsh web`，首次启动可能需要等待；终端显示本地网址后，在浏览器打开账号菜单 → 设置，选择「技能管理」。点击「搜索技能」，输入关键词后点击「搜索」。搜索页左上角的「返回技能管理」可回到本机列表。结果展示技能名称、来源、安装量和详情链接，简介随后加载。搜索失败时可点击「重试」。

## 功能演示

[观看或下载 3 分 55 秒的中文无声字幕演示](https://github.com/chjm202/dsh-skills-manager/releases/tag/exam-demo-v1) · [逐项验收记录](docs/acceptance.md)

## 本地验证

```sh
npm ci
npm run typecheck
npm test
npm run build
```

构建命令生成可分发的 npm 压缩包。浏览器端使用 DSH 提供的 React 和 settings.section 扩展接口。

## 安装与查看本机技能

在搜索结果点击「安装」。插件从 Skills.sh 下载文件包，安装到 DSH 的用户技能目录；设置页的「本机技能」列出插件管理的副本、来源与调用名。同名时可修改建议名称并确认，也可取消。再次安装同一来源时可检查更新或另存为副本。DSH 调用名使用小写字母、数字和连字符，例如显示名 report (1) 对应 report-1。

在「本机技能」中点击「检查更新」。检测到新版本后，选择「确认更新」替换该副本的文件，或选择「取消」。更新保留本地名称和 DSH 调用名；同一来源的其他副本需分别更新。

在「本机技能」中选择「重命名」可修改显示名，原有 DSH 调用名和更新来源继续有效。「卸载」会先显示要删除的副本；确认后移除该副本及其目录内的本地文件，取消则保留。
