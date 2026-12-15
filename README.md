# 星镜拍（Starmiro）— 女性主播与博主高美商短视频创作客户端

> **工程仓库**：`omnimux-influencer-app`  
> **暂定品牌**：**星镜拍**（英文标识：**Starmiro**）  
> **定位一句话**：专为女性主播与颜值/穿搭女博主打造的 24 小时“零拍摄”高美商出片替身（1 张美照，拍遍全网高定变装与热舞）。

完整的目标人群市场研究、竞品象限分析、品牌标识合规策略、高美商配方体系及前 30 天冷启动运营方案详见：  
👉 **[`docs/market-research-and-brand-positioning.md`](./docs/market-research-and-brand-positioning.md)**

---

## 1. 产品架构与前后端边界

本项目采用**前后端品牌与定位解耦**的架构设计：

- **底层后端网关（OmniMux Gateway）**：复用 OmniMux `/api/influencer/v1/*` 提供的账号额度账本、角色生成与多视角派生、动态视频三大模式（动作迁移 `motion` / 主体替换 `replace` / 爆款复刻 `recreate`）、媒体上传及幂等任务恢复能力。**完全不改变 OmniMux Web / Desktop 端原有的开发者、OPC 与出海团队定位。**
- **独立垂类客户端（星镜拍 App / 小程序）**：基于 React Native（Expo SDK 58 + Expo Router + TypeScript + Zustand）构建，面向女性主播与女性创作者提供彻底去极客化的沉浸式跟拍体验，并在客户端内置**「动作姿态 × 服饰穿搭 × 网感妆容」高美商配方编译层**，解决通用 AI 视频工具“吃妆、骨相走样、服装廉价感、肢体僵硬”的核心痛点。

### 核心功能模块

- **灵感首页（`app/index.tsx`）**：全屏沉浸式上下滑爆款趋势与显美动作模板流，支持一键 `拍同款` 自动带入参考视频与配方参数，以及浏览预设分身与参考模板轮播。
- **爆款复刻与参考导入（`app/remake.tsx`）**：
  - 支持从相册选取本地视频，或在页内通过「导入链接」弹窗经授权确认后导入参考视频，并支持 4–30 秒参考视频时长裁剪、1–10 张参考图片锁脸管理。
  - 基于配方编译层（`src/domain/influencer/remake-recipe.ts`）自动路由至 `动作迁移`、`主体替换` 或 `爆款复刻` 三大模式。
- **我的分身与形象设计（`app/identities.tsx` & `app/identity-studio.tsx`）**：支持 Prompt 描述 + 多生图模型（`GPT Image 2.6` / `Nano Banana 2 Lite` / `Nano Banana 2.1` / `Seedream 5.5` 等）+ 五种输出视图模式（`双图建档`、`单人写真`、`标准三视`、`表情四格`、`全景定妆`），可选采集四视角（`正脸` / `半身` / `全身` / `侧全身`）参考锁脸或直接免费保存四视角实拍形象，也支持在我的形象或爆款复刻中直接从系统相册导入 1–3 张照片建档为本地可复用形象。
- **作品中心（`app/works.tsx`）**：统一管理排队/拆解/生成中异步任务进度、成片预览与系统分享导出、由角色主图一键派生多视角定妆照（`360° 侧颜防崩定妆`）及失败自动退还额度提示。
- **账户与星钻充值（`app/me.tsx`、`app/recharge.tsx` & `PaywallModal.tsx`）**：支持游客态免登录浏览与草稿暂存、账号授权登录、按次消耗额度计费、余额不足自动拦截与充值后任务无缝续传、成片推送开关。

---

## 2. 目录结构概览

```text
omnimux-influencer-app/
├── app/                        # Expo Router 页面路由（平铺 Stack 导航）
│   ├── _layout.tsx             # 全局根布局、分享链接接收与登录/充值弹窗挂载
│   ├── index.tsx               # 灵感首页（全屏爆款模板流）
│   ├── remake.tsx              # 爆款复刻工作台（含授权链接导入、配方选择与任务提交）
│   ├── identities.tsx          # 分身资产列表与管理
│   ├── identity-studio.tsx     # Prompt 多模型形象设计与四视角采集
│   ├── works.tsx               # 作品队列、成片预览与多视角派生
│   ├── me.tsx                  # 账户中心、Mock/Live 数据源切换
│   └── recharge.tsx            # 星钻充值套餐页
├── docs/
│   ├── home-prototype/         # 首页交互原型 HTML
│   └── market-research-and-brand-positioning.md  # 市场研究、品牌定位与运营白皮书
├── src/
│   ├── assets/                 # 本地内置示例封面、角色与预设媒体映射
│   ├── components/ui/          # 暗房视觉通用 UI 组件（InkButton, OverlayHeader, PaywallModal 等）
│   ├── config/                 # 环境变量与数据源模式读取
│   ├── domain/influencer/      # 领域模型、计费公式、配方编译、素材校验与单元测试
│   ├── native/                 # 系统分享导入（Share Intake）与视频裁剪原生桥接封装
│   ├── services/               # OmniMux 网关 API 客户端、媒体上传、安全会话与离线 Mock 适配器
│   ├── stores/                 # Zustand 状态管理（workbench-store, auth-store, toast-store）
│   └── theme/                  # 视觉设计 Token（色彩、间距、圆角、触控热区）
├── AGENTS.md                   # 仓库工程规范与 AI Agent 协作约定
└── app.config.ts               # Expo 应用身份、权限说明与原生插件配置
```

---

## 3. 本地开发与运行验证

### 环境准备

```bash
cp .env.example .env
bun install
```

### 常用命令

- `bun run start`：启动 Expo Metro 开发服务器（按 `i` 启动 iOS 模拟器，`a` 启动 Android，或使用 Expo Go 扫码预览）
- `bun run typecheck`：运行 TypeScript 严格类型检查
- `bun run lint`：运行 ESLint 代码规范检查
- `bun test`：运行 `src/domain/influencer/__tests__` 领域逻辑单元测试
- `bun run export:ios`：验证 iOS 生产环境 Metro 打包构建
- `bun run export:web`：导出生产环境静态 Web/H5 构建产物（`dist/`，可通过 `EXPO_PUBLIC_WEB_ORIGIN` 配置规范域名）

---

## 4. Mock 演示模式与 Live 网关联调

- **离线演示模式（默认）**：`EXPO_PUBLIC_DATA_MODE=mock` 下无需后端凭据即可完整走通灵感流拍同款、创作提交、异步进度模拟、多视角派生与余额不足模拟充值全流程。
- **真实网关模式（Live）**：在 **「我的」** 页面切换至 `Live 网关`（或在 `.env` 中配置 `EXPO_PUBLIC_DATA_MODE=live` 与 `EXPO_PUBLIC_API_BASE_URL`），通过 RFC 8628 设备授权流程接入 OmniMux 后端网关。
  - Live 模式下创建角色与视频需确保网关已开启 `INFLUENCER_CLI_CREATION_ENABLED=true`。
  - 爆款复刻的造型参考与形象设计的模板库读取 Gateway 公共素材目录 `/api/assets/v1/items` 和 App 精选 `/api/assets/v1/collections`。App 固定使用中文目录 `surface=app&market=cn`。素材须明确标记 `cn`，并允许 App 对应的创作用途。跟随原片、自选图片、本人照片和社区灵感沿用各自入口。
  - 选中的公共素材会保留素材 ID、修订号和图片变体。提交前由 `/api/assets/v1/resolve` 核验用途及 `cn` 标记。Live 套装的全部参考图通过同一目录校验后才会出现在套装列表，封面仅供展示。选用套装时解析当前修订和指定变体，保留已锁定的输入。形象设计的快捷选项可用于调整参数，图片参考从公共目录或自选图入口选入。Mock 模式保留包内演示图片。
- **H5 Live 部署**：导出时将 `EXPO_PUBLIC_API_BASE_URL` 设为 H5 站点的公开源，例如 `https://app.omnimux.ai`，并将 `EXPO_PUBLIC_WEB_ORIGIN` 设为同一源。该站点需将 `/api/assets/v1/*`、`/api/reference-templates/*` 和现有账号、上传、创作接口按原路径转发至 Gateway。API 请求保留既有身份验证和授权规则。静态站点需要同时回退客户端路由至 `index.html`，API 路径须优先于该回退。
  - 素材列表、精选和引用解析只要求公共目录可读。生成仍需用户登录，且网关已启用移动端创建和相关模型路由。
  - 环境变量在导出时写入 H5 构建。如果 H5 发布在 `app.omnimux.ai`，沿用示例中的 `omnimux.ai` 会把 API 请求发往另一源。浏览器需要目标源通过适用的跨域检查，尤其是 JSON 请求触发的预检。使用同源转发避免这项部署依赖。
- **原生扩展构建**：涉及 iOS Share Extension（从抖音/快手等外部分享导入参考视频）与原生视频裁剪的 `expo prebuild`，需本地安装 CocoaPods（`brew install cocoapods`）或通过 EAS Build 构建。

---

## 5. 开源协议与社区协作

- **开源许可证**：本项目采用 [`AGPL-3.0`](./LICENSE) 协议开源。
- **参与贡献**：提交改动与本地验证要求见 [`CONTRIBUTING.md`](./CONTRIBUTING.md)。
- **安全漏洞上报**：请勿在公开 Issue 中提交安全问题或凭据，详见 [`SECURITY.md`](./SECURITY.md)。
- **行为准则**：社区协作请遵循 [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md)。

