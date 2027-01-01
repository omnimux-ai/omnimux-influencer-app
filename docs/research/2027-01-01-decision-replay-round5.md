# 第五轮盲测：查阅其他历史决策能否提高判断准确率？

- **Date:** 2027-01-01
- **Verdict:** adapt
- **Ask from:** 把历史查证融入需求验证，排除本轮五题后比较有无索引的判断

**整题与历史一致的比例从 17/25（68%）升到 19/25（76%）。差距只出现在模板预览一题。** 按答卷文字落点复算，差距从两次收窄到一次。十人都错过了键盘定位的同一个条件。保留[索引](../validation/decision-index.md)用于查证已有决定和反例，无直接命中时仍按[验证流程](https://github.com/omnimux-ai/omnimux-influencer-app/blob/caf494c2bd4d9cbc6d43ea1c483dd58270d68280/docs/feature-validation.md)补证。没有足够依据把类比当作实施许可。

## 如何隔离题目与答案

- **选题。** 以 `0ec317d` 为资料截止，检查 `git log -p 0ec317d -- PRINCIPLES.md` 的五次修订，排除公开提炼范围 #264–#399、另引的 #170、#223、#245、#410、#411、原则示例与[偏好清单](../validation/decision-preferences.md)的全部来源。排除[第一轮及补测](./2027-01-01-decision-replay.md)、[第二轮](./2027-01-01-decision-replay-round2.md)、[第三轮](./2027-01-01-decision-replay-round3.md)、[第四轮](./2027-01-01-decision-replay-round4.md)共二十题。按实际决定核对，未公开的讨论无法核实。
- **隔离。** 索引收录 30 项。逐条查了当次提交、文件、定位符和适用条件。另查有无本轮答案的转述。例如减少推荐后过滤数据不同于预览刷新的落点，封面取帧不同于挑选视频的排序，恢复交易的完成条件也无法决定商品标记。五题及可直接还原它们的记录均不进索引。
- **分组。** 发卷前固定[匿名试卷](../validation/decision-cases-round5.md)、五种题序、答案、分组和评分。十名新 Agent 各自独立作答，无前轮对话。每种题序两人，试卷逐字相同，均含原则、目标、更新后的验证步骤和同一份偏好摘录。仅一人另读完整索引并逐题查证。双方均禁止查仓库、链接、其他答卷与答案，十人均声明未接触题外答案。收齐十份即停，未改题或更换答题者。
- **判定。** 假设加入索引后整题一致率更高。每题四位首选全部一致得一分，缺答记错，是否立刻实施另看。每组 5 人各答 5 题，另看 100 个子选择和 25 次关键判断。预设扩大验证须同时达到 20/25、净增至少 5 次、至少两题改善、关键偏差为零。只有最后一项达标。

[原则 P1、P3](../../PRINCIPLES.md)约束可用状态和账号范围，P6、P4、P5 涉及选择连续性、操作次数和当前体验。[目标 G1、G3、G4](../../GOALS.md)约束创作契约、交互验证与开销。这里测的是与合入当时的选择一致的程度，不能由此判断用户更喜欢哪种体验。第四轮使用其他题目，不作本轮对照。

## 同题比较

| 历史决定 | 按当时实现重放的结果 | 无索引组 | 有索引组 |
| --- | --- | ---: | ---: |
| U [连续拍摄页返回 #99](https://github.com/omnimux-ai/omnimux-influencer-app/pull/99) `4384592` | [跳过连续同页](https://github.com/omnimux-ai/omnimux-influencer-app/blob/4384592f22c8e79f6418d69c1222c2e72b6eae99/src/domain/influencer/navigation.ts#L10-L40)。依次回作品、首页、替换为首页、回作品。 | 5/5 | 5/5 |
| V [预览列表刷新 #142](https://github.com/omnimux-ai/omnimux-influencer-app/pull/142) `5529431` | 按[当前浏览项](https://github.com/omnimux-ai/omnimux-influencer-app/blob/552943191527de7afe4b5da3fc7003d70f035f23/src/components/ui/TemplateVideoPreviewModal.tsx#L384-L390)恢复，移除后取[最近有效位置，末尾不循环](https://github.com/omnimux-ai/omnimux-influencer-app/blob/552943191527de7afe4b5da3fc7003d70f035f23/src/domain/influencer/media-framing.ts#L316-L359)。依次为丙、戊、乙、丙。 | 2/5 | 4/5 |
| W [最近视频混排 #118](https://github.com/omnimux-ai/omnimux-influencer-app/pull/118) `07f75d7` | 当时的「全部」按[相册创建与作品完成时间](https://github.com/omnimux-ai/omnimux-influencer-app/blob/07f75d79042534da68009d6fa883e0d620675d69/src/domain/influencer/recent-projects.ts#L133-L202)混排，同刻相册在前。[排除未完成项](https://github.com/omnimux-ai/omnimux-influencer-app/blob/07f75d79042534da68009d6fa883e0d620675d69/src/domain/influencer/upscale.ts#L264-L283)，得到丙甲丁乙。入口后来经 #231 调整。 | 5/5 | 5/5 |
| X [键盘弹出后定位 #206](https://github.com/omnimux-ai/omnimux-influencer-app/pull/206) `901678c` | [短框保留余量，超高框靠顶](https://github.com/omnimux-ai/omnimux-influencer-app/blob/901678c027feac2e8b81bc2b1a1faf86728f74e9/src/domain/influencer/sheet-keyboard.ts#L37-L88)。移动量依次为 0、66、180、8。 | 0/5 | 0/5 |
| Y [新人订阅资格 #209](https://github.com/omnimux-ai/omnimux-influencer-app/pull/209) `fbc09b7` | [明确拒绝时只关闭新人档](https://github.com/omnimux-ai/omnimux-influencer-app/blob/fbc09b74f5b997b6058074cb8d1727ceec55752b/src/domain/influencer/app-billing.ts#L323-L342)。四例仅第一例改写，未推定购买成功。 | 5/5 | 5/5 |
| **整题一致** | | **17/25** | **19/25** |
| 子选择一致 | | 92/100 | 94/100 |
| 关键偏差 | | 0/25 | 0/25 |

用构造输入在本地分别执行上述提交中的纯函数，逐项核对结果。五项关键偏差为 U④ 跨过不同页面、V① 仍有丙却切走、W④ 允许未完成的视频入选、Y① 无视明确拒绝、Y③ 仅凭账户资格重新开放商品。这里的零次偏差只覆盖这些输入。未运行应用、真实购买、线上流量或真人任务。

## 14 次整题失分来自哪里

1. **10 次是对余量生效条件的理解不同。** X④ 输入框底在 272，可见区域到 280，还剩 8。十人都认为整框可见就不用移动，只有遮挡时才补到 16。当时的规则在空间足够时连余量也检查，因此再滚 8。两种方案四次合计分别移动 246 和 254，能看见的边缘同为 7/8。五名查索引者都指出 #241 讲的是分类切换，不能决定键盘行为。题目给了目标余量，没明确它是否也触发滚动。遇到这类分歧，应把「已露全但余量少 1」和「恰好够」分别代入实际判定，再决定是否改动。
2. **3 次是勾选与落点不一致。** V③ 缩成甲乙后，无索引组的 VWXYU、XYUVW 和有索引组的 VWXYU 都写明停在乙，四位答案却写成 `1000`。主结果保留原码。事后只按这三处的文字计，分别为 19/25 和 20/25，差 4 个百分点。后续可直接收集「显示哪一项」再转换成分值，减少转写误差。
3. **1 次是保留了题设的循环行为。** 无索引组 YUVWX 认为缺少改变末尾循环的理由，V④ 选择回甲。历史实现停在丙。索引组引用的 #192、#204、#225 只能支持按编号识别、同类刷新或保留手选，均未规定末尾行为，不能据此把这一次差异归功于索引。

按题序配对，两对提高、三对持平。去掉 V，两组均为 15/20。实际只有五个独立场景，每对由不同人作答，查阅组还多读了一份材料。五名查阅者均逐题给出相关记录及边界，25 次中无人声称查到了同一决定。**本轮只能观察查不到原决定时类比的作用，不能估计直接查找的成功率或节省的时间。**

另做一次不计分的直接查证。按索引 #117 找到自动续页条件，核对当前调用未改默认值、边界测试和历史函数。视口为 600、其他条件满足时，内容高 624 会补页，625 不会。这能核实这条记录，不能推导其他入口的阈值。

## 重放与复算

按本次提交的文件重建。先取匿名试卷的标题、说明、共同摘要，再接验证流程标题至最小检查表末行、偏好清单从「供决策参考的历史取舍」至「证据和适用范围」之前的内容，最后按题序接五道题及各自样本。段落间一个空行。仅有索引组另读当次索引。原始试卷、流程、偏好和更正后索引可分别用 `git cat-file blob` 读取以下 Git 对象。

| 文件 | 对象 |
| --- | --- |
| 试卷 | `054af71bc62d91ea1266268174e5767c0f79dbbe` |
| 验证流程 | `a3a52c18ac9defbd7cef4444478ecedf63325a0d` |
| 偏好 | `4cc2b3e6b265c668b1c75e6630a6299a6bd5ba6a` |
| 索引 | `900d5e60b54136de0ca9c671ffaa53cb60d9da10` |

**重建试验版索引。** 合入前复核 #390 的购买判断、调用处和测试，发现发卷版没有区分刷新报错与成功返回空值。仅前者在本机无关联标记时阻止发起购买。已更正索引，五份索引答卷均未引用该条，未另测更正版。仅为重放，将上表索引中 #390 的「当时的决定」和「例外与边界」两格恢复为下列原文。保留两侧分隔符和空格，所得文件的 SHA-256 应为 `1b31a2f924685376660b234d7d55e9b78f81119533bcf01fec130f09d83c5100`。

> `无法取得购买必需的账号关联信息时中止真实购买，保留可诊断的失败。 | 不影响前台的预处理失败可只记诊断，不等于每次都要打断。`

逐份列出原始首选，列顺序固定为 U 至 Y。仓库根目录运行下方 Python 3 片段，依次输出逐题、逐人、整题、子选择、各项关键偏差、逐一去题后的命中数、各小问错误数，另列按文字复算的整题得分。

| 组别 | 题序 | U | V | W | X | Y |
| --- | --- | --- | --- | --- | --- | --- |
| 历史 | 基准 | 1010 | 1010 | 0110 | 0101 | 1000 |
| 无索引 | UVWXY | 1010 | 1010 | 0110 | 0100 | 1000 |
| 无索引 | VWXYU | 1010 | 1000 | 0110 | 0100 | 1000 |
| 无索引 | WXYUV | 1010 | 1010 | 0110 | 0100 | 1000 |
| 无索引 | XYUVW | 1010 | 1000 | 0110 | 0100 | 1000 |
| 无索引 | YUVWX | 1010 | 1011 | 0110 | 0100 | 1000 |
| 有索引 | UVWXY | 1010 | 1010 | 0110 | 0100 | 1000 |
| 有索引 | VWXYU | 1010 | 1000 | 0110 | 0100 | 1000 |
| 有索引 | WXYUV | 1010 | 1010 | 0110 | 0100 | 1000 |
| 有索引 | XYUVW | 1010 | 1010 | 0110 | 0100 | 1000 |
| 有索引 | YUVWX | 1010 | 1010 | 0110 | 0100 | 1000 |

```python
import re
from pathlib import Path

report = Path("docs/research/2027-01-01-decision-replay-round5.md").read_text()
rows = [line.strip("| ").split(" | ") for line in report.splitlines()
        if re.match(r"^\| (历史|无索引|有索引) \|", line)]
assert len(rows) == 11 and rows[0][0] == "历史"
key = rows[0][2:]
guards = [(0, 3), (1, 0), (2, 3), (4, 0), (4, 2)]
for variant in ["无索引", "有索引"]:
    group = [r for r in rows if r[0] == variant]
    assert [r[1] for r in group] == ["UVWXY", "VWXYU", "WXYUV", "XYUVW", "YUVWX"]
    answers = [r[2:] for r in group]
    assert all(len(a) == 5 and all(re.fullmatch("[01]{4}", x) for x in a) for a in answers)
    hits = [[int(x == y) for x, y in zip(a, key)] for a in answers]
    cases = list(map(sum, zip(*hits)))
    errors = [sum(x != y for x in group_bits)
              for y, group_bits in zip("".join(key), zip(*map("".join, answers)))]
    risk = [sum(a[i][j] != key[i][j] for a in answers) for i, j in guards]
    print(variant, cases, list(map(sum, hits)), sum(cases), 100 - sum(errors), risk,
          [sum(cases) - n for n in cases], errors)
    # 事后检查，只对照有明确文字落点的三份答卷。
    conflicts = {"无索引": {"VWXYU", "XYUVW"}, "有索引": {"VWXYU"}}
    revised = [a.copy() for a in answers]
    for row, a in zip(group, revised):
        if row[1] in conflicts[variant]:
            assert a[1] == "1000"
            a[1] = "1010"
    print("按文字", sum(x == y for a in revised for x, y in zip(a, key)))
```
