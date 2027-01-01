# Research: 作品描述能否让创作者更快发出适合当条视频的文案？

- **Date:** 2027-01-01
- **Verdict:** adapt
- **Ask from:** 国内版作品发布体验评估

## Claim

与平时手写相比，从打开作品详情到把正确的文案填入目标平台草稿，配对中位耗时降低至少 30%，完成率不下降。至少 70% 的任务可直接使用首稿或仅轻改，画面事实或发言身份错配率不超过 5%。这些是建议的实验门槛，真实基线未测。

## Principles check

[P4、P6、P3](../../PRINCIPLES.md) 分别要求减少打断、保留选定的女主角、按市场和账号隔离。保留无必填项的一键出稿。女主角本人发动态、创作者介绍她，两种口吻都合理。只在用户需要时切换。角色履历可以稍后由用户提供，无需从模板推断年龄或职业。

## Goals check

[G1、G2、G3](../../GOALS.md) 约束创作契约、版本隔离与体验。既有测试通过只能验证工程行为。项目当前没有发布耗时、文案采纳或外部传播的基线。实验须保留现有免费路径、可编辑和手选题材，不隐式上传成片。以下结果未用于修改项目目标。

## Cheapest falsifying check

先查[作品预览](../../src/components/ui/WorkPreviewModal.tsx)、[文案弹层](../../src/components/works/WorkCaptionSheet.tsx)、[匹配](../../src/domain/influencer/work-caption-match.ts)与[生成规则](../../src/domain/influencer/work-caption.ts)。再测连续使用。预设标准为同题材十条中至少九条文案不同，至少八成测试组达标。若过半组未达标，优先改变生成策略。若基础出稿不可用，停止沿用该路径。通过离线筛查后仍须做创作者实测。

在版本 `21a01834d040f49f75b0399cda181c7ec5835e3b` 的仓库根目录，运行以下可公开复现的边界测试。模拟用户手选题材且没有可信标题线索，覆盖全部题材、两个平台和十个不同作品编号。两列计数依次是不同首稿数和换稿后全部不同文案数。

```sh
bun -e '
import { buildWorkCaptions } from "./src/domain/influencer/work-caption";
import { CAPTION_CATEGORIES } from "./src/domain/influencer/work-caption-match";
for (const p of ["douyin","xiaohongshu"]) for (const c of CAPTION_CATEGORIES) {
  const rows = Array.from({length:10}, (_, i) => buildWorkCaptions(c, "", p, "work-"+i));
  const distinct = xs => new Set(xs.map(x => JSON.stringify(x))).size;
  console.log(p, c, distinct(rows.map(xs => xs[0])), distinct(rows.flat()));
}'
```

## Evidence

- **代码观察**　已识别题材时，从详情到复制抖音描述最少三次点击，小红书复制全部四次。未匹配再选一次题材。复制全部将标题和正文拼在一起，外部平台仍需正确填入各字段。关闭弹层会清除编辑。此路径没有外部发布或播放结果回执。
- **实测**　上面 20 组各有 3 条不同首稿，遍历换稿也各只有 3 条。达标 0 组。这里测的是无标题线索这一条路径，不能当作全部作品的发生率。
- **解释**　对偶发用户，快速起草有价值。对连续运营者，改变出稿次序解决不了候选总量和画面细节不足的问题。现有输入仅有题材、标题、平台和作品编号，无法核对成片中的造型变化。高互动原帖也无法回答换一句文案会多带来多少播放。

## Verdict and next step

保留短稿与平台分栏。先验证能否记住上次的发布选择和编辑稿，并用成片中可确认的一个动作写出有区别的开头。近稿避重以同账号、同平台的已采用内容为准。不要把生成、复制和发布混作同一结果。

先让创作者用相近难度的不同成片交叉完成手写和工具辅助任务，平衡顺序，计入查找入口、重写和跨应用粘贴。先记完整基线，再按上述门槛判断。另行获得授权后，在同账号、同平台、同题材内随机安排不同作品使用手写稿或辅助稿，固定观察七天，比较超过各账号历史同题材播放量第 90 百分位的比例，同时观察完播率和每千播放有效互动。未经实测，不作流量提升承诺。
