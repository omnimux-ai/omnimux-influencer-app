# 星镜拍（Starmiro）首页模板算法推荐与供需采集闭环技术方案（锁定版）

> **文档状态**：方案锁定版（2026-12）
> **适用端**：`omnimux-influencer-app`（iOS / Android / Web H5）与私有后端推荐/采集服务
> **契约边界**：公开客户端仅通过 `/api/influencer/v1/*` 公共 HTTP 契约交互

---

## 1. 文档定位与架构边界

### 1.1 纯女性创作者专属定位

本方案严格对齐 [market-research-and-brand-positioning.md](./market-research-and-brand-positioning.md)、[DESIGN.md](../DESIGN.md) §2 与 [AGENTS.md](../AGENTS.md) 中的 Women-Only 边界：

| 分层 | 目标女性人群 | 核心创作诉求 | 推荐侧重点 |
| :--- | :--- | :--- | :--- |
| **P0** | 秀场 / 颜值 / 才艺女主播 | 晚间 19:00–24:00 黄金档开播，16:30–18:30 快速出片摇人进房 | `<= 10s` 快出省钻模板、手势舞、近景摇人、纯欲 / 千金风格 |
| **P0** | 颜值 / 变装 / 氛围感女博主 | 外景变装、多礼服换装、高完播涨粉与商单人设化 | 高质感礼服、氛围回眸、新中式国风、落日海岛、丝滑变装 |
| **P0** | 公会运营 / MCN 编导 | 服务多名女主播，追求稳定不出崩脸与紧跟当日热梗 | 72h 飙升榜、高 `remake_feasibility` 可复刻模板、全品类覆盖 |
| **P1** | 穿搭博主 / 女装店播 | 多套女装动态测款，验证点击与赞藏后重点排品 | 全身街拍 OOTD、松弛走姿、清晰服装垂坠与版型展现 |

**硬边界**：所有频道、引导卡片、推荐模板、导入打标结果与自动采集任务均严格限定女性真人出镜主体。严禁引入男性人设、男性模板、男装、性别切换或纯宠物替身角色。

### 1.2 生产型灵感流 vs 泛娱乐消费流

星镜拍首页不是单纯“刷着玩”的泛娱乐短视频流，而是面向**出片转化**的创作工作台入口。算法的核心北极星指标为：

`首页模板曝光 → 打开全屏预览 → 点击拍同款 → 成功提交动作复刻任务 → 成片保存或超清复用`

若照搬泛娱乐平台单纯最大化停留时长，推荐系统会倾向推“好看但运镜复杂、多人干扰、换脸易崩”的视频，造成“光刷不拍”甚至拉低复刻成功率。因此，排序目标必须将**真实复刻转化率（`remake_submit`）**与**可复刻性评分（`remake_feasibility`）**放在高于停留时长的位置。

对于高频回看需求，首页「爆款模板」采用**仅「收藏（Bookmark）」不做「点赞（Like）」**的克制交互：双列封面保持无遮挡（不叠加角标图标），仅在全屏预览弹窗底部 `做同款` 左侧提供圆形玻璃收藏按钮；当用户拥有至少 1 条已收藏模板时，首页分类条在 `推荐` 右侧动态插入 `收藏` Tab（`推荐 | 收藏 | 手势舞 ...`），无收藏时不占首屏空间。

### 1.3 Open-Core 端云职责边界

```mermaid
flowchart TB
  subgraph PublicClient["公开客户端 omnimux-influencer-app"]
    OB["30s 三步冷启动引导"]
    HOME["首页爆款模板分页流"]
    PREV["全屏上下滑预览"]
    IMP["链接导入 / 分享扩展 / 相册导入"]
    Q["异步事件队列与会话实时信号"]
  end

  subgraph PrivateBackend["私有后端服务（经 /api/influencer/v1/* 对接）"]
    API["偏好 / 推荐流 / 事件批上报 / 复刻提交接口"]
    REC["5维动态召回 + 长短期权重排序 + 打散与定向赛马池"]
    TAG["03:00 / 16:00 导入视频去重抽样打标任务"]
    GAP["04:00 供需缺口聚合 + P0/P1 种子作者派单"]
    CRAWL["现有定时采集任务 + 4道准入质检门禁"]
  end

  OB --> API --> REC
  HOME & PREV --> Q --> API --> REC
  HOME --> API --> REC
  IMP --> TAG
  TAG -->|"私有画像 import_tag_boost"| REC
  TAG -->|"缺口聚合与 P0/P1 种子作者沉淀"| GAP
  GAP --> CRAWL --> REC
```

- **公开仓库（`omnimux-influencer-app`）**：仅承载类型定义、纯领域校验/排序降级规则、UI 引导、首页分页渲染、预览行为计量、本地事件队列与公共 `/api/influencer/v1/*` 调用。严禁包含内部调度细节、私有通道路由、内网地址或内部成本公式。
- **私有后端服务**：承载模板特征库、用户画像库、行为归因表、多路召回排序引擎、定时导入视频打标、供需缺口计算、种子作者追踪调度及现有定时采集任务调度改造。

### 1.4 现网基线与本次锁定目标态对比

| 能力模块 | 现网已落地基线（已核实源码） | 本次锁定目标态 |
| :--- | :--- | :--- |
| **首页模板流** | [app/index.tsx](../app/index.tsx) 通过 `GET /api/influencer/explore?surface=app` 一次性拉取静态快照；[explore-adapter.ts](../src/domain/influencer/explore-adapter.ts) 的 `GatewayExploreItem` 已预留 `tags?: string[]`，但 `ExploreCatalogTemplate` 目前仅保留 `category`（`guofeng` / `gesture` / `jazz` / `kpop`）并丢弃 `tags` | 演进为 `GET /api/influencer/v1/explore/feed` 分页个性化推荐流，首 Tab 为「推荐」，保留 `tags` 与 `recTraceId`，支持下拉会话微调与触底加载；后端未就绪返回 404 时显式降级回旧静态快照 + 端侧本地排序 |
| **全屏模板预览** | [TemplateVideoPreviewModal.tsx](../src/components/ui/TemplateVideoPreviewModal.tsx) 已实现类抖音垂直分页上下滑预览与「拍同款」回调 | 计量单条 `watchMs` 与 `loopCount` 自动产出完播 / 秒划事件，透传 `recTraceId`，右上角提供极简「减少此类推荐」负反馈入口 |
| **视频导入与归因** | 链接导入走 `POST /api/research/v1/video` 与 `POST /api/influencer/v1/link-imports`（支持 `X-Telemetry-Opt-Out: 1`），`POST /api/influencer/v1/videos` 已支持 `source_import_id`；但 [workbench-store.ts](../src/stores/workbench-store.ts) 中 `importWorkFromLink` 落盘本地作品时未保存 `info.importId`，二次复刻存在断链 | 修复 `sourceImportId` 断链；对接后端 `03:00` / `16:00` 导入视频抽样打标任务与 `04:00` 供需缺口定向采集任务 |
| **新用户冷启动引导** | [FreeMultiviewGuideSheet.tsx](../src/components/onboarding/FreeMultiviewGuideSheet.tsx) 为单页免费 2K 建模弹窗，直接跳转 `/multiview-modeling?onboardingFree=1`，缺少创作角色、风格偏好与体型先验收集 | 升级为 30 秒 3 步视觉偏好引导（角色 → 风格样片与体型 → 免费建模 / 真人妆造 / 直达定制首页），支持跳过与 7 天冷却 |

---

## 2. 四端同源女性向标签体系（Unified Taxonomy）

统一首页频道、新用户引导、导入视频打标、定向自动采集四端词表，避免“前端叫一套、打标吐一套、爬虫抓另一套”。词表直接对齐 [styling-prompt-catalog.ts](../src/domain/influencer/styling-prompt-catalog.ts)、[starmiro-catalog.ts](../src/services/api/starmiro-catalog.ts) 与 [identity-module.ts](../src/domain/influencer/identity-module.ts)。

### 2.1 标准枚举表

| 维度 | 类型 / 字段 | 锁定枚举值与说明 |
| :--- | :--- | :--- |
| **创作角色** | `CreatorRoleId` | `live_streamer`（秀场/才艺主播）、`beauty_blogger`（颜值/变装博主）、`fashion_commerce`（穿搭/女装店播）、`mcn_operator`（公会/MCN 运营） |
| **首页一级频道** | `HomeFeedCategoryId` | `recommended`（推荐，默认首 Tab）、`gesture`（手势舞）、`kpop`（女团）、`guofeng`（国风）、`vibe_transform`（氛围变装）、`ootd`（穿搭街拍）、`jazz`（爵士）；向下兼容旧快照 `all` |
| **动作与镜头形态** | `ActionTypeTag` | `gesture_dance`（手势舞）、`kpop_beat`（女团卡点）、`jazz_groove`（爵士律动）、`slow_lookback`（氛围回眸）、`outfit_transition`（丝滑变装）、`street_walk`（街拍走姿）、`seated_tease`（坐姿近景摇人）、`lipsync_closeup`（对口型近景） |
| **美学人设风格** | `AestheticStyleTag` | `pure_desire`（纯欲甜妹）、`old_money_gala`（财阀千金）、`kpop_idol`（韩系女团）、`cool_guofeng`（清冷国风）、`hk_retro`（港风御姐）、`quiet_luxury`（松弛静奢）、`sweet_spicy_y2k`（甜辣 Y2K）、`island_sunset`（落日度假）、`french_chic`（法式复古） |
| **服装与场景标签** | `outfit_tags` / `scene_tags` | 复用现有 `STYLE_PRESETS` 与 `styling-prompt-catalog.ts`：`knit`、`velvet`、`kpop`、`silk`、`hanfu`、`suit`（可扩展 `smart_casual`、`minimal_office`、`french_chic`、`streetwear`、`new_chinese`、`chinese_classic`、`evening_gown`、`sporty_athleisure`、`vintage_denim`）；场景：`warm_home`、`gala_hall`、`stage`、`beach`、`garden`、`street`、`cafe`（可扩展 `clean_studio`、`sunlit_cafe`、`city_street`、`garden_courtyard`、`art_gallery`、`golden_beach`） |
| **业务使用场景** | `UseCaseTag` | `pre_live_warmup`（开播预热）、`viral_transform`（涨粉变装）、`fan_reward`（宠粉点舞）、`outfit_testing`（女装测款） |
| **制作与物理属性** | `TemplateProdMeta` | `framing`: `closeup \| half_body \| full_body`；`motion_intensity`: `low \| medium \| high`；`duration_bucket`: `short_le_10s \| standard_11_15s \| long_gt_15s`；`is_female_solo`: `boolean`；`remake_feasibility`: `0..1`（动作迁移友好度，越高越稳） |

### 2.2 6 张新用户视觉引导样片映射表

引导 Step 2 直接复用仓库已有纯女性本地媒体资产（零新增二进制入仓），并与推荐美学标签及真人妆造预设建立一一映射：

| 卡片 ID | 展示文案（图外下方） | `aestheticStyle` | `actionType` | 复用媒体资源键 | `defaultStylingPresetId` | `defaultMakeupId` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `pure_knit` | 纯欲居家 | `pure_desire` | `gesture_dance` | `starmiroHomeKnit` | `smart_casual` | `fresh_daily` |
| `gala_velvet` | 财阀千金 | `old_money_gala` | `slow_lookback` | `starmiroGalaVelvet` | `evening_gown` | `soft_glam` |
| `kpop_stage` | 韩系女团 | `kpop_idol` | `kpop_beat` | `starmiroKpopStage` | `streetwear` | `cool_smoky` |
| `cool_guofeng` | 清冷国风 | `cool_guofeng` | `slow_lookback` | `starmiroChineseStyle` | `new_chinese` | `fresh_daily` |
| `island_sunset` | 落日度假 | `island_sunset` | `outfit_transition` | `starmiroSunsetBeach` | `french_chic` | `soft_glam` |
| `street_ootd` | 松弛街拍 | `quiet_luxury` | `street_walk` | `starmiroStreetOotd` | `minimal_office` | `no_makeup` |

> 说明：体型单选直接复用 [identity-module.ts](../src/domain/influencer/identity-module.ts) 的 `FEMALE_BODY_PRESETS`（`female_158_petite` / `female_164_standard` / `female_164_curvy` / `female_168_balanced` / `female_175_tall`）。

---

## 3. 新用户冷启动引导与首次形象设计闭环

将现有单页 `FreeMultiviewGuideSheet` 升级为 **30 秒 3 步视觉偏好引导（`CreatorOnboardingSheet`）**，在完成冷启动画像采集的同时承接首次形象建档。

```mermaid
flowchart LR
  A["首次登录进入首页"] --> B["Step 1: 选创作角色（4选1）"]
  B --> C["Step 2: 视觉选 1到3 个风格 + 5档体型"]
  C -->|"有免费 2K 建模权益"| D["Step 3: 承接首次形象设计"]
  C -->|"无免费建模权益"| G["保存偏好并刷新定制首页"]
  D -->|"主按钮"| E["形象建模 /multiview-modeling?onboardingFree=1&bodyPreset=ID"]
  D -->|"次按钮"| F["真人妆造 /identity-studio?styleHint=STYLE"]
  D -->|"轻入口"| G
  E --> H["建档完成自动设默认形象"]
  F --> H
  H --> G
```

### 3.1 交互与视觉约束（严格对齐 `DESIGN.md` Atelier Glass & Tonal Motion v4.0）

- **表面与色彩**：组件统一消费 `src/theme/tokens.ts` 语义 Token（`bgApp` / `surfaceCard` / `surfaceSoft` / `surfaceInk` / `textOnInk` / `brandRose` / `brandRoseBorder`），保持纯中性暗房底面、高对比主按钮与克制动态柔雾点缀，零紫光污染与发光投影，封面无浮层贴纸。
- **人像与触点**：Step 2 的 6 张样片采用 3×2 网格、`aspectRatio: 3/4`、中性 `1px rgba(255,255,255,0.10)` 内描边，**严禁在图面叠贴角标或贴纸**，标签下沉至图外底部 `12pt`；全部可点击控件热区 `>= 44pt`，文案严禁使用中点符号。
- **即时反馈原则（Show, Don't Tell）**：偏好保存后直接关闭浮层并刷新首页「推荐」Tab，**不弹多余成功 Toast**。

### 3.2 触发、冷却与跳过规则

- **自动弹出条件**：同时满足 `initialized === true`、`!isGuest`（或 Mock 演示模式）、无真实形象（`!hasIdentities`）、偏好状态未标记 `completed`、不在 7 天跳过冷却期内（`Date.now() - skippedAt >= 7d`）、且当前位于 `/` 首页且未被登录门禁或付费墙遮挡。
- **老用户不打扰**：已有真实形象的存量用户不自动弹出引导弹窗，避免打断日更出片流程。
- **跳过机制**：每步右上角均提供「跳过」，点击后立即写入 `onboarding_status: 'skipped'` 与 `skippedAt` 时间戳（7 天内不重弹）。
- **步骤承接**：
  - Step 3 仅当 `billingMe.onboarding.free_multiview_2k_available === true` 时展示；
  - 主按钮携带 `bodyPreset` 直达 `/multiview-modeling?onboardingFree=1&bodyPreset=<id>`；
  - 次按钮携带 `styleHint` 直达 `/identity-studio?styleHint=<style>`，高亮对应预设但不破坏工作台默认的空选契约；
  - 无免费建模权益时，Step 2 点击「开始体验」即保存偏好并直接落回定制首页。

---

## 4. 多源信号权重与用户长短期画像模型

### 4.1 行为与偏好信号权重表

| 信号层级 | 事件名（`event_type`） | 触发条件 / 数据源 | 单次权重 $v_e$ | 作用轨道 |
| :--- | :--- | :--- | :---: | :--- |
| **Tier 1 强转化** | `work_save` / `upscale` | 用户保存成片到本地或发起超清修复 | `+12` | 长期 + 短期 |
| **Tier 1 强转化** | `remake_submit` | 服务端确认成功提交动作复刻任务（携带 `rec_trace_id`） | `+10` | 长期 + 短期 |
| **Tier 1 主动需求** | `import_video_tag` | 每日定时分析任务命中用户导入视频标签（若该导入视频完成复刻再追加 `+6`） | `+8` | 长期 + 短期 |
| **Tier 1 显式收藏** | `template_favorite` | 全屏预览底部点击收藏按钮（按 `(user_id, template_id)` 幂等净状态计入） | `+7` | 长期 + 短期 |
| **Tier 1 显式定制** | `styling_or_remake_override` | 在妆造或复刻工作台主动选用特定服装 / 发型 / 场景预设 | `+5` | 长期 |
| **Tier 2 兴趣先验** | `onboarding_prior` | 新用户引导 Step 2 主动勾选的风格标签 | `+6` | 初期先验（7–14 天衰减） |
| **Tier 2 高意愿** | `preview_loop_ge2` | 全屏预览同一模板循环播放 `>= 2` 轮 | `+5` | 短期 |
| **Tier 2 意图跳转** | `remake_click` | 在全屏预览点击「拍同款」进入复刻页（未最终提交） | `+4` | 短期 |
| **Tier 2 完播** | `preview_complete` | 全屏预览 `loopCount >= 1` 或 `watchMs >= durationMs * 0.85` | `+3` | 短期 |
| **Tier 2 点击** | `template_open` | 首页点击模板卡片打开全屏预览 | `+2` | 短期 |
| **Tier 2 频道切换** | `category_select` | 首页主动点击某分类 Tab（单日同标签封顶 2 次） | `+1.5` | 短期 |
| **Tier 3 负向与疲劳** | `quick_skip` | 全屏预览 `< 1500ms` 且未点「拍同款」划走 | `-1.5` | 短期 |
| **Tier 3 取消收藏** | `template_unfavorite` | 取消已收藏模板时撤销该模板对标签的权重贡献（不叠加负分） | 回退权重 | 长期 + 短期 |
| **Tier 3 负反馈** | `dislike_tag` | 对特定风格标签标记减少推荐 | `-4` | 长期 + 短期 |
| **Tier 3 强负反馈** | `dislike_template` | 点击「减少此类推荐」，该模板 30 天内屏蔽不再召回 | `-6` | 长期 + 短期 |
| **Tier 3 曝光疲劳** | `template_impression` | 近 72h 有效曝光（露出 `>= 50%` 且停留 `>= 800ms`）满 3 次零点击 | 触发疲劳降权 | 曝光去重队列 |

### 4.2 双轨时间衰减与归一化公式

女主播同时具备**稳定人设风格**（如固定清冷国风或纯欲甜妹）与**本周追热点爆发兴趣**，因此对每个标签 $t$ 维护短期（半衰尺度 3 天）与长期（半衰尺度 30 天）双轨累积分数：

$$W_{\text{short}}(u, t) = \sum_{e \in E_{u,t}} v_e \cdot \exp\left(-\frac{\Delta \text{days}(e)}{3}\right), \qquad W_{\text{long}}(u, t) = \sum_{e \in E_{u,t}} v_e \cdot \exp\left(-\frac{\Delta \text{days}(e)}{30}\right)$$

$$W_{\text{total}}(u, t) = \text{clip}\left(0.55 \cdot \tanh\left(\frac{W_{\text{short}}(u, t)}{15}\right) + 0.45 \cdot \tanh\left(\frac{W_{\text{long}}(u, t)}{25}\right),\ -1,\ 1\right)$$

使用 $\tanh$ 压限至 `[-1, 1]`，避免高频重度用户单个标签权重爆炸而把首页彻底锁死为单一题材。

---

## 5. 每日导入视频定时标签分析管线

### 5.1 调度节奏

- **`03:00` 主批次**：消化前一日全量待分析导入视频，避开晚间 19:00–24:00 直播与生成高峰。
- **`16:00` 增量批次**：卡在女主播 17:00 开播预热高峰前，快速消化白天新导入的视频，让当天下午导入的偏好当晚首页即生效。

### 5.2 数据源与隐私分流红线

| 渠道 | 来源 | 个人画像更新 | 公共供需缺口聚合 | 硬性红线 |
| :--- | :--- | :--- | :--- | :--- |
| **渠道 A：公开社媒链接导入** | `/api/research/v1/video` 与 `/api/influencer/v1/link-imports`（`rvi_*` 记录） | 写入该用户 `import_tag_boost` | 允许脱敏聚合标签频次与 `unique_users_7d`，并提取公开源作者标识（`platform + author_handle / author_id`）按 `P0/P1/P2` 分级沉淀至公共 `seed_creators` 池 | 跳过携带 `telemetry_opt_out` / `X-Telemetry-Opt-Out: 1` 的记录 |
| **渠道 B：本地相册导入** | 仅限**用户主动提交复刻任务**后已进入云端处理的视频任务 | 写入该用户本人 `import_tag_boost` | 严禁原片 URL、用户信息或源作者标识入公共表与 `seed_creators` 池；仅允许 K-匿名二级标签计数参与聚合 | 严禁将私人相册原片、缩略图或可识别标识写入任何公共采集或参考池 |

### 5.3 成本控制与两级打标漏斗

1. **全局指纹去重缓存**：按 `media_fingerprint`（规范化 `platform + video_id` 或文件 `sha256`）查表复用结果。同一全网爆款被 10 位主播导入时，仅产生 1 次视觉模型推理。
2. **每人每日抽样上限**：每位活跃导入用户每批累计每日最多分析 `K = 5` 条未命中缓存的新导入视频，优先级排序：`已发起复刻 > 链接导入 > 最近导入时间`。
3. **两级打标漏斗**：
   - **L1 文本轻解析**：先基于标题、文案、Hashtag、时长与来源平台做词典匹配与轻量文本分类；若置信度 `>= 0.85` 且同时命中 `action_type` 与 `aesthetic_style`，直接落库跳过视觉推理。
   - **L2 四宫格单图多模态打标**：L1 置信度不足时，均匀抽取视频 `15% / 40% / 65% / 85%` 4 帧拼接为 **1 张 `768×768` 四宫格图**（仅消耗单图视觉 Token），输出严格 JSON Schema：

```json
{
  "is_female_solo": true,
  "action_types": ["slow_lookback"],
  "aesthetic_styles": ["cool_guofeng"],
  "outfit_tags": ["hanfu"],
  "scene_tags": ["garden"],
  "use_cases": ["viral_transform"],
  "framing": "half_body",
  "motion_intensity": "low",
  "remake_feasibility": 0.88,
  "confidence": 0.91
}
```

---

## 6. 首页模板推荐算法全链路与演进路线

```mermaid
flowchart TB
  REQ["请求 GET /api/influencer/v1/explore/feed"] --> R1["1. 个性化匹配（新30% / 熟45%）"]
  REQ --> R2["2. 平台热度 / 同人群飙升（新35% / 熟20%）"]
  REQ --> R3["3. 最新入库 / 种子作者追踪（新15% / 熟15%）"]
  REQ --> R4["4. 运营推荐 / 人工精选（新10% / 熟5%到10%）"]
  REQ --> R5["5. 跨风格破茧探索（新10% / 熟10%）"]
  R1 & R2 & R3 & R4 & R5 --> SCORE["粗排多维打分 + 时段上下文 + 疲劳惩罚"]
  SCORE --> RERANK["双列4卡打散 + 单页同作者<=1 + 运营坑位频控 + 定向赛马"]
  RERANK --> RESP["分页下发（附 rec_trace_id 与可选 sourceChannel）"]
  RESP --> EVT["客户端曝光 / 完播 / 秒划 / 拍同款回流"]
  EVT --> REQ
```

### 6.1 五维动态召回配比（候选池 Top 150）

| 推荐维度 | `sourceChannel` | 新用户配比（冷启期） | 成熟用户配比 | 召回逻辑与动态护栏 |
| :--- | :--- | :---: | :---: | :--- |
| **1. 个性化匹配** | `personalized` | `30%` | `45%` | 融合长短期标签权重 Top 6 倒排、收藏亲和、近 14 天导入标签强化与第一方 `S_identity_fit`（身形/资产完备度/妆造适配） |
| **2. 平台热度 / 同人群飙升** | `trending` | `35%` | `20%` | 全站及同 `creator_role` 近 72h 贝叶斯平滑复刻转化率 Top 飙升模板，保证爆款下限与趋势感 |
| **3. 最新入库 / 种子作者追踪** | `latest` | `15%` | `15%` | 近 48h 新过审模板与 `P0/P1` 种子作者新作；对曾导入对应缺口或源作者的活跃用户首屏 Top 6 一次性回推 |
| **4. 运营推荐 / 人工精选** | `editorial` | `10%` | `5%–10%`（上限 `10%`） | 节庆节点、专题策划与新品扶持；无活动期或单用户频控耗尽时，剩余配额按 `2:1` 自动回流至个性化匹配与平台热度 |
| **5. 跨风格破茧探索** | `explore` | `10%` | `10%` | 挑选用户未高频触达、全站复刻率高且与 `body_preset_id` 兼容的女性新美学风格，打破信息茧房并挖掘第二兴趣点 |

> 新用户（冷启期）定义为无复刻提交历史或近 30 天有效交互 `< 10` 次；成熟用户单页运营配额默认 `5%` 至 `10%` 区间可配（默认 `10%` 上限，无活动期自动释放）。新/熟两列配比合计均为 `100%`。

### 6.2 Phase 1 排序打分公式

$$\text{Score}(u, i) = 0.30 \cdot S_{\text{tag}}(u, i) + 0.22 \cdot S_{\text{import}}(u, i) + 0.18 \cdot S_{\text{conv}}(i) + 0.12 \cdot S_{\text{identity\_fit}}(u, i) + 0.08 \cdot S_{\text{fresh}}(i) + 0.10 \cdot S_{\text{ctx}}(u, i) + B_{\text{explore}}(u, i) - P_{\text{fatigue}}(u, i)$$

- **标签匹配分** $S_{\text{tag}}(u, i)$：按维度系数加权求和（`aesthetic_style` 1.2、`action_type` 1.1、`outfit/scene` 0.8），除以 $\sqrt{|T_i|}$ 防止多标签模板占便宜。
- **导入强化分** $S_{\text{import}}(u, i)$：命中近 14 天导入标签集合时额外加权；若为补齐用户曾导入缺口的新入库模板，或来自该用户触发的 `P0/P1` 种子作者新抓回过检模板，在首次下发时给予一次性 Top 6 回推提权。
- **贝叶斯平滑转化分**：

$$S_{\text{conv}}(i) = \frac{\text{remake\_submits}_i + 50 \cdot p_0}{\text{impressions}_i + 50}$$

  其中 $p_0$ 为同品类平均复刻转化率，平滑参数 $m = 50$ 用于避免小样本噪声。
- **第一方形象资产适配分** $S_{\text{identity\_fit}}(u, i)$（P1）：详见 §6.2.1，基于端内结构化女性形象资产计算，无外站主页爬取依赖。
- **时段与角色上下文** $S_{\text{ctx}}(u, i)$：`16:00–19:30` 对 `live_streamer` 提权 `short_le_10s` 与 `pre_live_warmup` 模板。
- **疲劳与负反馈惩罚** $P_{\text{fatigue}}(u, i)$：近 7 天已复刻同模板 `-0.8`；近 72h 有效曝光 `>= 3` 次零点击 `-0.5`；已收藏单条模板在 `推荐` 流施加轻度去重降权 `-0.4`（提权同类风格/动作的新模板，避免已收藏单条霸屏首页，找回统一走 `收藏` Tab）；命中负向秒划/减少此类标签按权重扣减。

#### 6.2.1 第一方形象资产 × 模板适配度（$S_{\text{identity\_fit}}$，P1）

- **纯第一方信号来源（不爬外站本人主页）**：仅消费星镜拍端内已有结构化资产，规避外站账号隐私顾虑、平台反爬风控以及「旧作品风格锁死升级诉求」问题。
- **维度 1 身材标尺 × 模板景别/动态匹配**：结合默认 `形象模组` 或偏好中的 `body_preset_id`（`female_158_petite` / `female_164_standard` / `female_164_curvy` / `female_168_balanced` / `female_175_tall`）与模板 `framing`（`closeup` / `half_body` / `full_body`）和 `motion_intensity`（`low` / `medium` / `high`），优先提权比例友好模板（如娇小身形提权近景/半身稳脸模板，高挑身形提权全身街拍与礼服长镜），对易造成身材比例失真的大幅跨体型模板轻度降权。
- **维度 2 形象资产完备度 × 模板可复刻门槛**：区分完整 4 卡 `形象模组`（`素衣全身` / `人脸标准` / `身材标尺` / `姿态白模`）与仅单张正脸照。仅单正脸照用户优先提权 `remake_feasibility >= 0.80` 且非全身高动态模板，降低首次复刻「吃妆 / 发腮 / 肢体变形」失败率；完整 `形象模组` 用户解锁全身与高动态模板满额加权。
- **维度 3 端内妆造气质亲和度**：读取用户最近在 `真人妆造`（`identity-studio`）与 `动作复刻` 主动选用并保存的服装、发型、妆容偏好枚举，与模板的 `aesthetic_style`、`outfit_tags`、`scene_tags` 做软匹配加权。
- **隐私与冷启降级边界**：仅消费结构化枚举属性（`body_preset_id`、`identity_kind`、脱敏妆造标签），严禁将用户私人原照或人脸特征写入公共特征池或公共采集指令；无真实形象且未选 `body_preset_id` 时取中性分 `0.5`。

### 6.3 重排打散、定向冷启赛马与运营坑位护栏

- **双列 4 卡窗口打散 + 同源作者密度上限**：任意连续 4 张卡片（2 行）内，同一 `aesthetic_style` `<= 2` 张、同一 `action_type` `<= 2` 张；单页（20 张）内同一源作者模板 `<= 1` 张，防止高产博主在「最新」与兜底流中刷屏。
- **定向冷启赛马与超时扩圈（防错配 + 防冷启饥饿）**：新入库 `cold_start` 模板保量插入第 `5–12` 位，并绑定 `cold_start_scope = [导入触发者本人 + 同标签匹配人群]` 定向发放 `150` 次冷启曝光，避免将小众风格错配给无关标签用户；累计曝光满 `150` 次后对比同品类复刻转化基线，前 80% 晋级 `active` 流入全站 5 维推荐大池，后 20% 降冷为 `demoted`。若窄标签人群内 `72h` 未攒满 `150` 次曝光，自动将 `cold_start_scope` 阶梯扩圈至同一 `aesthetic_style` 一级风格桶继续赛马，防止长尾模板永久卡死。
- **运营精选位安全插槽与退场规则**：单页运营精选 `<= 2` 张且禁止占据第 1 位；单用户连续 `2` 次有效曝光零点击即自动退场。所有运营位强制归因至 `source_channel = 'editorial'`，单投放周期真实复刻转化率低于大盘均值 `50%` 时触发报表预警并自动降权或下线；无活动期或频控耗尽时配额按 `2:1` 自动回流至个性化匹配与平台热度。
- **小模板池阶梯兜底**：当匹配高分候选不足 2 页时，按「同美学跨动作 → 同人群热榜 → 全库高质量」依次补齐，确保任何用户下不出现空白页或死循环重复。
- **会话级实时微调**：下拉刷新或翻页时携带最近 `<= 10` 条 `session_signals`，服务端在当前请求内实时叠加短期偏移。

### 6.4 算法分期演进路线

- **Phase 1（P0 锁定落地，P1 纳入 `S_identity_fit`）**：四端同源词表 + 3 步冷启动引导 + 规则多路召回 + 线性可调打分（含 P1 第一方形象资产 × 模板适配度加权 $S_{\text{identity\_fit}}$）+ 打散与赛马池。
- **Phase 2（模板 `>= 1000` 条、DAU `>= 5k`）**：引入视频/封面多模态向量做相似模板召回，基于真实 `remake_submit` 样本训练 LightGBM 轻精排。
- **Phase 3（规模化增长期）**：双塔召回 + 多目标融合精排（同时建模点击、完播、复刻提交、成片保存率），配合在线 A/B 分桶持续迭代。

---

## 7. 供需缺口检测、种子作者数据飞轮与定向自动采集闭环

```mermaid
flowchart LR
  A["03:00 / 16:00 导入打标 + 真实复刻归因"] --> B["近 7 天标签桶聚合（K-匿名）"]
  A --> S["P0/P1 种子作者池（含低转化淘汰与风控熔断）"]
  C["现网模板库库存与转化"] --> D["04:00 缺口计算 Job"]
  B --> D
  D -->|"Top 10 指令（45%）"| F["定时采集（45%缺口 / 25%种子作者 / 20%热点 / 10%常规）"]
  S -->|"分级爆款追踪（25%）"| F
  F --> G["4道质检 + 单作者周入库上限"]
  G --> H["公共模板库（绑定 gap_directive_id / seed_creator_id）"]
  H --> I["定向冷启（导入者Top6回推 + 同标签150曝光赛马）"]
  I -->|"跑赢基线 / 72h超时扩圈"| J["晋级 active 反哺全站5维大池"]
```

### 7.1 供需缺口评分公式

每日 `04:00` 以 `action_type × aesthetic_style` 组合桶及高频二级标签为统计粒度计算：

$$\text{GapScore}(t) = \frac{0.65 \cdot \log(1 + U_{\text{import}, 7d}(t)) + 0.35 \cdot \log(1 + D_{\text{import}, 7d}(t))}{S_{\text{active}}(t) + 2} \cdot \left(1 + 0.5 \cdot R_{\text{remake}}(t)\right) \cdot V_{\text{trend}}(t)$$

- $U_{\text{import}, 7d}(t)$：近 7 天导入过该标签桶的独立用户数。
- $D_{\text{import}, 7d}(t)$：近 7 天有效导入总次数（单用户单日同标签封顶 2 次，防止刷量）。
- $S_{\text{active}}(t)$：当前库内有效可用模板数。
- $R_{\text{remake}}(t)$：该类导入视频最终转化为真实复刻任务的比率。
- $V_{\text{trend}}(t)$：近 3 天相对前 7 天的增速系数。

### 7.2 分级种子作者池（`seed_creators`）、采集配额与自动淘汰/熔断

- **种子作者三级准入（`P0/P1/P2`，仅来源于渠道 A 公开社媒链接导入）**：
  - **`P0`（多人验证源作者）**：近 14 天被 `>= 2` 位独立用户导入且产生复刻（或历史入库模板转化率跑赢大盘）的公开女性创作者账号；每 `24h–48h` 增量追踪最新高赞且可复刻爆款，单源作者周入库上限 `3` 条。
  - **`P1`（单人复刻验证源作者）**：单用户经渠道 A 导入并真实提交 `remake_submit` 的源作者，直接准入公共 `seed_creators` 池；单次采集仅取最新 Top `1–2` 条过检高可复刻视频，单源作者周入库上限 `1–2` 条，优先回推导入者并在同标签人群定向冷启。
  - **`P2`（单人仅导入未复刻源作者）**：仅提取标签计入供需缺口统计，不占用作者主页追踪配额。
- **标签缺口防噪阈值**：关键词缺口派单常规期要求 $U_{\text{import}, 7d}(t) \ge 3$；冷启阶段可配置 `min_unique_users = 2`（或至少 1 位付费/公会账号且完成真实复刻）。当 $S_{\text{active}}(t) = 0$ 且通过防噪与真实复刻校验时，标记优先级 `P0_ZERO_SUPPLY` 插队派单。
- **动态采集配额重构**：在现有定时采集任务入口挂接 `crawl_gap_directives`（`ttl = 72h`，每次最多 Top 10 缺口桶）与 `seed_creators` 追踪队列，单日采集配额按 **`45%` 标签供需缺口关键词 / `25%` `P0/P1` 种子作者爆款追踪 / `20%` 全网女性飙升热点 / `10%` 常规补库** 执行；定向关键词由标签词典映射生成并按用户来源平台比例分配抓取渠道。
- **低效自动淘汰**：连续 `3` 轮追踪无过检新爆款，或已入库模板在定向冷启赛马中复刻转化率连续低于同品类均值 `50%`，自动移出 `seed_creators` 种子池释放配额。
- **风控熔断解耦**：作者主页抓取队列必须与关键词缺口及全网热点采集解耦，并配置失败率熔断器；触发源站反爬风控或接口抖动时自动退避并暂停受影响平台的作者主页拉取，同时将当日剩余 `25%` 追踪配额临时回流至标签缺口与全网热点采集，确保主入库链路不断流。

### 7.3 四道自动准入质检门禁

1. **Women-Only 主体门禁**：单人女性出镜，过滤男性、多人混舞与纯萌宠主角。
2. **物理可复刻门禁**：时长 `4s–25s`、竖屏优先、分辨率 `>= 720p`、切镜频次检测与面部大遮挡拦截，要求 `remake_feasibility >= 0.65`。
3. **视觉去重门禁**：关键帧 Embedding 与库内现有模板余弦相似度 `> 0.92` 直接拒收。
4. **同源打标、周上限与定向冷启回推**：复用第 5 节同一套打标管线写入模板特征，绑定 `gap_directive_id` 或 `seed_creator_id` 并校验单源作者周入库上限（`P0 <= 3` 条、`P1 <= 1–2` 条）；入库后以 `cold_start_scope = [导入者 + 同标签匹配人群]` 进入定向赛马池（`72h` 未攒满 `150` 次曝光则自动扩圈至同一 `aesthetic_style` 一级风格桶），并对触发过对应缺口或种子作者的活跃用户提供一次性 Top 6 回推提权。

---

## 8. 公共 HTTP 契约规范（`/api/influencer/v1/*`）

> 所有请求遵循现有信封格式（`{ success, code, message, data }`），支持 `Authorization: Bearer <token>` 与既有超时处理。

### 8.1 分页个性化推荐流：`GET /api/influencer/v1/explore/feed`

**Query 参数**：
- `surface`: `'app'`（必填）
- `category`: `HomeFeedCategoryId`（默认 `'recommended'`）
- `cursor`: `string`（分页游标，首页省略）
- `page_size`: `number`（默认 `20`，范围 `6–40`）
- `session_id`: `string`（客户端单次浏览会话 ID）
- `refresh`: `'0' | '1'`（下拉刷新标记）
- `session_signals`: `string`（可选，JSON 编码的最近 `<= 10` 条 `SessionRealtimeSignal`，URL 编码传输）
- `body_preset_id`: `FemaleBodyPresetId`（可选，向后兼容；已登录服务端亦可直接从用户偏好与默认云端形象读取）
- `identity_kind`: `'module' | 'single_photo' | 'none'`（可选，向后兼容；仅传递结构化资产完备度枚举，不传原照或特征向量）

**Response `data` Schema**：

```ts
export interface GatewayExploreFeedItem {
  id: string;
  title: string;
  description?: string;
  prompt?: string;
  mode: 'motion' | 'replace' | 'recreate';
  videoUrl: string;
  thumbPath: string;
  thumbKey?: string;
  durationSec: number;
  category?: string;
  tags?: string[];
  actionType?: string;
  aestheticStyle?: string;
  useCases?: string[];
  recTraceId?: string;
  poolStage?: 'cold_start' | 'active';
  sourceChannel?: 'personalized' | 'trending' | 'latest' | 'editorial' | 'explore';
  videoMetadata?: {
    duration?: number;
    video_duration?: number;
    width?: number;
    height?: number;
    frame_rate?: number;
  };
}

export interface GatewayExploreFeedResponse {
  version: number;
  surface: 'app';
  feed_mode: 'personalized' | 'cold_start' | 'fallback_popular';
  rec_trace_id: string;
  updated_at?: string;
  hero?: string[];
  categories?: { id: string; label: string }[];
  items: GatewayExploreFeedItem[];
  next_cursor: string | null;
  has_more: boolean;
}
```

**字段与展示约束**：`sourceChannel` 为向后兼容可选字段，仅用于服务端结合 `rec_trace_id` 与 `template_id` 归因统计 5 维各渠道真实 `Impression → Remake Submit CVR`；客户端严格遵守 `DESIGN.md` 界面减法原则，**严禁在模板封面上渲染技术渠道角标或标签贴纸**。

**兼容降级策略**：客户端调用 `/api/influencer/v1/explore/feed` 若遇 HTTP `404`（后端新接口尚未上线），必须显式回退至既有 `GET /api/influencer/explore?surface=app`，并在端侧调用本地偏好排序与打散函数，保证前后端可独立上线。

### 8.2 用户创作偏好读写：`GET / PUT /api/influencer/v1/profile/preferences`

```ts
export interface UserPreferencesDto {
  creator_role: 'live_streamer' | 'beauty_blogger' | 'fashion_commerce' | 'mcn_operator' | null;
  style_tags: string[];
  body_preset_id:
    | 'female_158_petite'
    | 'female_164_standard'
    | 'female_164_curvy'
    | 'female_168_balanced'
    | 'female_175_tall'
    | null;
  onboarding_status: 'pending' | 'completed' | 'skipped';
  updated_at: string; // ISO 8601
}
```

### 8.3 行为事件批量上报：`POST /api/influencer/v1/events/batch`

**Headers**：`X-Client-Surface`、`X-App-Version`，可选 `X-Telemetry-Opt-Out: 1`（服务端见该头直接返回 `204` 且零落库）。

```ts
export interface FeedEventsBatchRequest {
  session_id: string;
  events: {
    event_id: string; // 幂等去重 ID
    event_type:
      | 'template_impression'
      | 'template_open'
      | 'template_favorite'
      | 'template_unfavorite'
      | 'preview_complete'
      | 'preview_loop_ge2'
      | 'quick_skip'
      | 'remake_click'
      | 'category_select'
      | 'dislike_template'
      | 'dislike_tag'
      | 'work_save'
      | 'upscale';
    ts_ms: number;
    template_id?: string;
    rec_trace_id?: string;
    category?: string;
    tags?: string[];
    position?: number;
    watch_ms?: number;
    duration_ms?: number;
    loop_count?: number;
  }[];
}
```

### 8.4 动作复刻归因透传：`POST /api/influencer/v1/videos`

在现有请求体中新增可选字段 `rec_trace_id?: string`，与既有 `source_import_id?: string` 并存，由服务端直接补记高可信度的 `remake_submit` 转化事件。

### 8.5 收藏模板同步：`GET / PUT / DELETE /api/influencer/v1/explore/favorites`

- `GET /api/influencer/v1/explore/favorites?surface=app`：返回 `{ items: GatewayExploreFeedItem[] }`（附 `saved_at` 可选毫秒或 ISO 时间戳）。
- `PUT /api/influencer/v1/explore/favorites/:templateId`（body `{ surface: 'app' }`）：按 `(user_id, template_id)` 幂等写入收藏记录。
- `DELETE /api/influencer/v1/explore/favorites/:templateId?surface=app`：幂等取消收藏并回退对应净状态标签权重。
- **兼容降级策略**：后端接口尚未上线返回 HTTP `404`（或请求失败）时，客户端保持账号作用域本地持久化（`starmiro-favorites-v1-<scope>.json`）与端侧本地偏好重排完全可用。

---

## 9. 核心指标与已知失效边界

- **北极星指标**：首页曝光 → 复刻提交转化率（`Home Impression → Remake Submit CVR`）、新用户 24h 首条形象建档或复刻完成率。
- **过程指标**：模板点击率、全屏预览完播率、用户因找不到模板外跳手工导入的占比下降幅度。
- **供需飞轮指标**：缺口定向采集模板入库过审率、补库模板 7 天拍同款转化率（对比常规随机采集对照组）、种子作者追踪模板定向冷启晋级率与 7 天拍同款转化率，以及 5 维推荐各渠道（`personalized` / `trending` / `latest` / `editorial` / `explore`）分维度 `Impression → Remake Submit CVR` 与运营精选位转化健康度。
- **必须防范的失效边界**：
  1. 早期模板池不足 80–150 条导致强个性化反复出现旧卡 → 靠阶梯兜底、新用户高热度冷启配比（`35%`）与 `>= 10%` 跨风格破茧探索槽位破局。
  2. 单用户未验证导入占用采集算力或高产源作者刷屏公共流 → 靠 `P0/P1/P2` 真实复刻分级准入（未复刻 `P2` 不入追踪池）、单源作者周入库上限（`P0 <= 3`、`P1 <= 1–2`）、单页同源作者 `<= 1` 约束、定向冷启隔离与 4 道质检门禁拦截。
  3. **极冷门标签冷启饥饿** → 若 `P1` 种子作者模板在窄标签定向人群内 `72h` 未攒满 `150` 次冷启曝光，自动将 `cold_start_scope` 阶梯扩圈至同一 `aesthetic_style` 一级风格桶继续赛马，防止长尾模板永久滞留 `cold_start`。
  4. **源平台作者主页抓取风控抖动** → 作者主页追踪队列与关键词缺口及全网热点采集解耦并配置失败率熔断器；触发反爬风控或接口抖动时自动退避并暂停受影响平台的作者主页拉取，同时将当日剩余 `25%` 追踪配额临时回流至标签缺口与全网热点，确保主入库链路不断流。
  5. **运营精选位退化为低效硬广** → 强制单页 `<= 2` 张、禁占第 1 位、单用户连续 `2` 次有效曝光零点击即退场，并按 `source_channel = 'editorial'` 独立统计真实复刻转化率；单周期转化低于大盘均值 `50%` 时自动预警并降权或下线，无活动期配额按 `2:1` 自动回流至个性化匹配与平台热度。
  6. 仅追求停留时长或越界使用私人相册素材 → 排序锚定 `remake_submit` 与 `remake_feasibility`，严格隔离渠道 A/B（本地相册严禁提取公共源作者或入公共采集池）并尊从 `X-Telemetry-Opt-Out`。
  7. 不纳入「抓取并长期存储用户本人第三方账号主页与账号测评」→ 避免触碰主力大号隐私顾虑、将想转型升级的创作者锁死在旧作品风格中，以及承受主页列表反爬与合规成本；统一由第一方 $S_{\text{identity\_fit}}$ 适配加权与用户主动提交的单条链接导入信号承接。
