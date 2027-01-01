# Design Principles

在[项目约束](./AGENTS.md)和已确认的需求内，遇到两难先读本页。按**从上到下**的顺序取舍，编号只用于引用。Agent 用最相关的 1–3 条直接决策，说明哪条优先、放弃了什么。若没有适用原则，在授权范围内先做可逆选择，再指出缺口。改动原则须经产品负责人确认。

## P1 — 费用和进度说实话

- **Rule:** 当流程顺畅和用户知情冲突时，守住用户选定的模型、画质和价格。只有同模型、同质、同价才可自动切换服务通道。状态按实际进度显示，失败时用用户的语言说明恢复办法。
- **Because:** 用户要据此决定继续等、重试还是付费。猜错一次就可能多花钱或重复提交。
- **Example:** 还在核对任务是否提交成功时，显示「核对中」。商店缺少某档本地价格时，标明该档暂不可用。
- **Rejects:** 静默换模型、混用不同币种补价，或把尚在核对的请求显示为「生成中」。

## P2 — 先让人看清成片

- **Rule:** 当卡片对齐会损失画面信息时，优先完整展示人物，保留原始比例，避免杂边和遮挡。选妆造、五官和场景时提供真实效果图。
- **Because:** 用户要看清脸、衣服和构图，才能判断是不是想要的效果。
- **Example:** 横版多视图放进竖卡时，按原比例完整展示，用画面延展填补空隙，把操作控件放在主体外。
- **Rejects:** 为铺满卡片裁掉侧面照、拉长人物、用角标遮脸，或只给妆容名称和色块。

## P3 — 共用能力，分开市场

- **Rule:** 生成与存储逻辑可以共享，用户数据按版本和账号隔离。品牌、语言、登录、定价、素材和合规要求按发行版本分别处理。切换语言不切换市场。
- **Because:** 一个市场可用的登录方式、货币或角色选项，在另一个市场可能不可用或超出产品范围。
- **Example:** 国内版只提供女性角色素材。海外版已批准的扩展选项仅限角色设计页，首页和拍同款仍遵守女性创作边界。
- **Rejects:** 为复用一份目录把海外扩展选项搬到国内版，或让海外版切换中文后出现国内登录入口。

## P6 — 换模板，保留她

- **Rule:** 换模板或造型时，保留用户选定的女主角。用户主动换人就按新选择，主动清空就留空。原形象失效且无法恢复时，宁可在生成前多一步让用户重选，也不替她换人。
- **Because:** 用户想用同一位女主角继续拍。换了动作、服装或场景，不代表同意换掉出镜的人。
- **Example:** 选好形象后从穿搭模板切到舞蹈模板，直接带入同一形象。还没选形象的用户也能先逛模板。
- **Rejects:** 每次拍同款都要求重新上传，或在原形象找不到时自动改用默认形象或列表第一位。

## P4 — 少打断，结果有去处

- **Rule:** 同类操作沿用熟悉的原生交互，收起次要选项。异步创作通过提交前检查、任务可追踪后就进「作品」。只有需要同屏比较前后的超清操作可以留在原页。
- **Because:** 用户可以离开创作页继续做别的事，也知道去哪里找进度和成片。
- **Example:** 已确认余额不足时留在原处处理。任务登记后，即使素材仍在上传，也可以去「作品」看上传进度。
- **Rejects:** 点击就跳到没有任务的「作品」，或让每个工具各做一套等待页和结果页。

## P5 — 优先当前操作

- **Rule:** 在后台预载和当前操作之间，优先保障眼前的浏览、播放和编辑，避免重复计算和无谓转码。固定小图可在[体积预算](./GOALS.md)内压缩随包，持续更新的素材按需从云端加载。
- **Because:** 当前画面需要及时响应，用户未必会打开列表里的下一项。
- **Example:** 脸型缩略图可随包。发型目录只预取缩略图。作品视频在无线局域网下可限量缓存，使用移动流量时只预载少量开头片段。
- **Rejects:** 打包整套热门模板、预取整页原图，或每次点选都重新计算整套生成参数。

## Changelog

- 2026-12-30 — Initial set (P1–P5), distilled from commits #264–#383 and signed off by the product owner.
- 2026-12-31 — Amended P1–P4 from commits #280–#399 with product owner sign-off: retired legacy CN Chinese model alias example in favor of `Om` naming and negotiated `om-*-cn` wire layer (#384), confirmed Global multi-tier character design as a permanent regional positioning difference, codified unified submit-to-works routing for async generation tools (HD upscale exempt, #391), and added #388–#398 evidence (P5 left unchanged pending package-size vs bundled-thumbnail boundary confirmation).
- 2026-12-31 — Amended P5 (and aligned G4 in `GOALS.md`) with product owner sign-off: permit compressed local bundling of fixed static attribute thumbnails (`b5a8f98` #370, `a8a3a6e` #388) with a moderately relaxed static asset budget, while keeping growing dynamic cloud catalogs strictly cloud-cached.
- 2027-01-01 — 经产品负责人确认，精简 P1–P5，结合余额检查（#411）和视频预载（#410）澄清 P4、P5。依据新手选模板沿用已有形象（#245）的做法，新增 P6 并排在 P4 前。失效后重选是新要求，修订时的[复刻逻辑](./src/domain/influencer/remake-recipe.ts)在所选记录缺失时仍会自动改选。
