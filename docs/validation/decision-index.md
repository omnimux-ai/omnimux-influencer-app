# 历史决策索引

按用户操作、对象或异常状态搜索。这里收录的是当次选择和反例，覆盖截至 `0ec317d` 的部分决定。没有命中不表示项目没有约定。当前明确要求、硬约束与后续修订优先。

## 使用与维护

1. 找到相近行后，对照市场、账号、入口、状态、触发条件及代价。查原提交和当前调用处，至少检查一个例外。只有同一决定且仍适用，才沿用参数。
2. 记录结论时注明「直接适用」「仅可类比」或「未命中」及理由。类比只提供候选，不能证明新阈值、用户意愿或授权。回到[验证流程](../feature-validation.md)补证。
3. 补录时写明操作、决定、反例、历史提交及定位符。后续改变同一选择时标明替代关系，例如 #98 与 #370。用于盲测的留出题及其答案不得加入本索引。

出处栏的简写文件名以 `src/domain/influencer/` 为根，带目录的路径从仓库根目录计算。可用 `git show 385f3ed:src/domain/influencer/pagination.ts` 查当时实现，再用 `git grep -n shouldAutoLoadUnderfilledViewport -- src` 查现行调用和用例。文件迁移时按符号及历史追踪。

## 登录、付费与版本提醒

| 查找场景 | 当时的决定 | 例外与边界 | 出处与定位 |
| --- | --- | --- | --- |
| 补同意后登录 | 真实登录先取得同意，再继续刚才触发的登录动作。 | 只续接该动作，不能推定其他操作获得授权。 | #335 `a18dd6e` `auth-gate.ts` `evaluateAuthConsentGate` |
| 登录后继续创作 | 保留当次表单与素材，登录后刷新余额，由用户再点生成。 | 会话过期才重新登录。有效会话下权限被拒绝不引导重复登录。 | #46 `3f6b7bf` `auth-gate.ts` `resolveLoginGateCopy` |
| 余额不足、提交前复查 | 有明确付费报价、无免费权益且余额未同步或初看不足时，先查新余额。确认不足在原处处理。 | 刷新期间切换账号要中止。没有报价不能据此推断免费。 | #411 `85253d2` `balance-gate.ts` `runPreSubmitBalanceGate` |
| 部分商品缺少本地报价 | 商店与目录币种不同时，缺少商店价格的档位不可用。 | 不拿另一币种补价。同币种目录有不同路径。 | #352 `bf75813` `app-billing.ts` `resolveConsistentStorePrices` |
| 恢复交易何时结束 | 有逐笔结果就按确认清单结束。仅有去重汇总时，成功类别须互斥、覆盖整批且无失败。 | 批次有两笔而只知一笔成功，不能猜哪笔可结束。 | #179 `cbad768` `app-billing.ts` `selectRestoreTransactionIdsToFinish` |
| 购买信息刷新失败 | 本机没有账号关联标记，且购买前刷新报错时，中止这次购买。 | 刷新成功但没有返回标记时，当时仍会调用商店。发起购买不代表成交。 | #390 `910f8a2` `error-observability.ts` `resolvePurchaseAppAccountToken` |
| 版本更新打断与红点 | 自动可选更新遇登录或付费弹窗等待。忽略本版撤红点，稍后提醒保留。 | 强制更新仍提示。阻塞条件只指当时列出的两类弹窗。 | #165 `67935a1` `src/stores/app-update-store.ts` `isAuthOrPaywallModalOpen` |

## 发现、筛选与反馈

| 查找场景 | 当时的决定 | 例外与边界 | 出处与定位 |
| --- | --- | --- | --- |
| 素材顺序、翻页 | 当时普通浏览每次打开生成新顺序，同次翻页沿用，搜索与精选不带随机种子。 | 重开策略后来有变，见 #370。这里只能证明客户端请求。 | #98 `9d5eb61` `src/services/api/use-public-style-catalog.ts` `shuffleSeed` |
| 重开素材、共享预热 | 同一进程会话按入口复用初始浏览种子，使预热和打开共用缓存。 | 修正 #98 的重开假设。跨会话或不同入口不保证顺序一致。 | #370 `b5a8f98` `src/services/api/public-style-browse-seed.ts` `getInitialPublicStyleBrowseSeed` |
| 分类切换、等待网络 | 切到另一分类时不冒用原分类列表。同类刷新时可以保留旧内容。 | 有完整目录时可以按目标分类在本地筛选。 | #204 `7ab9392` `explore-adapter.ts` `resolveVisibleLiveExploreTemplates` |
| 搜索需求、同页去重 | 点开搜索结果或显式提交可记录需求，零结果也算。同页同一规范词只汇报一次。 | 停顿触发搜索不等于额外上报需求。 | #228 `86ed119` `app/search.tsx` `commitQueryForHistoryAndCrawl` |
| 收藏入口、反复切换 | 有收藏才显示分类，收藏按钮放在预览页，按最终收藏状态贡献偏好。 | 收藏、取消、再收藏不额外加权。不要推广到所有事件。 | #194 `a4d8834` `template-favorites.ts` `toggleFavoriteTemplateList` |
| 减少推荐、刷新后重现 | 按编号立即从推荐和精选两组数据移除目标。同会话刷新仍过滤。 | 不连带删除其他同类内容。只确认数据处理，不推断两区必然同屏。 | #192 `aa8d01c` `src/stores/workbench-store.ts` `dislikeTemplate` |
| 自动续页、首屏不足 | 列表可加载时触底续页。初次补页默认允许内容超过视口最多 24，自动补页有次数上限。 | 已加载、仍有下一页且空闲无错才执行。视口 600 时，624 与 625 分属两侧。 | #117 `385f3ed` `pagination.ts` `shouldAutoLoadUnderfilledViewport` |
| 滚动、切换分类 | 过了分类位置后固定横栏并出现回顶按钮。深处换类时把新分类首行放到固定栏下方。 | 单分类不显示空横栏，越过推荐区开头仍可回顶。 | #241 `38eb2df` `home-scroll.ts` `resolveCategorySwitchScrollTarget` |

## 妆造、导入与素材处理

| 查找场景 | 当时的决定 | 例外与边界 | 出处与定位 |
| --- | --- | --- | --- |
| 原照局部换妆 | 普通原照仅选发型时保留原衣与原场景。明确要求换衣只解除服装约束。 | 不把这条指令推广到所有建模、预设或自由修图。 | #176 `fb2b4ee` `styling.ts` `STYLING_PRESERVE_ORIGINAL_COSTUME_ANCHOR` |
| 多图修图、能力限制 | 主体和参考共享最多 10 张，还要取模型和修图专用限制中更严格的值。 | 在线多参考须明确支持。通用栏位容量不能证明支持。 | #242 `16546da` `styling.ts` `resolveStylingImageBudget` |
| 参考图历史、合并 | 同一用途的原图可原位升级为提取图。相同远端提取地址可去重。 | 不同提取结果分开保留。不同用途不跨列表合并。 | #218 `bfc6c5a` `style-reference-history.ts` `isSameStyleHistoryEntry` |
| 妆造默认、目录页外 | 有效默认补空栏，已手选则保留。当前目录页缺默认款时，用有效资料补到目录卡首位。 | 匹配要看配色与版本。不能覆盖本次选择。 | #225 `ac9c0ef` `style-defaults.ts` `pinDefaultLiveCardFirst` |
| 视频编码预检、切清晰度 | 编码占位值 unknown、und、n/a 按缺失处理，可进后续文件校验。明确不支持的编码拦截。 | 预检不代表文件可用。切换版本缺码率时不沿用上一档。 | #96 `472382a` `research-video.ts` `normalizeResearchVideoCodec` |
| 本机导入、作品筛选 | 导入作品留在本机。全部新项都符合筛选时保留，否则切到全部。 | 进行中筛选会遮住已完成导入。链接导入仍可能需要联网。 | #116 `64213e9` `local-works.ts` `resolveNextWorksFilterAfterImport` |
| 压缩工具栏、常驻控件 | 角色设计把标题与子分类排为一行，让出预览空间。 | 保留原有操作。不能从减少一行推导可删除功能。 | #394 `f2e8d99` `src/components/character-design/CharacterDesignDock.tsx` `CharacterDesignDock` |

## 作品、交付与发布

| 查找场景 | 当时的决定 | 例外与边界 | 出处与定位 |
| --- | --- | --- | --- |
| 作品筛选、占用空间 | 收起常驻筛选栏，标题反映当前筛选，保留进行中提示。 | 多一次展开的前提是当前状态仍可见。 | #294 `36bc93a` `works-filter.ts` `resolveWorksFilterHeaderTitle` |
| 作品排版、空位与顺序 | 为配对窄卡，最多跨两张可延后的宽卡。 | 第三张宽卡即停止。作品页不跨排队或生成中的宽卡，非活跃不等于仅成功。 | #259 `0349a32` `work-preview.ts` `DEFAULT_MAX_BACKFILL_WIDE_SPAN` |
| 作品封面、首帧解码 | 已完成且有视频可用的云端成片可优先取首帧。 | 本机导入和未完成的临时视频不走这条优先路径。 | #139 `80e27a1` `work-preview.ts` `shouldPreferVideoFirstFramePreview` |
| 作品播放、预载流量 | 视口预载在无线局域网下默认最多缓存 4 条完整视频，移动流量只预缓冲首项开头。 | 离线停止网络预载。播放优先，不能把上限当作必须加载的数量。 | #410 `9d70a09` `works-video-prewarm.ts` `selectViewportWorkVideoPrewarmPlan` |
| 保存后的提示 | 正常将原片存相册时不重复提示。仅存封面、网页发起下载或打开文件时另行说明。 | 打开文件或发起下载不能证明已落入相册。 | #130 `ebc1467` `media-save.ts` `shouldShowPostSaveNotice` |
| 分享面板、复制与退出 | 主动打开模板分享面板后尝试复制。成功打开指定应用时收起面板。 | 系统取消或打开失败时保留。打开不等于发出，不证明能接受其他自动写入。 | #262 `f5dd2c3` `src/components/ui/TemplateShareSheet.tsx` `ensureCopied` |
| 管理员链接发布、排队 | 收到有效任务后可继续录入，后台同步处理进度，失败可重试。 | 入队不等于发布成功，重复链接另行反馈。 | #240 `8b0a779` `src/stores/admin-publish-store.ts` `enqueueLink` |
| 作品文案、题材来源 | 国内版可用的成片优先依据所选模板匹配题材，再考虑可靠标题线索。 | 线索不明留给用户选择，不能推断人物履历。 | #418 `21a0183` `work-caption-match.ts` `matchCaptionCategory` |
