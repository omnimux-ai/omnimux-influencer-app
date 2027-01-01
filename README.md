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
- **独立垂类客户端（星镜拍 App / 小程序）**：基于 React Native（Expo SDK 58 + Expo Router + TypeScript + Zustand）构建，面向女性主播与女性创作者提供彻底去极客化的沉浸式跟拍体验，并在客户端内置**「动作姿态 × 服饰穿搭 × 网感妆容」高美商配方编译层**，解决通用 AI 视频工具“吃妆、骨相走样、服装廉价感、肢体僵硬”的核心痛点。客户端的全部产品设计、内置模板、造型预设与界面文案均为**纯女性专属**（不含男性方案、性别切换及动物替身角色），在协议层与底层通用型 OmniMux Gateway 解耦。

### 核心功能模块

- **灵感首页（`app/index.tsx`）**：全屏沉浸式上下滑爆款趋势与显美动作模板流，支持一键 `拍同款` 自动带入参考视频与配方参数，以及浏览参考模板轮播。
- **爆款复刻与参考导入（`app/remake.tsx`）**：
  - 支持从相册选取本地视频，或在页内通过「导入链接」弹窗经授权确认后导入参考视频，并支持 4–30 秒参考视频时长裁剪、1–10 张参考图片锁脸管理。
  - 基于配方编译层（`src/domain/influencer/remake-recipe.ts`）自动路由至 `动作迁移`、`主体替换` 或 `爆款复刻` 三大模式。
- **我的形象与形象设计（`app/identities.tsx` & `app/identity-studio.tsx`）**：`app/identities.tsx` 统一管理女性单图与 `3:2` 多视图形象（自适应横竖排布、重命名、历史 `360°` 只读切换与一键带入妆造/复刻），老版本持久化的历史模组会在读取时自动无损迁移为标准形象；`app/identity-studio.tsx` 在「确认生成清单」提供 `单视图`（默认）/ `三视图` / `六视图` 三选一输出开关，支持素颜原片零妆造直出横向 `3:2` 三格或 3×2 六格中灰无影棚母版，也可叠加任意套装或妆发服饰（三视图与六视图模式均自动锁定 `3:2`、过滤场景/姿势/风格/饰品/道具/动物并严格去除配饰）。内置面向短视频与图文创作五大场景（`开播预热` / `图文封面` / `氛围大片` / `穿搭测款` / `形象肖像`）的 16 套女性高美商造型配方与 10 大细化妆造维度（含 32 款女性发型分组快选、本地粘土身形预览与 60 件女性向影棚道具库）；系统预设与底部系统选项全部以结构化提示词片段与身份肤质保真约束下发，不再附带系统参考图，同时完整保留单槽位「自传图（相册导入）」及「AI 修图」自定义参考图；也支持在我的形象或动作复刻中直接从系统相册导入 1–3 张照片建档为本地可复用形象。
- **超清视频与超清图片（`app/upscale-video.tsx` & `app/upscale-image.tsx`）**：首页「热门工具」支持直接进入或从作品预览一键带入已有成片（`source_task_id` 免重传），对接 `/api/influencer/v1/upscales` 与 `/api/influencer/v1/options` 动态能力门控及工作台费率 `billing_quote`（随服务端 `availability.image_upscale` / `video_upscale` 开关自动解锁，支持 `volc-video-upscale-gen` / `standard` / `fast` 与 `volc-image-upscale`，重聚焦时自动刷新未开启状态并按真实费率展示星钻估算）。
- **作品中心（`app/works.tsx`）**：已完成生成的作品（成片视频、封面、形象与定妆图、超清结果）会自动按账号隔离缓存至本机并在重启或弱网/离线时随时点击播放；同时支持通过授权链接或系统相册导入素材并在本机保存展示，统一管理排队/拆解/生成中异步任务进度、成片预览与系统分享导出、历史 `360°` 定妆图只读切换及失败自动退还额度提示。
- **账户与会员订阅（`app/me.tsx`、`app/about.tsx`、`app/recharge.tsx`、`PaywallModal.tsx` & `FreeMultiviewGuideSheet.tsx`）**：支持游客态免登录浏览与草稿暂存、账号授权登录、新用户首张 2K 多视角定妆图免费引导（登录后且无非演示形象时于首页提示，失败自动退回），以及基于 Apple StoreKit 2 本地原生模块（`modules/starmiro-storekit`）的连续包周/包季/包年会员订阅与永久有效星钻加油包（`app/recharge.tsx` 合并展示总可用星钻与订阅/永久明细，余额不足由 `PaywallModal.tsx` 内购直通与「恢复购买」闭环，对接 `/api/influencer/v1/billing/*` 并展示会员每日 1K 免费换装与图片超清权益角标）；同时支持启动及回前台静默自动检查公开版本清单（`public/version.json`，支持 `EXPO_PUBLIC_UPDATE_CHECK_URL` 覆盖与 `minVersion`/`minBuildNumber`/`force` 强更门禁；iOS 更新链接支持 `https://` 与白名单 `itms-beta://`，并对 TestFlight / App Store 链接优先走系统 `Linking.openURL` 以直接唤起 Universal Link 或 TestFlight App），发现新版时弹出 `AppUpdateModal`（可选版本支持「稍后提醒」与「忽略此版本」，「我的」和「关于」同步展示玫瑰粉红点）并可在「关于」页随时手动重检与更新。

---

## 2. 目录结构概览

国内版开发参考：[单条成片直达抖音发布页与官方链接索引](./docs/douyin-direct-publish.md)（调研，尚未接入）及[项目 Skill](./.agents/skills/douyin-direct-publish/SKILL.md)。

```text
omnimux-influencer-app/
├── app/                        # Expo Router 页面路由（平铺 Stack 导航）
│   ├── _layout.tsx             # 全局根布局、分享链接接收与登录/充值/升级弹窗挂载
│   ├── index.tsx               # 灵感首页（全屏爆款模板流）
│   ├── remake.tsx              # 爆款复刻工作台（含授权链接导入、配方选择与任务提交）
│   ├── identities.tsx          # 个人形象列表
│   ├── identity-studio.tsx     # 形象设计工作台（真人妆造 / 单视图、三视图与六视图三选一）
│   ├── upscale-video.tsx       # 超清视频修复工作台
│   ├── upscale-image.tsx       # 超清图片修复工作台
│   ├── works.tsx               # 作品队列、链接/相册本地导入、成片预览与多视角派生
│   ├── me.tsx                  # 账户中心、Mock/Live 数据源切换
│   ├── about.tsx                 # 关于页（产品描述、版本号与更新检查）
│   └── recharge.tsx            # 会员订阅与星钻加油页（StoreKit 2 内购与余额明细）
├── modules/
│   └── starmiro-storekit/      # Swift StoreKit 2 本地 Expo 模块（商品查询、内购、恢复购买与交易监听）
├── docs/
│   ├── architecture.md         # 路由、原生模块、领域/服务清单与高频改动影响矩阵
│   ├── engineering-workflows.md # 救援分诊、iOS Simulator/Metro 隔离与 PR 合并运维手册
│   ├── home-prototype/         # 首页交互原型 HTML
│   └── market-research-and-brand-positioning.md  # 市场研究、品牌定位与运营白皮书
├── src/
│   ├── assets/                 # 本地内置示例封面、角色与预设媒体映射
│   ├── components/billing/     # 会员订阅与加油包选择组件（SubscriptionPaywallSheet）
│   ├── components/onboarding/  # 新用户首张 2K 多视角免费引导弹窗（FreeMultiviewGuideSheet）
│   ├── components/ui/          # 暗房视觉通用 UI 组件（InkButton, OverlayHeader, PaywallModal, AppUpdateModal 等）
│   ├── config/                 # 环境变量、数据源模式与协议/隐私链接读取
│   ├── domain/influencer/      # 领域模型、计费公式、App 订阅权益规则（app-billing.ts）、配方编译、素材校验与单元测试
│   ├── native/                 # 系统分享导入（Share Intake）与视频裁剪原生桥接封装
│   ├── services/               # OmniMux 网关 API 客户端、媒体上传、安全会话与离线 Mock 适配器
│   ├── stores/                 # Zustand 状态管理（workbench-store, auth-store, app-update-store, toast-store）
│   └── theme/                  # 视觉设计 Token（色彩、间距、圆角、触控热区）
├── AGENTS.md                   # 仓库工程规范与 AI Agent 协作约定
├── DESIGN.md                   # 品牌视觉与全端 UI 设计规范（方向 A 高定影棚暗房单一真源）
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

### 双版本构建（国内版 `cn` / 海外版 `global`）

同一代码仓库通过 `EXPO_PUBLIC_APP_EDITION` 构建两个独立版本（均严格面向女性创作者）：

- **国内版（星镜拍，`cn` 默认）**：包名 `app.xingjingpai`，深链 `xingjingpai://`，iOS `buildNumber = 44`，默认中文锁定，支持手机号验证码、微信与苹果登录，使用 `public/version.json` 与人民币档位。
  ```bash
  EXPO_PUBLIC_APP_EDITION=cn EXPO_PUBLIC_DATA_MODE=live bun run export:ios
  EXPO_PUBLIC_APP_EDITION=cn EXPO_PUBLIC_DATA_MODE=live EXPO_PUBLIC_API_BASE_URL=https://omnimux.ai EXPO_PUBLIC_WEB_ORIGIN=https://app.omnimux.ai bun run export:web && bun run check:export
  ```
- **海外版（Starmiro，`global`）**：包名 `com.starmiro.app`（可用 `EXPO_PUBLIC_IOS_BUNDLE_ID` 覆盖），深链 `starmiro://`，iOS `buildNumber = 1`，默认英文并支持在「我的 -> Language」切换中英，支持 Apple 登录、Google 登录（PKCE）与邮箱 6 位验证码登录，使用 `public/version-global.json`、美元 StoreKit 2 档位（`Gems`）、内容举报弹窗与肖像授权确认弹窗。
  ```bash
  EXPO_PUBLIC_APP_EDITION=global EXPO_PUBLIC_DATA_MODE=live bun run export:ios
  EXPO_PUBLIC_APP_EDITION=global EXPO_PUBLIC_DATA_MODE=live EXPO_PUBLIC_API_BASE_URL=https://omnimux.ai EXPO_PUBLIC_WEB_ORIGIN=https://starmiro.omnimux.ai EXPO_PUBLIC_PUBLIC_ASSET_MARKET=cn bun run export:web && bun run check:export
  ```
- **海外落地页与合规站点（`landing/`）**：零构建静态 HTML，目标部署至 `https://starmiro.omnimux.ai`（含首页、隐私政策、服务条款、支持页、账号注销说明与 `.well-known/apple-app-site-association`）。

#### 已交付客户端能力与外部上线前置条件

- **已交付客户端代码**：双版本配置与独立构建号、中英双语全路由/组件/状态层与纯英文显示标签映射、静态中文泄露防线、Apple + Google PKCE + 邮箱验证码登录界面与状态流、美元 StoreKit 2 目录、内容举报与肖像授权弹层、仅限官方商店域名的更新链接校验、海外落地页静态文件。
- **需在外部平台与服务端完成的上线前置条件**：
  1. App Store Connect 新建海外版独立应用（排除中国大陆）、配置 `com.starmiro.app.*` 订阅与加油包商品及 Server Notifications V2 回调。
  2. 在 `landing/.well-known/apple-app-site-association` 中填入正式 Apple Team ID，并将 `landing/` 部署至 `https://starmiro.omnimux.ai`。
  3. 网关侧放行海外包 Apple `aud`、启用 Google 与邮箱验证码登录、开放 `market=global` 目录（当前客户端默认 `cn` 双语目录兜底）以及接入 `/api/influencer/v1/reports` 举报接收接口。
  4. 准备 App Review 演示账号与多尺寸商店截图。

---

## 4. Mock 演示模式与 Live 网关联调

- **离线演示模式（默认）**：`EXPO_PUBLIC_DATA_MODE=mock` 下无需后端凭据即可完整走通灵感流拍同款、创作提交、异步进度模拟、多视角派生与余额不足模拟充值全流程。
- **真实网关模式（Live）**：在 **「我的」** 页面切换至 `Live 网关`（或在 `.env` 中配置 `EXPO_PUBLIC_DATA_MODE=live` 与 `EXPO_PUBLIC_API_BASE_URL`），通过 RFC 8628 设备授权流程接入 OmniMux 后端网关。
  - 星镜拍原生 App 与 H5 的首页「爆款模板」和「爆款复刻」视频列表共用 `/api/influencer/explore?surface=app`，按同一份清单展示分类和视频。
  - Live 模式下创建角色与视频需确保网关已开启 `INFLUENCER_CLI_CREATION_ENABLED=true`。
  - 动作复刻（`app/remake.tsx`）的造型参考读取 Gateway 公共素材目录 `/api/assets/v1/items` 和 App 精选 `/api/assets/v1/collections`（固定使用中文目录 `surface=app&market=cn`，素材须明确标记 `cn` 并允许 App 对应的创作用途）。
  - 两者在生成提交时的引用边界如下：
    - **动作复刻（`app/remake.tsx`）**：底部 4 维（服装、发型、配饰、场景）选中的公共素材卡片在提交前通过 `/api/assets/v1/resolve` 解析为 CDN URL，与手动添加的相册图、截帧图和提取结果图一并进入 `image_urls` 与 `image_tags`，并在 `prompt` 中仅以简洁 `@图片N` 指代（避免脏标题或泛化标签干扰实图）；仅在未绑定参考图时才回退为预设文本提示词。Mock 模式下带本地 `asset` 的预设同样进入参考计划。
    - **形象设计 / 真人妆造（`StylingWorkbench`）**：16 套系统预设与底部 10 大系统造型维度均只作为 **Prompt 预设**（系统预设封面、本地「身形」粘土与「道具」单品图仅作视觉预览，请求仅携带 `selection` 与编译后的提示词片段，`references` 保持为空）；仅创作者主动通过「自传图（相册导入）」或「AI 修图」导入的本人自定义参考图会随槽位防污染约束一同上传至 `references[]`。
  - 普通素材按每次打开时生成的 `shuffle_seed` 浏览，后续页面沿用同一目录版本和种子。搜索和精选使用目录原有顺序。随机展示依赖 Gateway 的 `shuffle_seed` 支持。
  - 素材列表、精选和引用解析只要求公共目录可读；生成仍需用户登录，且网关已启用移动端创建和相关模型路由。
- **H5 Live 部署与自动发布**：
  - **PR 导出门禁（[`.github/workflows/ci.yml`](./.github/workflows/ci.yml)）**：每次 PR 都会运行 `bun run export:web`（`EXPO_PUBLIC_DATA_MODE=live`），校验 `dist/index.html` 与 SPA 回退配置 `dist/_redirects` 生成正常。
  - **合入 `main` 自动发布（[`.github/workflows/deploy-h5.yml`](./.github/workflows/deploy-h5.yml)）**：推送至 `main`（或手动触发 `workflow_dispatch`）时自动执行 `bun run export:web` 并通过 `wrangler pages deploy` 发布至 Cloudflare Pages（默认项目 `starmiro-h5`），发布后自动校验 `/` 与 `/remake` 返回 HTTP 200。
  - **所需 GitHub Actions Secrets / Variables**：在仓库 `Settings -> Secrets and variables -> Actions` 配置 Secrets `CLOUDFLARE_API_TOKEN`（需授予 `Account -> Cloudflare Pages -> Edit` 权限）与 `CLOUDFLARE_ACCOUNT_ID`；可选 Variables 覆盖默认目标：`CLOUDFLARE_PAGES_PROJECT`（默认 `starmiro-h5`）、`H5_API_BASE_URL`（默认 `https://omnimux.ai`）、`H5_WEB_ORIGIN`（默认 `https://app.omnimux.ai`）、`IOS_UPDATE_URL`（可选，部署时校验并注入公开 `dist/version.json` 的 `ios.updateUrl`，支持 `https://` 或白名单 `itms-beta://`）与 `ANDROID_UPDATE_URL`（可选，部署时校验并注入公开 `dist/version.json` 的 `android.updateUrl`，仅支持 `https://`）。
  - **海外落地页与更新清单自动发布（[`.github/workflows/deploy-landing.yml`](./.github/workflows/deploy-landing.yml)）**：推送 `landing/**`、`public/version-global.json` 或工作流本身至 `main` 时自动部署至 Cloudflare Pages（默认项目 `starmiro-landing`），注入 `APPLE_TEAM_ID` 至 AASA，并通过共用脚本 [`scripts/ops/inject-manifest-update-urls.mjs`](./scripts/ops/inject-manifest-update-urls.mjs) 按海外白名单校验注入可选 Variables/Secrets：`GLOBAL_IOS_UPDATE_URL`（仅限 Apple TestFlight / App Store 的 `https://` 域名或白名单 `itms-beta://`）与 `GLOBAL_ANDROID_UPDATE_URL`（仅限 `https://play.google.com/...`）。
  - **跨域与同源转发说明**：环境变量在导出阶段写入静态包。默认静态 Pages 站点 `https://app.omnimux.ai` 跨源调用 `https://omnimux.ai` 时，依赖 Gateway / Cloudflare 为 `https://app.omnimux.ai` 配置 CORS（含 `OPTIONS` 预检与 `Authorization` 请求头放行）及 R2 存储桶 `PUT` CORS。若选择同源网关代理部署，则将 `EXPO_PUBLIC_API_BASE_URL` 与 `EXPO_PUBLIC_WEB_ORIGIN` 设为同一公开源，并将 `/api/assets/v1/*`、`/api/reference-templates/*` 与既有账号、上传、创作接口优先于 `index.html` 回退转发至 Gateway。
- **原生扩展构建**：涉及 iOS Share Extension（从抖音/快手等外部分享导入参考视频）与原生视频裁剪的 `expo prebuild`，需本地安装 CocoaPods（`brew install cocoapods`）或通过 EAS Build 构建。

---

## 5. 开源协议与社区协作

- **开源许可证**：本项目采用 [`AGPL-3.0`](./LICENSE) 协议开源。
- **参与贡献**：提交改动与本地验证要求见 [`CONTRIBUTING.md`](./CONTRIBUTING.md)。
- **安全漏洞上报**：请勿在公开 Issue 中提交安全问题或凭据，详见 [`SECURITY.md`](./SECURITY.md)。
- **行为准则**：社区协作请遵循 [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md)。

