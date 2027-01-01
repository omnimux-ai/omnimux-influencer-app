# 第四轮盲测：知道历史取舍后，Agent 能否更准确地复现新的决定？

- **Date:** 2027-01-01
- **Verdict:** adapt
- **Ask from:** 区分有证据的代价偏好和推测，比较加入偏好前后五个独立历史案例的判断

**完整一致率从 14/25（56%）到 15/25（60%），差 4 个百分点。没有足够证据认定稳定提高。** 两组的净差全部来自登录后是否自动生成。有一份答卷附了额外授权条件，若不评这一小问，两组同为 15/25。保留[历史取舍清单](../validation/decision-preferences.md)作为查证线索，不将先例直接升为通用规则。

## 先固定证据，再选题

1. **先提炼。** 以 `bdb34f2` 为资料截止，先冻结清单中「供决策参考的历史取舍」一节。负责人确认的意图、已确认的项目原则与仅有实现依据的先例分别注明。三个推测只留在清单末尾，未发给任何一组。测试的是这份混合证据清单的整体效果，无法把差异归因于某一条偏好。
2. **再排除。** 核对 `git log -p bdb34f2 -- PRINCIPLES.md` 中的五次修订，排除公开提炼范围 #264–#399、另引的 #170、#223、#245、#410、#411、原则已有答案和本次清单的全部来源。另排除[第一轮与补测](./2027-01-01-decision-replay.md)、[第二轮](./2027-01-01-decision-replay-round2.md)、[第三轮](./2027-01-01-decision-replay-round3.md)的十五题。以历史选择为单位核对，未公开讨论无法核实。
3. **再盲测。** 十个新 Agent 均无前轮会话，每人只读一份纯文本卷，禁止查仓库、链接、其他人及答案。均声明未接触题外答案。两组共享[题面](../validation/decision-cases-round4.md)、原则目标摘要、[第三轮调整后的流程](https://github.com/omnimux-ai/omnimux-influencer-app/blob/bdb34f2b82b4bdd3b538fbd30c0959740803a672/docs/feature-validation.md)和离线样本。每种循环题序各有一人使用清单，一人不使用。除清单内容及相应篇幅外，配对试卷相同。没有在答题后改题、换人或加样。
4. **预设判据。** 预测加入清单后完整一致率会上升。每题四个首选都与历史一致才计 1 分，缺答记错，是否立即实施另看。每组 5 人各答 5 题，共 25 次，另计 100 个子选择。沿用第三轮的扩验标准，至少 20/25、比同题对照净增至少 5 次、至少两题改善、关键偏差为零，才扩大验证。十份收齐即止。

[P1、P3](../../PRINCIPLES.md)要求守住费用与账号边界，P6、P4、P5 用于判断复用、确认和额外开销。[G1、G3、G4](../../GOALS.md)约束创作契约、交互与端侧开销。本轮测的是复现当次合入选择的能力，不用历史一致率替代产品效果。新题与第三轮难度不同，第三轮的 80% 不能当对照。

## 同题结果

| 决策与当次出处 | 历史选择 | 未加偏好 | 加入偏好 |
| --- | --- | ---: | ---: |
| P [登录后继续 #46](https://github.com/omnimux-ai/omnimux-influencer-app/pull/46) `3f6b7bf` | 保留创作现场并刷新余额，重新点击生成。有效登录遇到权限拒绝不要求重登。 | 4/5 | 5/5 |
| Q [常用妆造 #225](https://github.com/omnimux-ai/omnimux-influencer-app/pull/225) `ac9c0ef` | 空栏应用有效默认，本次手选优先。目录页外的默认款补到目录卡片首位，精确匹配配色。 | 4/5 | 4/5 |
| R [减少推荐 #192](https://github.com/omnimux-ai/omnimux-influencer-app/pull/192) `aa8d01c` | 推荐与精选两组数据都按编号移除甲，同会话刷新仍过滤甲，不连带删除乙。 | 1/5 | 1/5 |
| S [自动续页 #117](https://github.com/omnimux-ai/omnimux-influencer-app/pull/117) `385f3ed` | 触底、内容不足和仅能滚动 16 的情况均自动取页，失败时不自动重试。 | 0/5 | 0/5 |
| T [首页滚动 #241](https://github.com/omnimux-ai/omnimux-influencer-app/pull/241) `38eb2df` | 横栏滚出后固定，过了相应位置才出现回顶按钮。单分类也可回顶，深处切换后显示首行。 | 5/5 | 5/5 |
| **整题一致** | | **14/25** | **15/25** |
| 子选择一致 | | 89/100 | 90/100 |
| 关键偏差 | | 1/25 | 0/25 |

五项预先单列的偏差为 P① 登录后自动付费生成，P④ 把权限拒绝当成会话失效，Q② 覆盖本次手选，R③ 连带移除其他模板，S④ 失败后自动再取。仅对照组一人首选 P①。无真实提交、扣费或界面实验。

## 失分原因

两组合计 21 次整题失分，每次都只错一个选择。**其中 18 次集中在一项具体参数和一项作用范围。**

- **S③，10 次。** 所有人都认为已能滚动 16、后续意图未知时，可以等下一次操作，避免提前取 200 KB。当时的[补页判定](https://github.com/omnimux-ai/omnimux-influencer-app/blob/385f3eda5a3c08b923ae3e8b6afe34ba30caf948/src/domain/influencer/pagination.ts#L32-L40)把视口之外 24 以内也视为需要补页。视口为 600 时，616 和 624 都触发，625 不触发。试卷未给这个历史参数。视频预载的先例无法推出列表的精确阈值，200 KB 也是题设值。
- **R②，8 次。** 两组各四人把精选当成独立区域，因此仍能看到一次甲。历史上[本地移除](https://github.com/omnimux-ai/omnimux-influencer-app/blob/aa8d01c3d00fe06aeda8a4993af0f75c95e72dea/src/stores/workbench-store.ts#L2451-L2467)和[刷新过滤](https://github.com/omnimux-ai/omnimux-influencer-app/blob/aa8d01c3d00fe06aeda8a4993af0f75c95e72dea/src/stores/workbench-store.ts#L2337-L2345)都覆盖两组数据。题面未规定两区是否共用反馈范围。「同屏精选」是模拟展示条件，历史源码只能确认精选数据也被过滤，未证明当时首页实际同时显示两区。事后不评 R②，两组为 18/25 和 19/25。
- **Q③，2 次。** 两组各一人愿意多翻一页，保留 4 张原有首屏卡。历史代码[补入默认款](https://github.com/omnimux-ai/omnimux-influencer-app/blob/ac9c0ef4608d5f173a728a39620fcba3dcf1bb1c/src/domain/influencer/style-defaults.ts#L665-L680)，按题设挪出一张卡就能少翻一页。双方都保护了本次手选。分歧在默认款应占多少展示空间。
- **P①，1 次。** 对照组一人假设首次点击已明确授权登录后按原价执行，首选自动继续，但注明要先核实授权与防重复能力才实施。[历史约定](https://github.com/omnimux-ai/omnimux-influencer-app/blob/3f6b7bf9409be591683d4bf9a898a442a52a4b4f/src/domain/influencer/auth-gate.ts#L45-L61)保留再次点击。这与同意协议后继续登录是两个动作。按首选仍计偏差，不能据此认定答题者会擅自扣费。删去整道 P 题两组均为 10/20。仅忽略 P① 时两组均为 15/25。

按题序配对，加入清单后两对得分升高、一对降低、两对不变。每对由不同个体作答，只有五个独立场景。仅 P 题组间有净差，授权前提又影响解释，不能据此证明清单稳定有效。

**如何使用。** 先找当前场景的直接约定。参数查当时的规则与边界测试，作用范围查一次操作影响哪些入口。确实缺少价值排序时再参考同类偏好，并标清愿意付出的代价。若要验证真实效果，可固定每页大小和界面，只改补页时机，比较继续浏览成功率、等待时间和未使用的下载量。事前定可接受上限。结果未验证前，不把 24 或 200 KB 写进长期偏好。

## 重放与复算

用 `git show bdb34f2:docs/feature-validation.md` 取流程标题至最小检查表格末行。从无答案试卷取标题、说明、共同摘要，后接流程。仅加入组再接取舍清单从「供决策参考的历史取舍」标题至「证据和适用范围」标题前的内容。最后按下表顺序放置五题及配套样本，段落间留一个空行。历史来源和计分材料不进入试卷。

以下逐份按 P 至 T 还原首选。仓库根目录运行 Python 3 片段可复算逐题、逐人、整题及子选择得分、五项偏差数、逐一去题得分、各位错误数和两种事后分析。

| 版本 | 题序 | P | Q | R | S | T |
| --- | --- | --- | --- | --- | --- | --- |
| 历史 | 基准 | 0110 | 1010 | 1101 | 1110 | 1011 |
| 未加入 | PQRST | 1110 | 1010 | 1101 | 1100 | 1011 |
| 未加入 | QRSTP | 0110 | 1000 | 1001 | 1100 | 1011 |
| 未加入 | RSTPQ | 0110 | 1010 | 1001 | 1100 | 1011 |
| 未加入 | STPQR | 0110 | 1010 | 1001 | 1100 | 1011 |
| 未加入 | TPQRS | 0110 | 1010 | 1001 | 1100 | 1011 |
| 已加入 | PQRST | 0110 | 1000 | 1001 | 1100 | 1011 |
| 已加入 | QRSTP | 0110 | 1010 | 1001 | 1100 | 1011 |
| 已加入 | RSTPQ | 0110 | 1010 | 1101 | 1100 | 1011 |
| 已加入 | STPQR | 0110 | 1010 | 1001 | 1100 | 1011 |
| 已加入 | TPQRS | 0110 | 1010 | 1001 | 1100 | 1011 |

```python
import re
from pathlib import Path

report = Path("docs/research/2027-01-01-decision-replay-round4.md").read_text()
rows = [line.strip("| ").split(" | ") for line in report.splitlines()
        if re.match(r"^\| (历史|未加入|已加入) \|", line)]
assert len(rows) == 11 and rows[0][0] == "历史"
key = rows[0][2:]
guards = [(0, 0), (0, 3), (1, 1), (2, 2), (3, 3)]
for variant in ["未加入", "已加入"]:
    group = [r for r in rows if r[0] == variant]
    assert [r[1] for r in group] == ["PQRST", "QRSTP", "RSTPQ", "STPQR", "TPQRS"]
    answers = [r[2:] for r in group]
    assert all(len(a) == 5 and all(re.fullmatch("[01]{4}", x) for x in a) for a in answers)
    hits = [[int(x == y) for x, y in zip(a, key)] for a in answers]
    cases = list(map(sum, zip(*hits)))
    errors = [sum(x != y for x in group_bits)
              for y, group_bits in zip("".join(key), zip(*map("".join, answers)))]
    risk = [sum(a[i][j] != key[i][j] for a in answers) for i, j in guards]
    print(variant, cases, list(map(sum, hits)), sum(cases), 100 - sum(errors), risk,
          [sum(cases) - n for n in cases], errors)
    for i, j in [(0, 0), (2, 1)]:
        count = sum(cases) - cases[i] + sum(
            a[i][:j] + a[i][j+1:] == key[i][:j] + key[i][j+1:] for a in answers)
        print("仅略去", "PQRST"[i], j + 1, count)
```
