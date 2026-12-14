# Antigravity Web 中文汉化插件

专为 **Google Antigravity 网页版**（`https://antigravity.google.com`）打造的 Chrome / Edge Manifest V3 实时中文汉化扩展。

## 核心特性

- **高覆盖率双源词库**：合并 [qqxpee/antigravity2-cn](https://github.com/qqxpee/antigravity2-cn) 与 [antigravity-cn-community/Antigravity-Chinese-Localization](https://github.com/antigravity-cn-community/Antigravity-Chinese-Localization)（均为 MIT 协议）的 8,000+ 条词库，并补充网页版特有文案（云端环境、远程会话、项目资源、浏览器预览等）。
- **桌面端同级动态规则**：完整支持配额/额度倒计时（`5-hour limit`、`Resets in ...`、`85% left`）、权限审批弹窗（`Yes, save rule for ...`、`Yes, and always allow ...`）、多智能体/Swarm 状态、工具调用分组标签（`Arguments:`、`Tool Output:`）、欢迎问候语与导出进度等动态文案。
- **严格内容隔离**：自动跳过代码块（`<pre>`、`<code>`、Monaco/CodeMirror 编辑器、终端）、输入框（`contenteditable` / `<textarea>`）、AI 思考正文与对话 Markdown 正文，只翻译 UI 界面与操作按钮，绝不误改代码和对话内容。
- **免刷新三语热切换**：弹窗内一键切换 **简体中文 / 繁體中文 / English**，以及切换是否保留 `"Antigravity"` 英文品牌名，无需刷新页面。
- **低开销实时响应**：基于 `MutationObserver` + `requestAnimationFrame` 批处理，无轮询定时器，在流式输出场景下保持极低 CPU 占用。

## 安装方法

### 方式一：iPad / 手机 / 桌面油猴脚本（Stay / Userscripts / Tampermonkey）

直接复制或打开以下脚本直装链接，导入 **Stay 移动版**、**Userscripts** 或 **Tampermonkey** 即可，打开 `https://antigravity.google.com` 自动原生汉化，无需点击按钮：

- **直装链接**：`https://raw.githubusercontent.com/MilkorCoke/antigravity-web-zh-cn/main/dist/antigravity-web-zh-cn.user.js`

### 方式二：电脑端 Chrome / Edge 扩展（Manifest V3）

1. 打开浏览器的扩展管理页面：
   - Chrome：地址栏输入 `chrome://extensions/`
   - Edge：地址栏输入 `edge://extensions/`
2. 打开右上角的 **开发者模式（Developer mode）**。
3. 点击 **加载已解压的扩展程序（Load unpacked）**，选择本项目根目录 `antigravity-web-zh-cn`。
4. 打开或刷新 `https://antigravity.google.com`，点击浏览器右上角插件图标即可切换语言或开关汉化。

## 更新词库与本地测试

```bash
# 重新合并上游双源词库与网页版补充词库
npm run build:dict

# 重新生成扩展图标
npm run build:icons

# 运行引擎单元测试
npm test
```

## 开源协议与致谢

本项目采用 [MIT License](./LICENSE) 开源。基础中文字典合并自以下 MIT 开源项目：
- [qqxpee/antigravity2-cn](https://github.com/qqxpee/antigravity2-cn)（Copyright (c) 2026 qqxpee）
- [antigravity-cn-community/Antigravity-Chinese-Localization](https://github.com/antigravity-cn-community/Antigravity-Chinese-Localization)（Copyright (c) 2026 aabbWei & contributors）
