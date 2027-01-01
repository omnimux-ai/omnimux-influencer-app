# 单条成片直达抖音发布页

**调研于 2027-01-01，项目尚未接入。** 国内版女创作者选中自己的成片后，可通过抖音 Open SDK 请求跳过裁剪和编辑，直接进入抖音主版发布页。创作者仍可修改描述、取消或手动发布。打开抖音、看到发布页和发布成功需要分别验证。后续开发可调用 [`$douyin-direct-publish`](../.agents/skills/douyin-direct-publish/SKILL.md)。

## 兼容性与证据

| 原生端 | 抖音客户端要求 | SDK 依据 | 怎样请求直达 |
| --- | --- | --- | --- |
| Android | [发布指南][android]列明最低 `14.8.0`，单个本地视频 | [更新记录][android-history]从 `0.1.6.0` 引入直达。接入示例与本文核对版本为 `0.2.0.11` | 先检查 `isAppSupportShareToPublish()`，通过才设置 `Share.Request.shareToPublish = true` |
| iOS | [发布指南][ios]标注抖音 14.7 版本以上，[旧版指南][old-ios]还明确单视频 | 官方未列出直达功能最早的 iOS SDK 版本。本文核对 `DouyinOpenSDK 4.2.6`，该包要求 **iOS 15.0** 起 | 显式设置 `landedPageType = DouyinOpenSDKLandedPagePublish`，Swift 为 `.publish` |

- **极速版。** [旧 Android 指南][old-android]明确要求主版，后续 [Android 0.1.9.4][android-history] 和 [iOS 4.1.0][ios-history] 已记录极速版支持。公开说明未单独确认极速版跳过编辑的条件。本方案只覆盖主版，不能由一般分享支持推断直达可用。
- **素材范围。** Android 发布指南的单视频示例与参数表中另提的新版图片分享属于不同接入场景。这里仅处理一个视频，图片、图文混排和多段视频不取首项代发。[H5 投稿][h5]另有场景权限、签名与版本要求，原生端不拼接 H5 链接。
- **预填文案。** [Android][android] 和 [iOS][ios] 都把标题能力标为抖音 `21.3.0` 起，标题总长度上限为 500。若需要带入作品描述，单独验证标题、话题和用户修改，不要用直达门槛推断可预填。
- **证据层级。** 下文 Java 片段用 Android API 36 和官方 `0.2.0.11` 依赖编译通过，Swift 片段用官方 `4.2.6` 通过类型检查。目标应用资质、控制台授权、实际落地页和发布结果均未验证。

## 先查投稿资格

1. 按[发布能力使用规范][policy]确认主体、应用状态、类别和用途。目前 SDK 投稿面向已转正的移动应用，开放类别含创作工具、社区、硬件配套和游戏。个体工商户不再开放，企业需注册资本至少 50 万元且注册满一年。准备创作者本人制作并主动分享作品的流程截图，排除商品推销、诱导分享、导流水印和搬运内容。
2. 在对应应用申请「发布内容至抖音」并核实 `aweme.share`。抖音 `30.5.0` 起转发到日常另用 `aweme.forward`。本流程只做投稿。核对 iOS Bundle ID、Android 包名及实际安装包签名与登记信息一致，区分调试签名和发行签名。
3. 依[开发者使用规范][privacy]披露所用 SDK 和数据用途，用户同意隐私政策后再初始化。按操作申请必要的媒体权限。客户端只接入公开配置，不嵌入服务端密钥。
4. [开发者使用规范][privacy]第三部分第 4 条将服务限定在中国大陆，要求采取合理技术措施限制区域外的终端和用户。国内发行版也可能在境外使用，接入前需核实实际服务地区的判断依据和限制措施。此处不预设需要新增定位权限。

**AI 成片还需主动声明。** 根据[抖音内容标识使用规范][ai-label]和[标识办法第十条][ai-rules]，创作者发布 AI 生成合成的作品时，应使用抖音提供的声明功能。保留已有内容标识，按[平台指引][ai-notice]在发布页找到自主声明并选择「内容由 AI 生成」。入口位置以当前客户端为准。未验证 SDK 能否预填该项，视频标题或话题不能替代声明。

## 仓库接入点

| 当前路径 | 后续开发要点 |
| --- | --- |
| [作品列表](../app/works.tsx)和[成片预览](../src/components/ui/WorkPreviewModal.tsx) | 从选中作品进入。用 [`resolveTaskSaveTarget`](../src/domain/influencer/media-save.ts) 解析来源，另核对作品已完成、归属与发布权、实际媒体类型和本地可读性。只有远程地址时先下载并校验。 |
| [保存到相册](../src/services/api/media-save-service.ts) | 现有原生保存流程只返回 `photo_library`，结束后清理下载临时文件。iOS 需在创建或选择资产时拿到真实标识，Android 需独立管理分享文件的可读期限。 |
| [模板分享目标](../src/domain/influencer/template-share.ts)和[链接分享服务](../src/services/share/template-share-service.ts) | `snssdk1128://` 只打开应用，不能带成片直达。保留链接分享和[外部素材导入](../src/native/share-intake.ts)现有行为。 |
| [Expo 配置](../app.config.ts)、[国内版原生插件示例](../scripts/expo/with-wechat-opensdk.cjs)和[回跳路由](../app/+native-intent.tsx) | 建议用独立 Expo 原生模块与配置插件，仅国内版链接和注册。回跳只消费本 SDK 的 URL，保留微信和其他深链。海外版不带依赖、权限或入口，Web 和 Expo Go 不冒充支持。 |

## Android 接入

按[接入指南][android-access]从官方 Maven 仓库引入同版本的 `com.bytedance.ies.ugc.aweme:opensdk-china-external` 和 `opensdk-common`，配置宿主服务和初始化。下载页示例仍写 `0.2.0.9`，核对接入页与变更记录后再锁版。

- Android 11 起注意包可见性。单独核实主版 `com.ss.android.ugc.aweme` 已安装且版本达标，版本号按数字分段比较。`0.2.0.11` 的公开 `share(request)` 未提供指定主版的参数，能力检查也不能证明实际目标。共装多个版本时，无法确认目标就不走直达。
- 准备一个 MP4，像素格式 YUV420P 或 YUVJ420P，时长不超过 60 分钟，短边小于 2160、长边小于 4096。按 [FileProvider 指南][provider]把专用目录中的视频转为 `content://` URI，只给主版临时读权限。不要传应用私有路径、`file://` 或网络链接。
- 用 `DouYinOpenApiFactory.create(activity)` 创建实例。以下片段假定调用方已核实主版、文件和 URI，收到 `false` 时说明能力不足或发送失败，应提示用户，不再尝试普通分享。示例不负责管理授权和清理。

```java
import com.bytedance.sdk.open.aweme.base.MediaContent;
import com.bytedance.sdk.open.aweme.base.VideoObject;
import com.bytedance.sdk.open.aweme.share.Share;
import com.bytedance.sdk.open.douyin.api.DouYinOpenApi;
import java.util.ArrayList;

final class DouyinPublish {
    static boolean send(DouYinOpenApi api, String contentUri) {
        if (api == null || !api.isAppSupportShareToPublish() || !api.isShareSupportFileProvider()) {
            return false;
        }
        VideoObject video = new VideoObject();
        video.mVideoPaths = new ArrayList<>();
        video.mVideoPaths.add(contentUri);
        Share.Request request = new Share.Request();
        request.mMediaContent = new MediaContent(video);
        request.shareToPublish = true;
        return api.share(request);
    }
}
```

调用前向主版授予该 URI 的 `FLAG_GRANT_READ_URI_PERMISSION`。发送失败时立即收回授权。成功交接后须留出读取时间，回跳或超时后按实际读取生命周期回收授权和临时文件，不能在启动抖音后立刻删除。

## iOS 接入

按[接入指南][ios-access]配置 CocoaPods、`LSApplicationQueriesSchemes`、回跳 URL Scheme、`DouyinAppID` 和相册权限说明。使用 `DouyinOpenSDKApplicationDelegate` 处理冷启动及热启动回跳。现有模板分享的查询白名单不能替代整套配置。

- 先取得系统相册中这一条视频的 `PHAsset.localIdentifier`。若必须写入相册，先告知用户，避免重复保存。核实资源未删除、已从 iCloud 下载、抖音有权读取。
- [本项目锁定的版本](../bun.lock)为 `expo-media-library 58.0.15`。该版本 iOS 的 `Asset.create` 返回的 `Asset.id` 形如 `ph://<localIdentifier>`。复用保存流程时保留返回对象，确认前缀后仅去掉 `ph://`，保留标识中的全部路径段。不要把文件 URI 或带前缀的值交给抖音。
- `4.2.6` 的 `DouyinOpenSDKShare.h` 通用注释建议视频总时长大于 3 秒、宽高比在 1/2.2 到 2.2 之间，临界值需真机复核。
- `DouyinOpenSDKObjects.h` 定义了只尝试主版的 `DouyinOpenSDKTargetDouyinApp`。明确指定投稿、视频、发布页和目标应用。安装检查无法验证发布页能力，本版未见与 Android 同名的直达检测方法。

```swift
import DouyinOpenSDK

func makeVideoPublishRequest(localIdentifier: String) -> DouyinOpenSDKShareRequest {
    let request = DouyinOpenSDKShareRequest()
    request.targetApp = .douyinApp
    request.shareAction = .typePublishMedia
    request.mediaType = .video
    request.localIdentifiers = [localIdentifier]
    request.landedPageType = .publish
    request.publishStory = false
    return request
}
```

调用 `request.send(complete:)`，对应 Objective-C 的 `sendShareRequestWithCompleteBlock:`。同步返回值只说明请求是否有效。用户留在抖音时，完成回调可能一直不触发。

## 回调与故障定位

| 观察到的现象 | 可以得出的结论与下一步 |
| --- | --- |
| 发送返回成功、应用切到后台 | 记录已发起。仅靠这些信号无法判断是否跳过编辑。真机核对实际打开的客户端、首个创作页面与视频内容。 |
| Android 回跳 | 注册 `.douyinapi.DouYinEntryActivity` 或指定 `callerLocalEntry`。将 Intent 交给 `handleIntent`，在 `IApiEventHandler.onResp` 区分分享响应，读取 `errorCode` 和 `subErrorCode`。用户留在抖音时另有广播机制。 |
| iOS 回跳 | 读取 `isSucceed`、`errCode` 和 `shareState`。回到应用却没有回调时，检查 URL 分发、初始化时机和冷启动处理。 |
| 两端细分码 | `20003` 查应用登记及投稿权限，`20005` 查相册访问，`20007/20011/20012` 查视频时长、尺寸与格式。`20013` 是取消，`20015` 在 Android 表示草稿，iOS 还可能表示账号不允许发布。 |
| 没有结果或重复回跳 | 未知状态不自动重发。按账号、作品和单次请求关联，忽略重复或过期回调，防止切换账号后串单。 |

**可选的服务端确认。** 若产品需要追踪成功投稿，先核实[查询视频发布结果][share-id]与[事件列表][events]所列的 `aweme.forward` 和实际订阅权限。由服务端在分享前获取一次性关联用的 `share_id`（有效期一小时，`need_callback=true`），经已有网关边界传给 Android `mState` 或 iOS `state`。按 [Webhooks 指南][webhooks]校验来源、去重，匹配 `create_video` 事件中的 `share_id` 和 `item_id`。该通知不能证明审核通过或公开可见。查询文档的请求方法表写 POST，示例却用 GET，实施前需单独核实，不能据此自动轮试或在客户端直连。

## 真机验收清单

默认使用获准的女性创作者测试成片，停在发布页后取消。记录系统、SDK、抖音版本、共装情况、素材参数、首个创作页面及脱敏结果。测试发布和修改平台配置另需明确授权。

| 场景 | 通过条件 |
| --- | --- |
| 主版达标，单条本地成片或已下载的远端成片 | 两端分别确认主版直接展示同一条视频的发布页，未经过裁剪或编辑，用户可取消。只打开首页或进入编辑页均不算直达。 |
| AI 生成合成的作品 | 两端确认直达后能完成自主声明并取消。若无法添加 AI 标识，该版本的 AI 成片投稿验收不通过，即使满足直达最低版本。 |
| 未安装、仅极速版、主版低于门槛、能力检查失败 | 不承诺直达，不擅自改用其他客户端或编辑页。说明原因，保留主动保存相册的路径。 |
| 主版与极速版共装，含旧主版配新版极速版 | 验证实际目标与能力判断一致，只有可确认的合格主版才走直达。 |
| 多段视频、图片、文件损坏、下载失败、相册拒绝、授权失效 | 不提交无效素材，不扩大权限，用户可修复后重试。 |
| 取消、草稿、留在抖音、冷启动回跳、重复通知 | 按证据区分结果，不误报已发布，不重复发送。 |
| 国内版在中国大陆以外使用 | 不调用抖音 SDK 服务，普通保存相册功能仍可用。 |
| 海外版、Web、原有模板链接分享及登录回跳 | 国内 SDK 未进入海外包，其他功能保持原行为。 |

## 官方链接索引

| 要核对的问题 | 官方来源 |
| --- | --- |
| 资质、申请与用户同意 | [创建应用][create]、[上线转正][online]、[发布能力使用规范][policy]、[Open SDK 开发者使用规范][privacy] |
| AI 作品声明 | [抖音内容标识使用规范][ai-label]、[抖音 AI 内容标识功能公告][ai-notice]、[人工智能生成合成内容标识办法][ai-rules] |
| Android 参数、依赖、媒体权限与版本 | [发布][android]、[接入][android-access]、[FileProvider][provider]、[下载和更新历史][android-history] |
| iOS 参数、相册、回跳及 SDK 包 | [发布][ios]、[接入与官方包下载][ios-access]、[更新历史][ios-history] |
| 官方示例与相邻场景 | [字节跳动双端示例][demo]、[H5 投稿][h5] |
| 回传与归因 | [查询视频发布结果][share-id]、[Webhooks 概述][webhooks]、[事件列表][events] |
| 历史说法溯源 | [旧 Android 分享指南][old-android]、[旧 iOS 分享指南][old-ios]。只用于核对版本演变。 |

[create]: https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/app-mgmt/create-mobile-and-web-app
[online]: https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/app-mgmt/pub-app
[policy]: https://developer.open-douyin.com/docs/resource/zh-CN/dop/operation-standard/platform-capabilities/useclue
[privacy]: https://developer.open-douyin.com/docs/resource/zh-CN/dop/operation-standard/platform-capabilities/douyin-open-sdk-developer-standard
[ai-label]: https://trust.douyin.com/article/7151778480801102
[ai-notice]: https://trust.douyin.com/article/69831756697378034
[ai-rules]: https://www.cac.gov.cn/2025-03/14/c_1743654684782215.htm
[android]: https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/sdk/mobile-app/share/android
[android-access]: https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/sdk/mobile-app/access/android
[provider]: https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/sdk/mobile-app/share/fileprovider
[android-history]: https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/sdk/mobile-app/sdk-download/android
[ios]: https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/sdk/mobile-app/share/ios
[ios-access]: https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/sdk/mobile-app/access/ios
[ios-history]: https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/sdk/mobile-app/sdk-download/ios
[demo]: https://github.com/bytedance/DouyinOpenPlatformDemo
[h5]: https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/sdk/web-app/h5/share-to-h5
[share-id]: https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/openapi/video-management/douyin/search-video/video-share-result
[webhooks]: https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/webhooks/summarize
[events]: https://developer.open-douyin.com/docs/resource/zh-CN/dop/develop/webhooks/event-list
[old-android]: https://open.douyin.com/platform/resource/docs/develop/share/android
[old-ios]: https://open.douyin.com/platform/resource/docs/develop/share/ios/
