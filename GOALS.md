# Project Goals

How success is measured for `omnimux-influencer-app` (Starmiro / 星镜拍), overall and per subsystem. Every goal has a metric, a measured baseline, a target, a guardrail, and a reproducible method. Ordering = priority when goals conflict. Humans approve changes to project-level goals; companion tradeoff rules live in [`PRINCIPLES.md`](./PRINCIPLES.md).

## Project goals

### G1 — 核心创作与付费链路零契约漂移、零静默降级

- **Metric:** 核心领域与契约回归测试通过率（覆盖模型锁定、计价与 StoreKit 2、云端媒体过期探活、原子存储与登录容错）及静态契约违例数
- **Baseline:** 742/742 用例通过（98 个测试文件，30,423 个断言，耗时 2.54s），0 条契约静态违例（measured 2026-12-30）
- **Target:** 长期标准（Standard）：每次合入保持 100% 通过且 0 静态违例，并要求每个 `fix` 改动附带对应回归用例
- **Guardrail:** 禁止通过弱化断言、新增豁免或跳过测试换通过；全量单测耗时保持 `<= 10s`
- **Method:** `bun run check`

### G2 — 国内外双端（星镜拍 / Starmiro）零串味、零合规阻塞发版

- **Metric:** 双端配置隔离校验报错数、中英词条漂移数、海外界面未授权中文泄露数与安全扫描泄露数
- **Baseline:** 双端配置校验 0 错（`cnBuild=54`，`globalBuild=8`，4 套发布配置，AASA 保持占位符），中英词条 1,120/1,120 精确齐平，海外中文泄露 0 处，仓库卫生与密钥扫描 0 泄露（measured 2026-12-30）
- **Target:** 长期标准（Standard）：至 v1.0 双端 App Store 正式上架及后续版本持续保持四项违例均为 0
- **Guardrail:** 双端隔离调整不得破坏任一版本的 iOS Live 导出检查（`bun run check:export:ios:cn` 与 `bun run check:export:ios:global` 均须退出码 0），且国内版长期保持纯女性素材零污染
- **Method:** `bun run check:editions && bun run check:hygiene && bun run check:versions && bun test src/domain/influencer/__tests__/design-system-invariants.test.ts && gitleaks detect --no-git --source . --config .gitleaks.toml --redact --no-banner`

### G3 — 视觉主体零瑕疵与 iOS 原生无干扰体验

- **Metric:** 全仓设计系统与交互 AST 静态不变量通过率及硬编码色值豁免数
- **Baseline:** 19/19 条全仓 AST 视觉与交互不变量通过（7,872 个断言，耗时 1.01s，0 违例；`#hex` 豁免锁死 1 处）（measured 2026-12-30）
- **Target:** 长期标准（Standard）：保持 100% 通过、0 新增硬编码色值豁免，且所有涉及 UI 渲染的改动合入前均经独立工作树 iOS 模拟器实机目视验收
- **Guardrail:** 新增视觉规则必须沉淀为通用 AST 静态不变量而非脆弱的单组件文本快照，且禁止扩大白名单绕过视觉缺陷
- **Method:** `bun test src/domain/influencer/__tests__/design-system-invariants.test.ts`

### G4 — 端侧轻量安装包与低开销快响应工作台

- **Metric:** 仓内随包静态资产目录 `assets/` 总字节数（含固定基础属性压缩缩略图目录体积）与核心工作台模块分解健康度
- **Baseline:** `assets/` 共 320 个文件总计 4.46 MiB（`4,672,830 B`，其中 `assets/starmiro` 2.11 MiB、`assets/influencer` 0.70 MiB、固定属性缩略图 `assets/character-design` 0.63 MiB 与 `assets/character-design-cn` 0.50 MiB、应用图标 0.52 MiB）；架构拆解与缓存隔离测试 4/4 通过，`app/remake.tsx` 为 2,766 行、`src/components/identity/StylingWorkbench.tsx` 为 2,510 行（measured 2026-12-31）
- **Target:** 至 v1.0 正式上架保持 `assets/` 总包体 `<= 6.00 MiB`（固定基础属性压缩缩略图目录 `assets/character-design*` 合计 `<= 1.80 MiB`，持续增长的动态云端素材保持 0 新增本地打包）；至 v1.1 前将 `app/remake.tsx` 与 `src/components/identity/StylingWorkbench.tsx` 均拆解至 `<= 1,500` 行
- **Guardrail:** 放宽固定基础属性缩略图预算不得把动态云端素材库打进安装包，单图保持 WebP 压缩且受仓库 `<= 300 KiB` 门禁约束；控包体与拆模块不得牺牲核心入口首开体感，不得引入循环依赖或跨账号/跨版本缓存串读（`architecture-decompose.test.ts` 保持 0 失败，且热路径保持 O(1) 就绪校验）
- **Method:** `du -sk assets assets/* && bun test src/domain/influencer/__tests__/architecture-decompose.test.ts`

## Subsystem goals

### 创作工作台与提示词编译（remake / identity-studio / character-design） → serves G1, G3

- **Metric:** 创作工作台核心领域测试通过率（覆盖妆造编译、三/六视图无头防拉伸规则、国内女性角色素材、画板防裁切与双档视频质量契约）
- **Baseline:** 72/72 用例通过（6 个测试文件，8,957 个断言，耗时 170ms）（measured 2026-12-30）
- **Target:** 长期标准（Standard）：每次合入保持 100% 通过且 0 模型静默降级、0 提示词拉伸回归
- **Guardrail:** 保持纯领域层无 React/Expo/store 耦合，子套件运行耗时 `<= 2s`
- **Method:** `bun test src/domain/influencer/__tests__/styling.test.ts src/domain/influencer/__tests__/three-view-styling.test.ts src/domain/influencer/__tests__/character-design-cn.test.ts src/domain/influencer/__tests__/character-design-layout.test.ts src/domain/influencer/__tests__/remake-quality.test.ts src/domain/influencer/__tests__/remake-recipe.test.ts`

### 双端认证、内购与本地化（auth / billing / i18n） → serves G1, G2

- **Metric:** 登录门控、双端内购防混币种、版本隔离与国内模型合规测试通过率及中英词条齐平度
- **Baseline:** 46/46 用例通过（4 个测试文件，1,085 个断言，耗时 41ms），`zh-CN.ts` 与 `en.ts` 齐平 1,120/1,120 键（measured 2026-12-30）
- **Target:** 长期标准（Standard）：每次合入保持 100% 通过、0 币种混排、0 跨版词条漂移
- **Guardrail:** 不得在客户端伪造 StoreKit 价格或将海外中文泄露放进白名单；子套件运行耗时 `<= 1s`
- **Method:** `bun test src/domain/influencer/__tests__/auth-gate.test.ts src/domain/influencer/__tests__/app-billing.test.ts src/domain/influencer/__tests__/app-edition.test.ts src/domain/influencer/__tests__/cn-model-compliance.test.ts`

### 端侧媒体、缓存与视频归一化（media / storage / starmiro-video-normalizer） → serves G1, G4

- **Metric:** 端侧视频归一化、抽帧缓存、作品缓存与临时上传过期探活测试通过率及原子落盘合规率
- **Baseline:** 50/50 用例通过（6 个测试文件，265 个断言，耗时 77ms），全仓原生 JSON 存储 100% 走 `atomic-json-file.ts` 且带账号作用域（measured 2026-12-30）
- **Target:** 长期标准（Standard）：每次合入保持 100% 通过且 0 非原子覆写、0 跨账号缓存串读
- **Guardrail:** 视频选取保持直通优先与 1080p 上限约束，缓存清理不得误删默认引用或阻塞前台交互
- **Method:** `bun test src/services/media/__tests__/ src/domain/influencer/__tests__/work-media-cache.test.ts src/domain/influencer/__tests__/remote-media-expiry.test.ts src/domain/influencer/__tests__/asset-availability.test.ts`

### 发版门禁、工作树隔离与规则预算（scripts/ops / CI / 仓规） → serves G2, G4

- **Metric:** 运维脚本自动化测试通过率与主规则文件 `AGENTS.md` 注入字节数
- **Baseline:** `test:ops` 64/64 通过（耗时 14.68s），`AGENTS.md` 体积 21,635 B（measured 2026-12-30）
- **Target:** 长期标准（Standard）：`test:ops` 保持 100% 通过，`AGENTS.md` 体积维持 `< 23,000 B`（低于 24,000 B 宿主注入上限）
- **Guardrail:** 禁止通过弱化 `repo-hygiene.mjs`、`.gitleaks.toml` 或跳过 hooks 换绿灯；单次 `test:ops` 耗时保持 `<= 30s`
- **Method:** `bun run test:ops && wc -c AGENTS.md`

## Met goals

- (none yet)
