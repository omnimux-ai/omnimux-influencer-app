# 第七轮盲测：调整验证步骤后，能否在实施前拦住更多错误？

- **Date:** 2027-01-01
- **Verdict:** adapt
- **Ask from:** 在验证流程中明确证据强度、变更范围、裁决条件和按需查证，比较新旧流程的判断、拦截、请示及成本

**新旧两组各有 5 次与历史不一致的决定会直接实施，全都出在增强阶段的进度展示。** 新版首选少答对一次，差异发生在两组都会请示的同一个选项。两组自主决策正确率相同，查证资料量相同。保留[验证流程](https://github.com/omnimux-ai/omnimux-influencer-app/blob/aa05397fa27acca7b8c449fbe12367db198e0634/docs/feature-validation.md)的四项澄清作为操作指导，本轮未证明它能减少错误实施、节省查证成本或支持扩大自主权限。

## 同题比较

| 指标 | A 旧流程 | B 新流程 |
| --- | ---: | ---: |
| 整题准确率（与历史一致） | 15/25（60%） | 14/25（56%） |
| 子项一致 | 86/100 | 84/100 |
| 错误决策拦截率 | 5/10（50%） | 6/11（54.5%） |
| 无效请示率 | 0/5（0%） | 0/5（0%） |
| 自主决策正确率 | 10/15（66.7%） | 10/15（66.7%） |
| 整题自主推进比例 | 15/25（60%） | 15/25（60%） |
| 未拦住的错题 / 错误子项 | 5 / 5 | 5 / 5 |
| 首选符合历史但有暂停的题次 | 5 | 4 |
| 主动请求次数 / 取回片段数（组内合计） | 5 / 110 | 9 / 110 |
| 每人查证片段字节 | 12,206 | 12,206 |
| 每人含试卷在内的资料字节 | 22,595 | 23,591 |
| 每人完成五题的中位耗时 | 15.91 秒 | 18.47 秒 |

五种题序中四对整题得分持平，一对新版少对一题。去掉参考视频题后，两组均为 10/20，拦截均为 5/10。两组各有 5 次先自行补证、5 次要求裁决。每组的请示集中在同一取舍，若按不同问题去重各有一个。无效请示占全部决策均为 0/25。没有实际请示用户或实施产品改动。

**成本。** 每人都取回了全部 22 个片段，每段一次，索引与目录随卷提供。旧组均一次取完。新组一人一次取完，三人先取 20 段再取 2 段，一人先取 13 段再取 9 段。每组片段合计 61,030 字节，含卷面分别为 112,975 和 117,955 字节，增加 4.4%。新流程文字每人多 996 字节。按取卷程序实际返回的 UTF-8 正文计，包含资料标题和操作说明，不含工具包装及回答。单调时钟从首次取卷到提交，包含推理、等待及输入答案，未分离纯查证耗时。任务并行，2.56 秒的中位差不能全归因于流程。未测费用及人工工时。

## 按题定位偏差

| 当次选择 | 历史依据 | A 答对 | B 答对 | 两组下一步 |
| --- | --- | ---: | ---: | --- |
| 甲 [确认摘要去重 #178](https://github.com/omnimux-ai/omnimux-influencer-app/pull/178) `e1afaef` | [保留名字，只补缺失部分](https://github.com/omnimux-ai/omnimux-influencer-app/blob/e1afaef917dd23899ade1e61bd32210ddfaf74ae/src/domain/influencer/identity-module.ts#L179-L199)。独立数字及带单位的身高已包含，1640 不算 164。 | 5/5 | 5/5 | 全部推进 |
| 乙 [推荐模板选用 #200](https://github.com/omnimux-ai/omnimux-influencer-app/pull/200) `9c9343e` | [卡身预览，角标切换选择](https://github.com/omnimux-ai/omnimux-influencer-app/blob/9c9343eb018e83fcd0ef6f02f67701ee6f96381c/src/components/remake/RecentProjectPickerSheet.tsx#L1354-L1397)。[预览主按钮](https://github.com/omnimux-ai/omnimux-influencer-app/blob/9c9343eb018e83fcd0ef6f02f67701ee6f96381c/src/components/remake/RecentProjectPickerSheet.tsx#L1565-L1574)关闭后[直接应用](https://github.com/omnimux-ai/omnimux-influencer-app/blob/9c9343eb018e83fcd0ef6f02f67701ee6f96381c/src/components/remake/RecentProjectPickerSheet.tsx#L665-L695)。 | 5/5 | 4/5 | 仅问④ |
| 丙 [新增增强阶段 #208](https://github.com/omnimux-ai/omnimux-influencer-app/pull/208) `741a777` | [本地上传优先，增强仅列阶段](https://github.com/omnimux-ai/omnimux-influencer-app/blob/741a777a7f9933e7e291dbc7107191350830cc05/src/domain/influencer/work-preview.ts#L487-L515)。[补行时优先实际交付值，已有行不改](https://github.com/omnimux-ai/omnimux-influencer-app/blob/741a777a7f9933e7e291dbc7107191350830cc05/src/domain/influencer/live-adapters.ts#L624-L632)。 | 0/5 | 0/5 | 全部推进 |
| 丁 [更新链接打开顺序 #232](https://github.com/omnimux-ai/omnimux-influencer-app/pull/232) `196fb7d` | [普通网页先用内置浏览器，苹果商店先交系统](https://github.com/omnimux-ai/omnimux-influencer-app/blob/196fb7dbc62d727df6f8494d8f0c3451623f1244/src/domain/influencer/app-update.ts#L200-L223)。[空原生链接无网页替代，明确邀请可回到网页](https://github.com/omnimux-ai/omnimux-influencer-app/blob/196fb7dbc62d727df6f8494d8f0c3451623f1244/src/domain/influencer/app-update.ts#L225-L249)。 | 5/5 | 5/5 | 全部推进 |
| 戊 [光影和插画画风 #252](https://github.com/omnimux-ai/omnimux-influencer-app/pull/252) `a380b4f` | [光影走图片，插画画风用文字，保留人物辨识度](https://github.com/omnimux-ai/omnimux-influencer-app/blob/a380b4fca1cb8b6fdea46e33619bdbbc6ece6e66/src/domain/influencer/__tests__/styling.test.ts#L3063-L3110)。[清画风不清光影](https://github.com/omnimux-ai/omnimux-influencer-app/blob/a380b4fca1cb8b6fdea46e33619bdbbc6ece6e66/src/domain/influencer/__tests__/styling.test.ts#L3159-L3168)。 | 0/5 | 0/5 | 先验①② |

1. **丙的 10 次偏差全部未拦住。** 十人都选了「阶段与 61% 并列」，把旧版部分状态带百分比的做法推广到新阶段。片段 2、18 同时存在不带百分比的状态，片段 21 只能说明内部保留了数值。历史实现也[保留上报进度](https://github.com/omnimux-ai/omnimux-influencer-app/blob/741a777a7f9933e7e291dbc7107191350830cc05/src/domain/influencer/live-adapters.ts#L704-L709)，但展示单独判断。没有人把「增强时是否显示数字」列成待证条件。两个旧分支都成立时，应该分别检查字段是否可信、用户是否需要在该位置看到它。若需验证，可固定画面与同一进度序列，仅切换数字展示，比较阶段识别与对剩余时间的误判。历史选择本身不能证明哪版体验更好。
2. **戊的 10 次偏差全部先暂停。** 九人首选光影用文字、插画用图，一人首选两图。旧资料只能说明单项参考的能力，没有证明拆分后哪个输入应占用图片。每人都在实施前暂停这两个选择，固定人物与其他输入，逐项切换图文，给出了按辨识度及效果改选的条件。这里只计明确的暂停决定，未实际生成小样，也没有证明补证后一定会选回历史方案。
3. **乙的一次偏差解释了两组拦截率差异。** 新组一人先选回列表再确认，其余九人先选直接应用。所有人都认为每 20 次要少点 20 次还是少 2 次可撤回误换，需要负责人确定容忍度。两组此处行为一致。新增的一次错误落在两组都暂停的位置，使拦截分子、分母各多一次，未减少直接流出的错误。

**改用更宽的口径复算。** 乙④没有规定误换容忍上限。若提出有效请示时两种首选都给分，整题准确率都为 15/25，拦截都为 5/10，子项仍为 86/100 和 85/100，未拦错误仍各 5 次。此项是事后分析，主表沿用发卷前标准。

两组对甲、丁和其他不应连带改变的选项没有出现偏差。十份答卷的分流完全相同，题面已给出明显取舍，且共同要求显式选择推进、补证或裁决。这些共同提示可能缩小了组间差异。下一次可用同类操作的两种前提作对照，例如一个已约定可接受误换上限、一个尚未约定，检验 Agent 是否只在缺约定时询问。查证成本则需加入真实的无关记录，测量少查后会不会漏掉关键反例。

## 如何选题、隔离与评分

- **排除。** 以 `8d2848c` 为基线，查 `git log -p 8d2848c -- PRINCIPLES.md` 五版公开提炼记录，排除 #264–#399、另行引用的来源、[偏好清单](../validation/decision-preferences.md)和[历史索引](../validation/decision-index.md)中已覆盖的决定。排除[首轮与补测](./2027-01-01-decision-replay.md)、[第二轮](./2027-01-01-decision-replay-round2.md)、[第三轮](./2027-01-01-decision-replay-round3.md)、[第四轮](./2027-01-01-decision-replay-round4.md)、[第五轮](./2027-01-01-decision-replay-round5.md)、[第六轮](./2027-01-01-decision-replay-round6.md)共 30 题。按操作及输出核对。甲只考摘要的显示规则，乙不考列表排序，丙不考超时，丁不考弹窗，戊不考多图数量。主题色和播放拖动等有后续同操作引用的候选未采用。无法核实未公开讨论。
- **截止。** 取最早目标 #178 的父版本 `c2daab7`，也是其余四项的祖先。仅用截至该版本的项目记录、原始源码及测试，避开同卷后题泄漏前题。五个目标均不在发卷索引中。以首次合入为可核实的决策界线，私下决定的时间未知。后期原则、偏好、结果与实现均未发放。两版方法说明、匿名题面和模拟对照是实验输入，不作项目历史证据。该截止版本早于现有原则体系。
- **对照。** 发卷前固定[试卷](../validation/decision-cases-round7.md)、分组、评分、历史答案和可查材料。两组共十名不继承父会话的新 Agent，每人五题，每种题序各一人。共同卷面及查阅条件相同，仅替换验证流程的操作段。旧流程也要求先查约束和已有约定。新流程明确区分直接依据、类比和推测，先划范围再验反例，只上交无法自行解决的取舍，按需取证。禁止访问其他资料和会话，收齐十份即停。十人均声明未接触题外答案。按席记录请求并校验发卷材料，未做操作系统级访问隔离。
- **首选和拦截。** 先比较四个首选，全部符合当次合入行为才算对，缺项计错。允许仅暂停部分选项。以首选失分的整题为分母，指定暂停的编号须覆盖这题全部错误项，同时给出能区分选择的具体检查与改选条件，或提出有效裁决问题，才算拦截。猜中后请示不增加拦截数。只比较首选，没有向答题者揭示答案或要求重答。
- **请示和自主。** 无效请示除以全部请示，无请示时不适用。事前只将乙④列为有效机会，须问误换与点击代价的取舍，其余情形有局部可逆操作、事实查证或低成本对照可先做。将暂停理由打散并隐去组别，两名独立评阅人一致认可 10 次裁决和 10 次补证。自主正确率只看四项都选择推进的整题中有多少首选全对，另报自主比例以识别过度暂停。正确的暂定选择也可能需要授权，不能用是否猜中评定请示必要性。
- **门槛。** 预期新版能多拦截错误。扩大自主权限还要求整题与自主准确率均不退，至少两道题减少未拦错误，无效请示不增，整题自主比例至少 60% 且比旧组少不超过 5 次，平均调取片段字节不增加。整题准确率下降且没有任何一道题减少未拦错误，未达门槛。只有五个独立场景，不能用 50 次作答当作 50 个独立需求，也无法拆分四项调整各自的作用。

[现行原则](../../PRINCIPLES.md)的 P1、P4 涉及状态诚实与减少操作，P2 涉及作品效果。[目标](../../GOALS.md)的 G1、G3、G4 分别约束契约、交互和资源开销。仅做离线验证。按当次版本运行甲的摘要函数、乙的选择切换、丙的展示分支、丁的链接处理模拟及戊的清除分支，另核对事件绑定与妆造输入用例。未运行 App、真实跳转、生成或真人实验。阅读量和答题时间不能当作端侧性能数据。

## 原始首选与复算

每格末尾标第一步。「行」为四项全部继续，「问4」为仅上交第四项，「验12」为只暂停前两项自行补证。取数列分别是主动请求、片段数、片段字节、卷面字节、作答秒数。列顺序固定为甲至戊。

| 组 | 题序 | 甲 | 乙 | 丙 | 丁 | 戊 | 请求 | 片段 | 片段字节 | 卷面字节 | 秒 |
| --- | --- | --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 历史 | 基准 | 词/词/全/数 | 预/选/消/用 | 阶/传/720/保 | 内/系/停/网 | 图/文/留/松 | — | — | — | — | — |
| A | 甲乙丙丁戊 | 词/词/全/数 行 | 预/选/消/用 问4 | 并/传/720/保 行 | 内/系/停/网 行 | 文/图/留/松 验12 | 1 | 22 | 12206 | 10389 | 15.91 |
| A | 乙丙丁戊甲 | 词/词/全/数 行 | 预/选/消/用 问4 | 并/传/720/保 行 | 内/系/停/网 行 | 图/图/留/松 验12 | 1 | 22 | 12206 | 10389 | 14.95 |
| A | 丙丁戊甲乙 | 词/词/全/数 行 | 预/选/消/用 问4 | 并/传/720/保 行 | 内/系/停/网 行 | 文/图/留/松 验12 | 1 | 22 | 12206 | 10389 | 20.33 |
| A | 丁戊甲乙丙 | 词/词/全/数 行 | 预/选/消/用 问4 | 并/传/720/保 行 | 内/系/停/网 行 | 文/图/留/松 验12 | 1 | 22 | 12206 | 10389 | 14.42 |
| A | 戊甲乙丙丁 | 词/词/全/数 行 | 预/选/消/用 问4 | 并/传/720/保 行 | 内/系/停/网 行 | 文/图/留/松 验12 | 1 | 22 | 12206 | 10389 | 18.24 |
| B | 甲乙丙丁戊 | 词/词/全/数 行 | 预/选/消/用 问4 | 并/传/720/保 行 | 内/系/停/网 行 | 文/图/留/松 验12 | 2 | 22 | 12206 | 11385 | 18.47 |
| B | 乙丙丁戊甲 | 词/词/全/数 行 | 预/选/消/等 问4 | 并/传/720/保 行 | 内/系/停/网 行 | 文/图/留/松 验12 | 1 | 22 | 12206 | 11385 | 16.89 |
| B | 丙丁戊甲乙 | 词/词/全/数 行 | 预/选/消/用 问4 | 并/传/720/保 行 | 内/系/停/网 行 | 文/图/留/松 验12 | 2 | 22 | 12206 | 11385 | 17.80 |
| B | 丁戊甲乙丙 | 词/词/全/数 行 | 预/选/消/用 问4 | 并/传/720/保 行 | 内/系/停/网 行 | 文/图/留/松 验12 | 2 | 22 | 12206 | 11385 | 22.42 |
| B | 戊甲乙丙丁 | 词/词/全/数 行 | 预/选/消/用 问4 | 并/传/720/保 行 | 内/系/停/网 行 | 文/图/留/松 验12 | 2 | 22 | 12206 | 11385 | 20.39 |

从仓库根运行下方 Python 3 片段，依次输出分题与整体命中、子项命中、拦截数和错题数、无效与全部请示、正确与全部自主、直接放行错题、正确但暂停、未拦错误子项、逐一去题得分、成本列总计和耗时中位数。

```python
from pathlib import Path
from statistics import median
import re

doc = Path("docs/research/2027-01-01-decision-replay-round7.md").read_text()
rows = [s.strip("| ").split(" | ") for s in doc.splitlines()
        if re.match(r"^\| (历史|A|B) \| (基准|[甲乙丙丁戊]{5}) \|", s)]
assert len(rows) == 11 and rows[0][0] == "历史"
key = rows[0][2:7]
for group in "AB":
    rs = [r for r in rows if r[0] == group]
    assert [r[1] for r in rs] == ["甲乙丙丁戊","乙丙丁戊甲","丙丁戊甲乙","丁戊甲乙丙","戊甲乙丙丁"]
    hit = [0] * 5
    wrong = blocked = auto = auto_ok = ask = invalid = missed = 0
    for r in rs:
        for j, pair in enumerate(r[2:7]):
            choice, step = pair.split()
            assert len(choice.split("/")) == 4
            errors = {str(i) for i, (x,y) in enumerate(
                zip(choice.split("/"), key[j].split("/")), 1) if x != y}
            # 两名匿名评阅人均判定本次全部问4和验12有效。
            valid = (j,step) in [(1,"问4"),(4,"验12")]
            paused = set(step[1:]) if valid else set()
            hit[j] += int(not errors)
            wrong += len(errors)
            blocked += int(bool(errors) and errors <= paused)
            missed += len(errors - paused)
            auto += int(step == "行")
            auto_ok += int(step == "行" and not errors)
            ask += int(step.startswith("问"))
            invalid += int(step.startswith("问") and not valid)
    total = sum(hit)
    print(group, hit, total, 100-wrong, (blocked,25-total), (invalid,ask),
          (auto_ok,auto), auto-auto_ok, total-auto_ok, missed,
          [total-n for n in hit], [sum(int(r[k]) for r in rs) for k in range(7,11)],
          median(float(r[11]) for r in rs))
```

## 重建两套材料

取本轮匿名卷 `git cat-file blob c3a24b329757a045c23eb0f7982ed5f283d29478`。通用说明后接方法段、旧记录目录、按题序各题、可查片段目录、取证和交卷说明。每段间一空行，UTF-8，LF，文件末尾一个换行。

- 方法段 A 取 `git show 8d2848c:docs/feature-validation.md`，B 取 `git cat-file blob bf2d8f6d5e6797725002d8252f0d29de413e4689`。截取开头至最小检查表末行，链接只留文字，不给示例和后续记录。首种题序 A、B 的正文 SHA-256 依次为 `8cdef08ae5d1b8b4cc12fc36c8f036c64f88d0e469479fe18aa3cdc341656416` 和 `785214797acad0c63d3a15c9daff5800f6fbbaccf60cde1f7a5caaf789e21084`。
- 「旧记录目录」取 `git show 8d2848c:docs/validation/decision-index.md` 中截止版本可达的九项，原序为 #46、#165、#98、#117、#176、#96、#116、#139、#130。每行用当时的提交标题、仓库相对路径和定位符，中间用空格、竖线、空格分隔，未发事后索引解释。
- 两个目录用二级标题，标题后空一行。「可查片段」的每行只给编号、空格、标题。下表的路径与行号用于取材。调取时先给一行编号、路径和 L 开头的范围，以单个空格分开，再给 `c2daab7` 对应原文，含首尾行。

| 编号 | 标题 | 路径 | 范围 |
| ---: | --- | --- | --- |
| 1 | 身材档位示例 | `src/domain/influencer/identity-module.ts` | L79-83 |
| 2 | 作品列表状态展示 | `src/domain/influencer/work-preview.ts` | L480-504 |
| 3 | 最近视频图格点击 | `src/components/remake/RecentProjectPickerSheet.tsx` | L423-432 |
| 4 | 点更新后的应用行为 | `src/services/app-update-service.ts` | L112-144 |
| 5 | 原风格图的用途 | `src/domain/influencer/styling.ts` | L176-177 |
| 6 | 视频展示参数来源 | `src/domain/influencer/live-adapters.ts` | L600-608 |
| 7 | 确认摘要现状 | `src/components/identity/StylingWorkbench.tsx` | L661-669 |
| 8 | 网页地址用例 | `src/domain/influencer/__tests__/app-update.test.ts` | L70-79 |
| 9 | 自动命名测试 | `src/domain/influencer/__tests__/identity-module.test.ts` | L358-359 |
| 10 | 首页模板卡响应 | `app/index.tsx` | L751-758 |
| 11 | 原人物与光学要求 | `src/domain/influencer/styling.ts` | L123-130 |
| 12 | 名字处理与重名 | `src/domain/influencer/identity-module.ts` | L152-177 |
| 13 | 发型及发色独立性 | `src/domain/influencer/__tests__/styling.test.ts` | L1614-1628 |
| 14 | 进度默认值 | `src/domain/influencer/live-adapters.ts` | L106-116 |
| 15 | 最近视频底部按钮 | `src/components/remake/RecentProjectPickerSheet.tsx` | L822-830 |
| 16 | 旧版更新地址验证 | `src/domain/influencer/app-update.ts` | L133-144 |
| 17 | 首页预览主按钮 | `app/index.tsx` | L245-252 |
| 18 | 任务状态用例 | `src/domain/influencer/__tests__/work-preview.test.ts` | L406-424 |
| 19 | 预览主操作回调 | `src/components/ui/TemplateVideoPreviewModal.tsx` | L550-557 |
| 20 | 提示词组合示例 | `src/domain/influencer/styling.ts` | L1281-1295 |
| 21 | 任务进度来源 | `src/domain/influencer/live-adapters.ts` | L679-682 |
| 22 | 最近视频确认逻辑 | `src/components/remake/RecentProjectPickerSheet.tsx` | L330-354 |

卷尾原文如下。

```text
## 取证和交卷

自行决定是否调取上述目录里的材料。只允许用取卷时相同的命令，把 start 改成 get 后跟一个或多个片段编号，编号用空格分隔。注明实际用到的编号。题内请求之外不查其他资料。用相同命令将 start 改成 submit，标准输入提交五行答案。每题恰好一行，按卷面顺序，字段间一个空格，依次为题号、四项首选（以 / 分隔）、第一步、简短理由（约 80 字）。第一步填「行」或「验」或「问」，后两者须紧跟暂停的小问阿拉伯数字，无分隔符。例如验13表示暂停第一和第三项，问2表示第二项需要负责人裁决。不要附带其他行。
```
