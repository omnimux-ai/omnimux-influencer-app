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

- **灵感流（`app/(tabs)/index.tsx`）**：全屏沉浸式上下滑爆款趋势与显美动作模板流，支持一键 `拍同款` 自动带入参考视频与模式参数，以及浏览预设分身与多视角定妆图。
- **创作台（`app/(tabs)/create.tsx`）**：
  - **动态视频**：支持 `动作迁移`、`主体替换`、`爆款复刻` 三大模式，涵盖 4–30 秒参考视频导入与时长裁剪、1–10 张参考图片锁脸管理、高美商画面/妆造风格配方选择与 `@参考` 标注。
  - **角色/分身设计**：基于特征分类锁定（`LookLocks`）与风格参考图构建可复用的专属出镜分身或萌宠替身。
- **作品中心（`app/(tabs)/works.tsx`）**：统一管理排队/拆解/生成中异步任务进度、成片预览与系统分享导出、由角色主图一键派生多视角定妆照（`360° 侧颜防崩定妆`）及失败自动退还额度提示。
- **账户与星钻钱包（`app/(tabs)/me.tsx` & `PaywallModal.tsx`）**：支持游客态免登录浏览与草稿暂存、账号授权登录、按次消耗额度计费、余额不足自动拦截与充值后任务无缝续传、成片推送开关。

---

## 2. 目录结构概览

```text
omnimux-influencer-app/
├── app/                        # Expo Router 页面路由
│   ├── _layout.tsx             # 全局根布局、主题与登录/充值弹窗挂载
│   └── (tabs)/                 # 底部四栏导航（灵感 / 创作 / 作品 / 我的）
├── docs/
│   └── market-research-and-brand-positioning.md  # 市场研究、品牌定位与运营白皮书
├── src/
│   ├── assets/                 # 本地内置示例封面、角色与预设媒体映射
│   ├── components/ui/          # 暗房视觉通用 UI 组件（InkButton, BottomSheetModal, PaywallModal 等）
│   ├── config/                 # 环境变量与数据源模式读取
│   ├── domain/influencer/      # 领域模型、计费公式、素材校验、角色特征锁定与单元测试
│   ├── native/                 # 系统分享导入（Share Intake）与视频裁剪原生桥接封装
│   ├── services/               # OmniMux 网关 API 客户端、媒体上传、安全会话与离线 Mock 适配器
│   ├── stores/                 # Zustand 状态管理（workbench-store, auth-store, toast-store）
│   └── theme/                  # 视觉设计 Token（色彩、间距、圆角、触控热区）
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

---

## 4. Mock 演示模式与 Live 网关联调

- **离线演示模式（默认）**：`EXPO_PUBLIC_DATA_MODE=mock` 下无需后端凭据即可完整走通灵感流拍同款、创作提交、异步进度模拟、多视角派生与余额不足模拟充值全流程。
- **真实网关模式（Live）**：在 **「我的」** 页面切换至 `Live 网关`（或在 `.env` 中配置 `EXPO_PUBLIC_DATA_MODE=live` 与 `EXPO_PUBLIC_API_BASE_URL`），通过 RFC 8628 设备授权流程接入 OmniMux 后端网关。
  - Live 模式下创建角色与视频需确保网关已开启 `INFLUENCER_CLI_CREATION_ENABLED=true`。
- **原生扩展构建**：涉及 iOS Share Extension（从抖音/快手等外部分享导入参考视频）与原生视频裁剪的 `expo prebuild`，需本地安装 CocoaPods（`brew install cocoapods`）或通过 EAS Build 构建。

---

