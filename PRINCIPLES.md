# Design Principles

在[项目约束](./AGENTS.md)和已确认的需求内，遇到两难先读本页。**P1 和 P3 是必须同时满足的底线。** 其余原则按下文顺序取舍，排在前面的优先。编号只用于引用。

Agent 选最相关的 1–3 条直接决策，说明哪条优先、放弃了什么。若没有适用原则，在授权范围内先做可逆选择，再指出缺口。改动原则须经产品负责人确认。

## P1 — 费用和进度说实话

- **Rule:** 当流程顺畅和用户知情冲突时，守住用户选定的模型、画质和价格。只有同模型、同质、同价才可自动切换服务通道。状态按实际进度显示，失败时用用户的语言说明恢复办法。
- **Because:** 用户要据此决定继续等、重试还是付费。猜错一次就可能多花钱或重复提交。
- **Example:** 还在核对任务是否提交成功时，显示「核对中」。商店缺少某档本地价格时，标明该档暂不可用。
- **Rejects:** 静默换模型、混用不同币种补价，或把尚在核对的请求显示为「生成中」。

## P3 — 共用能力，分开市场

- **Rule:** 生成与存储逻辑可以共享，用户数据按版本和账号隔离。品牌、语言、登录、定价、素材和合规要求按发行版本分别处理。切换语言不切换市场。
- **Because:** 一个市场可用的登录方式、货币或角色选项，在另一个市场可能不可用或超出产品范围。
- **Example:** 国内版只提供女性角色素材。海外版已批准的扩展选项仅限角色设计页，首页和拍同款仍遵守女性创作边界。
- **Rejects:** 为复用一份目录把海外扩展选项搬到国内版，或让海外版切换中文后出现国内登录入口。

## P6 — 让用户持续创造同一个她

- **Rule:** 当一次性出片和持续塑造角色冲突时，优先让用户保留、调整和复用自己选定的女主角。是否换人由用户决定，主动清空就留空。创作需要的形象失效且无法恢复时，生成前请用户重选。
- **Because:** 用户这次花时间打磨的形象，应该能成为下次创作的起点。
- **Example:** 如果只能做一件事，先让同一位女主角能拍不同模板，再扩充热门模板库。从穿搭换到舞蹈，动作、服装和场景都可以变，用户仍能认出自己选的人。
- **Rejects:** 每次换模板都要求重新上传，或为了少点一步，擅自把失效的形象换成默认形象或列表第一位。

## P4 — 先体验，再学习

- **Rule:** 当完整讲解功能会推迟第一次创作时，用可靠的默认设置让用户先做出自己的第一份可用作品。保留必要的选择、授权和费用确认，沿用熟悉的原生交互，进阶选项按需展开。异步任务通过提交前检查且可追踪后，统一进「作品」看进度和结果。只有需要同屏对比的超清操作可留在原页。
- **Because:** 看到自己的作品后，用户更容易判断想改什么、哪些参数值得学。
- **Example:** 新用户可先逛模板，用一张照片生成首张形象，需要更多角度时再了解三视图和六视图。拍同款时若已确认余额不足，就留在原处处理。
- **Rejects:** 把完整建档或参数教程设为首拍前提，用模板样片冒充用户作品，或让每个工具各做一套等待页和结果页。

## P2 — 成片效果优先于功能数量

- **Rule:** 当改善成片和增加玩法只能选一项时，先解决人物不像、动作不自然、妆造走样等影响作品使用的问题。展示时保留原始比例和完整主体，避免杂边和遮挡。
- **Because:** 如果换个角度就认不出女主角，再多玩法也很难拍出一组能连起来看的作品。
- **Example:** 在修复转身时五官走样和新增十种特效之间，先修转身。选妆造、五官和场景时用真实效果图，横版多视图放进竖卡也要让用户看全每个角度。
- **Rejects:** 用更多特效掩盖人物失真，为铺满卡片裁掉侧面照、拉长人物、用角标遮脸，或只给妆容名称和色块。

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
- 2027-01-01 — 经产品负责人确认，结合形象复用（#170）、首张形象引导（#223）和多视图防拉伸（#380），将 P6 扩展为持续创作同一女主角，P4 优先首作体验，P2 优先成片效果。P1、P3 作为共同底线，其余依次为 P6、P4、P2、P5。
