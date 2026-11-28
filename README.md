# 星辰哈基米 · 赛博监工桌宠 (`antigravity-hakimi`)

✨ A starry anime desktop pet & cyber supervisor for **Antigravity 2.x** — pure-local zero-token quota monitoring, anti-overtime alerts, and meme ban-notice card generator.

星辰哈基米桌面伴侣 + **Antigravity 2.x 纯本地只读额度监控**：无需折腾 OAuth 登录，不消耗任何 LLM Token，桌面角落实时盯盘模型剩余油量与重置倒计时，到点/见底自动亮红牌劝退加班！

---

## 核心特性

### 1. Antigravity 2.x 纯本地实时配额监控（零 Token · 只读）
- **本地 Daemon 发现**：Electron 主进程自动读取本地 `~/.gemini/antigravity/daemon/*.json`（及 `~/.gemini/antigravity-cli/daemon/`、`%LOCALAPPDATA%/Antigravity/daemon/` 或 `ANTIGRAVITY_LS_ADDRESS` 环境变量），直连本地回环 Language Server，**无需启停子进程、无需 OAuth 登录、不注入任何 Prompt**。
- **双窗口配额池追踪**：通过只读 Connect-RPC `RetrieveUserQuotaSummary` 同步官方 4 大限额池，并与 `GetUserStatus` 仅读取订阅等级（如 `Pro` / `Ultra`）：
  - `Gemini · 五小时限额` / `Gemini · 每周限额`
  - `Claude & GPT · 五小时限额` / `Claude & GPT · 每周限额`
- **优雅降级与防抖**：默认每 45 秒轮询（可调 `30~120` 秒）；Antigravity 未运行时自动静默待机为 `AGY 未运行 / 待机中`，临时请求超时或抖动时优先读取本地缓存摘要并保持上一次有效读数，避免误报。

### 2. 桌宠交互联动
- **透明置顶桌面挂件**：支持自由拖拽、左/右屏幕边缘贴边偷看、单击戳一戳 / 连点三次炸毛 / 双击摸摸头粒子互动，支持 `110px–240px` 尺寸调节与音效开关。
- **底部胶囊条 + 悬停毛玻璃卡片**：
  - 点击底部胶囊条可在 **并排显示** / **仅 AGY 额度** / **仅下班倒计时** 三种模式之间一键切换。
  - 鼠标悬停胶囊条浮出迷你毛玻璃卡片，展示各模型池独立进度条、剩余比例、重置倒计时与快捷刷新按钮。
- **血条预警 & 自动变脸**：
  - 🟢 **健康**（高于预警阈值）：正常待机或贴边观察。
  - 🟡 **黄灯预警**（默认低于 `30%`）：状态灯变黄，桌宠探头并弹出切换 Flash 省油提醒气泡。
  - 🔴 **红牌见底**（默认低于 `10%` 或 `0%`）：自动切为掏红牌 `BAN` 立绘，弹出「额度耗尽裁决窗」并展示大字实时重置倒计时。

### 3. 跟随 Antigravity 自动启停
- 支持**控制台开关**（「用量雷达」/「闹钟与语录」Tab 或托盘菜单 `🔗 跟随 AGY 自动启停`）以及独立脚本 [`联动Antigravity自动启停.bat`](联动Antigravity自动启停.bat) 一键启用或关闭。
- 开启后会在 Windows 当前用户登录启动项注册无黑框后台守护脚本（`scripts/run-agy-watcher.vbs` + `scripts/agy-pet-watcher.cjs`）：检测到 Antigravity 启动时自动拉起桌宠，Antigravity 关闭约 9 秒后桌宠自动退出；若在同一会话内手动从托盘退出桌宠，不会重复强行拉起。

### 4. 三合一磨砂控制台
- **📡 用量雷达**：4 池 SVG 环形图实时监控、手动刷新、黄/红灯预警阈值滑块、轮询间隔设置，以及网页调试模式下的 4 状态模拟器（`健康 78%` / `预警 22%` / `见底 0%` / `未运行`）。
- **🏷️ 整活工坊**：基于 Canvas 实时签发可一键复制发群或导出 PNG 的整活卡片，内置 4 套模板：
  - `永久封禁通知单`
  - `AGY 强制休假单`（可从用量雷达 / 裁决窗一键带入当前耗尽模型池与重置倒计时生成）
  - `特赦免封金牌`
  - `准点跑路通行证`
- **⏰ 闹钟与语录**：每日下班倒计时、防加班强制劝退弹窗（含躲避鼠标的「再写 5 分钟」按钮）、《蛊真人》尊者箴言 / 邪恶哈基米毒舌 / 自定义私货语录池。

---

## 快速开始

### 环境要求
- Node.js 18+
- Windows（支持一键常驻系统托盘）或具备 Electron 运行环境的桌面系统

### 安装与启动

```bash
# 1. 安装依赖
npm install

# 2. 构建并启动 Electron 桌面桌宠
npm run desktop
```

在 Windows 下也可以直接双击根目录脚本启动：

```bat
启动星辰哈基米桌宠.bat
```

如需设置「跟随 Antigravity 启动自动开启、关闭自动退出」，可双击或在终端运行：

```bat
联动Antigravity自动启停.bat
:: 或直接传参：--enable / --disable / --status
```

### 网页调试模式与本地单测

```bash
# 启动 Vite 网页调试台（内置自由舞台、角落挂件预览及模拟额度状态切换）
npm run dev

# 仅构建前端资源
npm run build

# 运行 agyMonitor 单元测试（使用临时模拟文件与本地 mock HTTP 服务，不探测宿主机真实进程）
node scripts/test-agy-monitor.mjs
```

---

## 项目结构

```text
├── electron/
│   ├── agyMonitor.cjs          # Antigravity 2.x 本地 Daemon 发现与只读配额监控模块
│   ├── main.cjs                # Electron 主进程、多窗口管理、系统托盘与 IPC 广播
│   └── preload.cjs             # 安全隔离的 window.desktopPet 桥接 API
├── src/
│   ├── components/
│   │   ├── CyberPet.tsx        # 桌宠立绘动画、拖拽、边缘贴靠与粒子系统
│   │   ├── DesktopPetView.tsx  # 桌面悬浮宠视图、底部胶囊与悬停联动
│   │   ├── AgyMiniPopover.tsx  # 悬停迷你毛玻璃配额进度条卡片
│   │   ├── UsageRadarPanel.tsx # 控制台「用量雷达」Tab
│   │   ├── StampWorkshopModal.tsx # 控制台「整活工坊」Tab
│   │   ├── SettingsPanel.tsx   # 控制台「闹钟与语录」Tab
│   │   ├── OvertimeBanModal.tsx# 防加班 / 额度耗尽裁决弹窗
│   │   └── ...
│   ├── hooks/
│   │   ├── useAgyUsage.ts      # AGY 配额 IPC 订阅、倒计时与网页模拟状态
│   │   ├── useOvertimeAlarm.ts # 下班倒计时与闹钟状态机
│   │   └── useSupervisorStore.ts # localStorage + Electron 多窗口配置同步
│   ├── data/quotes.ts          # 语录池与预警/休假文案生成
│   ├── utils/cardCanvas.ts     # 整活卡片 Canvas 印章渲染
│   └── App.tsx                 # 多模式路由（desktop-pet / desktop-panel / desktop-alarm / Web 调试台）
├── scripts/
│   ├── test-agy-monitor.mjs    # 本地只读监控模块单元测试
│   └── ...
├── public/sprites/             # 桌宠状态与贴边偷看 PNG 素材
└── 启动星辰哈基米桌宠.bat      # Windows 一键构建与启动脚本
```

---

## 安全与只读约束

1. **严格只读**：主进程仅向本地回环地址（`127.0.0.1` / `::1`）调用只读查询 RPC（`RetrieveUserQuotaSummary` 及仅提取套餐名的 `GetUserStatus`），绝不注入 Prompt 或执行任何修改操作。
2. **局部 TLS 放行**：本地 Language Server 的 HTTPS 端点使用自签名证书时，仅通过专用的 `https.Agent({ rejectUnauthorized: false })` 作用于本地回环请求，**绝不**修改全局 `NODE_TLS_REJECT_UNAUTHORIZED`。
3. **凭据隔离**：本地 `csrfToken` 仅保留在 Electron 主进程内存中用于本地鉴权，不会暴露到渲染进程状态快照、日志或诊断文本中。
