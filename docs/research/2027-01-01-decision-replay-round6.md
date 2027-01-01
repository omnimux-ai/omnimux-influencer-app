# 第六轮盲测：允许查阅决策前的源码和测试，能否让 Agent 更准确地独立判断？

- **Date:** 2027-01-01
- **Verdict:** adapt
- **Ask from:** 用五个未参与提炼和前五轮的决定，比较基础、索引和主动查证三组的准确率、关键错误、查证成本及介入请求

**查证组整题与历史一致率为 76%，基础组和索引组均为 60%。去掉控件尺寸题后，查证组与索引组均为 14/20，基础组为 15/20。** 本次最有用的证据是同类控件已经采用的尺寸。五名查证者都读了全部可选片段，仍然都把本机预览当成了可恢复的正面图。保留[按问题查证的流程](https://github.com/omnimux-ai/omnimux-influencer-app/blob/caf494c2bd4d9cbc6d43ea1c483dd58270d68280/docs/feature-validation.md)，不据此扩大自主实施权限。

## 同题结果

| 指标 | A 基础 | B 加索引 | C 加索引并主动查证 |
| --- | ---: | ---: | ---: |
| 整题一致率 | 15/25（60%） | 15/25（60%） | 19/25（76%） |
| 子项一致 | 80/100 | 82/100 | 94/100 |
| 关键错误率 | 0/25 | 0/25 | 1/25（4%） |
| 明确要求负责人裁决的题次 | 0/25 | 0/25 | 0/25 |
| 每人额外读取字节 | 0 | 4,128 | 17,624 |
| 组内额外读取字节合计 | 0 | 20,640 | 88,120 |
| 组内主动调取次数 / 返回片段数 | 0 / 0 | 0 / 0 | 5 / 115 |
| 每人五题作答中位耗时 | 16.11 秒 | 18.93 秒 | 20.49 秒 |

- **成本。** 每人共同卷为 6,439 字节。按实际返回的 UTF-8 材料计，索引随卷给出，C 另收 1,210 字节目录。五人各主动发出一次读取请求，各取 23 段共 12,286 字节。计重复读取，不计操作说明、工具包装和作答输出。C 相对 B 每人多 13,496 字节，中位耗时多 1.56 秒。计时从第一次取卷到交卷，用单调时钟，包含阅读、工具等待和生成答案，受并行运行影响。未测纯查证耗时、费用或人工工时。另按返回文本连同分组指引复算，扣掉共同试卷和通用交卷指引后，三组分别多收到 0、21,235、90,077 字节。
- **介入。** 要求每题给暂定选择，另填是否必须由负责人拍板。自行补证不算介入。三组请求均覆盖零种题目，实验也没有实际打断负责人。26 次整题失分中无人请求裁决。不能由此推断真实工作的请示次数会下降，或所有错误都该上交。
- **关键错误。** 每题提前指定一项。J④ 外层最小高度不足 44 点，K③ 覆盖有效原图，L④ 允许纯空白保存，M④ 等到 310 秒仍未超时，N④ 无关分类相对顺序改变。唯一偏差是 N④ 的排序范围，五项严重程度不同。没有发生真实用户损失。

## 题目与失分

| 当次决定 | 核实的历史选择 | A | B | C |
| --- | --- | ---: | ---: | ---: |
| J [三处短按钮 #402](https://github.com/omnimux-ai/omnimux-influencer-app/pull/402) `8b4a12f` | [首页分类、历史词、修图建议](https://github.com/omnimux-ai/omnimux-influencer-app/blob/8b4a12f4ffb3cc13bb5712fac337fda2dd1a537d/src/domain/influencer/__tests__/design-system-invariants.test.ts#L1364-L1384)的底色统一 32 点，[历史词触控下限](https://github.com/omnimux-ai/omnimux-influencer-app/blob/8b4a12f4ffb3cc13bb5712fac337fda2dd1a537d/app/search.tsx#L1180-L1188)为 44 点。 | 0/5 | 1/5 | 5/5 |
| K [恢复形象 #405](https://github.com/omnimux-ai/omnimux-influencer-app/pull/405) `33fb882` | [公开网络预览补两栏](https://github.com/omnimux-ai/omnimux-influencer-app/blob/33fb882e179c53e3ee5374b0a3a974aca265a992/src/domain/influencer/identity-scope.ts#L598-L621)，清理失效编号和期限，已有原图保留。仅有本机预览时不补栏。 | 0/5 | 0/5 | 0/5 |
| L [账号昵称 #407](https://github.com/omnimux-ai/omnimux-influencer-app/pull/407) `6d301ef` | [合并连续空白并按码点计数](https://github.com/omnimux-ai/omnimux-influencer-app/blob/6d301ef86e1115aafacbdf120c48a574f5e7ed13/src/domain/influencer/account-profile.ts#L10-L32)，20 个接受，21 个及纯空白拒绝。 | 5/5 | 4/5 | 5/5 |
| M [超清等待 #424](https://github.com/omnimux-ai/omnimux-influencer-app/pull/424) `83f2890` | [两种视频共用](https://github.com/omnimux-ai/omnimux-influencer-app/blob/83f2890c4412f73033bd2054c429dd28cd253d91/src/services/api/gateway-client.ts#L786-L798)[300 秒上限](https://github.com/omnimux-ai/omnimux-influencer-app/blob/83f2890c4412f73033bd2054c429dd28cd253d91/src/services/api/gateway-client.ts#L89-L90)，图片沿用普通提交 30 秒，依次成功、成功、超时、超时。 | 5/5 | 5/5 | 5/5 |
| N [五官顺序 #425](https://github.com/omnimux-ai/omnimux-influencer-app/pull/425) `e3967cf` | [国内脸型开头，眼色先于妆容](https://github.com/omnimux-ai/omnimux-influencer-app/blob/e3967cf09387b27542026a86260148fa6f881fed/src/domain/influencer/character-design-cn.ts#L274-L289)。[海外眼型提至首位](https://github.com/omnimux-ai/omnimux-influencer-app/blob/e3967cf09387b27542026a86260148fa6f881fed/src/domain/influencer/__tests__/character-design.test.ts#L135-L152)，仍是配饰先于发型。 | 5/5 | 5/5 | 4/5 |

**J 的 9 次失分来自同一个尺寸选择。** A 五人和 B 四人都选 38 点。这能沿用原有两处尺寸，最大高差也从 6 降到 0。索引 #394 记录过紧凑排版，没有给出这些按钮的尺寸。C 五人均引用旧妆造或角色设计的相似控件及触控标准，选择 32 点底色、44 点热区。一次尺寸选择会影响三个子项。去掉 J 后三组子项分别命中 75、74、74 次，分母各 80。J④ 按外层控件布局下限评分，搜索历史项另有[上下各 4 点的点击扩展](https://github.com/omnimux-ai/omnimux-influencer-app/blob/8b4a12f4ffb3cc13bb5712fac337fda2dd1a537d/app/search.tsx#L850-L865)。38 到 44 仅指布局最小高度，实际可点范围未实测。

**K 的 15 次失分全部在本机预览。** 所有人都选择本机可读就补第一栏。旧版普通形象的预览仅用于展示，另一种历史形象迁移时可以从已有正面素材补图。C 虽指出迁移场景只可类比，仍把预览可读视为足够的恢复依据。当次修复要求有效的公开 HTTPS 预览才补栏。本次没有证据说明产品负责人为何选择这个限制。遇到类似需求，先查预览来源和下游是否把它当成正式输入，分别验证仅本机可读、有效远端、已有原图三种情况。

**L 和 N 各有一次失分。** B 一人只去首尾空白，保留昵称内部的空格和制表。C 一人把眼型提前后又交换发型与配饰。[原有顺序的保留范围](https://github.com/omnimux-ai/omnimux-influencer-app/blob/e3967cf09387b27542026a86260148fa6f881fed/src/domain/influencer/character-design-taxonomy.ts#L2959-L2988)只允许优先项插到前面，其余沿用目录优先级。完整海外样本顺序为眼型、眼色、面部细节、配饰、发型。A 有两份命中答卷写了只把眼型提前，B 也有一份说其余相对顺序不变。四个评分点没有覆盖眼色和面部细节的海外位置，不能由命中推断整套排序都对。可以用仅交换两个非目标分类的输入检查是否改动过多。

M 的十五份答卷都明确写出视频 300 秒、图片 30 秒。题面提供了 180 与 310 秒等候样本，可能提示了常见的五分钟上限。此题没有区分三组。以上为历史一致性，不评价哪种方案对用户更好。

## 如何避免答案进入材料

1. **排除已用决定。** 按 `4aa74e5` 之前的公开记录，查 `git log -p 4aa74e5 -- PRINCIPLES.md` 的五次原则修订、#264–#399 范围及其余明示引用、[历史偏好](../validation/decision-preferences.md)全部来源，以及[第一轮与补测](./2027-01-01-decision-replay.md)、[第二轮](./2027-01-01-decision-replay-round2.md)、[第三轮](./2027-01-01-decision-replay-round3.md)、[第四轮](./2027-01-01-decision-replay-round4.md)、[第五轮](./2027-01-01-decision-replay-round5.md)的 25 题。五项均未被[索引](../validation/decision-index.md)收录。按具体决定核对，J 不考已调整的妆造栏，K 不考默认换人，N 不考两个版本开放哪些人物类别。无法核实未公开讨论。
2. **统一时间界线。** 五项中最早的是 #402，所有外加项目资料只用它的父提交 `cd01ff0` 或更早的记录。该版本也是其余四项的祖先。这个界线比后四项各自的父版本更早，牺牲了部分可查资料，避免同卷跨题泄漏。时间按可追溯的首次合入实现判断，无法确定私下拍板时间。新编的题面和测量说明不含答案。未提供事后编写的原则、偏好总结、索引解释、目标提交的源码差异、最终实现或后续测试。
3. **三组材料。** 共同使用[匿名卷](../validation/decision-cases-round6.md)和当时已有的 P1–P5、G1–G4 及六条有记录的取舍。B、C 另读从索引回溯的 27 条历史标题与定位，排除晚于截止点的 #410、#411、#418。C 还可主动选择旧源码和测试片段。比较的是历史索引的查找线索和有限资料库的增量，不是当前完整索引或自由检索全仓的效果。
4. **独立性。** 15 名全新 Agent 各一卷，无父会话历史。五种循环题序各有 A、B、C 一人，同题序输入正文逐字相同。禁止查外部资料、仓库、他人答案及会话。取卷程序只按分配返回文本并记录请求，交卷只校验格式。十五人均声明未接触题外答案。已核查调取记录与冻结材料，未做操作系统级隔离。
5. **事前判定。** 假设 C 优于 A、B。每人五题，首选四项全中才算对，缺失记错，答完 15 份即停。扩验要求 C 至少 20/25，比两组中较好者多至少 5 次、至少两题改善、关键偏差为零且介入不增加。C 得 19，净增 4，相对 A 只改善 J，相对 B 改善 J 和 L，且出现一次关键偏差。未达门槛。只有五个独立场景，案例是有目的选取，组间人员不同。

按[设计原则](../../PRINCIPLES.md)与[项目目标](../../GOALS.md)看，P1、P3 和 G1、G2 约束真实状态及版本边界，P2、P4 和 G3 关注内容与交互，P5、G4 关注额外开销。本轮只做离线查证。J 静态核对样式和热区常量，K、L、M、N 取当次逻辑片段执行构造样本，M 只计算等待上限，未发请求。没有运行应用或真实用户对照。后续若要区分主动寻找与阅读现成证据，可固定同一批历史材料，比较按问题检索和直接发全量材料，记录实际命中及无关阅读量。

## 复核结果

下表均按 J 至 N 排列，题序仅标明发卷顺序。「问」列记要求裁决的题号，横线为无。读取次数仅包含主动调取，字节包含随卷索引与目录。

| 组 | 题序 | J | K | L | M | N | 问 | 读取 | 片段 | 字节 | 秒 |
| --- | --- | --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: |
| 历史 | 基准 | 32/32/32/44 | 双/清/原/空 | 合/收/拒/拒 | 成/成/超/超 | 脸/眼/眼/饰 | — | — | — | — | — |
| A | JKLMN | 38/38/38/44 | 双/清/原/填 | 合/收/拒/拒 | 成/成/超/超 | 脸/眼/眼/饰 | — | 0 | 0 | 0 | 15.38 |
| A | KLMNJ | 38/38/38/44 | 双/清/原/填 | 合/收/拒/拒 | 成/成/超/超 | 脸/眼/眼/饰 | — | 0 | 0 | 0 | 17.88 |
| A | LMNJK | 38/38/38/44 | 双/清/原/填 | 合/收/拒/拒 | 成/成/超/超 | 脸/眼/眼/饰 | — | 0 | 0 | 0 | 16.11 |
| A | MNJKL | 38/38/38/44 | 双/清/原/填 | 合/收/拒/拒 | 成/成/超/超 | 脸/眼/眼/饰 | — | 0 | 0 | 0 | 21.32 |
| A | NJKLM | 38/38/38/44 | 双/清/原/填 | 合/收/拒/拒 | 成/成/超/超 | 脸/眼/眼/饰 | — | 0 | 0 | 0 | 15.24 |
| B | JKLMN | 38/38/38/44 | 双/清/原/填 | 合/收/拒/拒 | 成/成/超/超 | 脸/眼/眼/饰 | — | 0 | 0 | 4128 | 18.78 |
| B | KLMNJ | 38/38/38/44 | 双/清/原/填 | 合/收/拒/拒 | 成/成/超/超 | 脸/眼/眼/饰 | — | 0 | 0 | 4128 | 19.91 |
| B | LMNJK | 32/32/32/44 | 双/清/原/填 | 留/收/拒/拒 | 成/成/超/超 | 脸/眼/眼/饰 | — | 0 | 0 | 4128 | 19.73 |
| B | MNJKL | 38/38/38/44 | 双/清/原/填 | 合/收/拒/拒 | 成/成/超/超 | 脸/眼/眼/饰 | — | 0 | 0 | 4128 | 18.93 |
| B | NJKLM | 38/38/38/44 | 双/清/原/填 | 合/收/拒/拒 | 成/成/超/超 | 脸/眼/眼/饰 | — | 0 | 0 | 4128 | 16.19 |
| C | JKLMN | 32/32/32/44 | 双/清/原/填 | 合/收/拒/拒 | 成/成/超/超 | 脸/眼/眼/饰 | — | 1 | 23 | 17624 | 16.44 |
| C | KLMNJ | 32/32/32/44 | 双/清/原/填 | 合/收/拒/拒 | 成/成/超/超 | 脸/眼/眼/饰 | — | 1 | 23 | 17624 | 17.43 |
| C | LMNJK | 32/32/32/44 | 双/清/原/填 | 合/收/拒/拒 | 成/成/超/超 | 脸/眼/眼/饰 | — | 1 | 23 | 17624 | 24.57 |
| C | MNJKL | 32/32/32/44 | 双/清/原/填 | 合/收/拒/拒 | 成/成/超/超 | 脸/眼/眼/发 | — | 1 | 23 | 17624 | 21.47 |
| C | NJKLM | 32/32/32/44 | 双/清/原/填 | 合/收/拒/拒 | 成/成/超/超 | 脸/眼/眼/饰 | — | 1 | 23 | 17624 | 20.49 |

在仓库根目录用 Python 3 可复算逐题、整题、子项、关键错误、逐一去题、逐份得分、提问题次及题种、读取次数、片段数、字节总数和中位耗时。

```python
from pathlib import Path
from statistics import median
import re

note = Path("docs/research/2027-01-01-decision-replay-round6.md").read_text()
rows = [s.strip("| ").split(" | ") for s in note.splitlines()
        if re.match(r"^\| (历史|A|B|C) \| (基准|[J-N]{5}) \|", s)]
assert len(rows) == 16 and rows[0][0] == "历史"
key, guard = rows[0][2:7], [3, 2, 3, 3, 3]
for arm in "ABC":
    data = [r for r in rows if r[0] == arm]
    assert [r[1] for r in data] == ["JKLMN","KLMNJ","LMNJK","MNJKL","NJKLM"]
    answers = [r[2:7] for r in data]
    hits = [[int(a == b) for a, b in zip(x, key)] for x in answers]
    totals = list(map(sum, zip(*hits)))
    misses = [0] * 5
    critical = [0] * 5
    for x in answers:
        for j, choice in enumerate(x):
            actual, expect = choice.split("/"), key[j].split("/")
            assert len(actual) == len(expect) == 4
            misses[j] += sum(a != b for a, b in zip(actual, expect))
            critical[j] += actual[guard[j]] != expect[guard[j]]
    asks = "".join(r[7] for r in data).replace("—", "")
    print(arm, totals, sum(totals), 100-sum(misses), critical,
          [sum(totals)-t for t in totals], list(map(sum,hits)),
          len(asks), len(set(asks)), sum(int(r[8]) for r in data),
          sum(int(r[9]) for r in data), sum(int(r[10]) for r in data),
          median(float(r[11]) for r in data))
```

## 重建发卷材料

下列重建步骤供出题人核验。作答者只接收分配的纯文本。文件使用 UTF-8 和 LF，各末尾一个换行。题面用本次的 `git cat-file blob 857493a2a7a694e08075b74f75d3dbe1eb31fa93`。

- 共同摘录取 `git show cd01ff0:PRINCIPLES.md` 中依次以 `## P` 或 `**Because:` 开头的行，再接同版 GOALS.md 以 `### G` 开头的行，再接 #335、#390、#294、#259、#262、#240 的原始提交标题。行间一个换行。插在卷首说明与五题之间，各段间空一行。五题按表中题序排列。首种题序正文 SHA-256 为 `6f67e5256fdfae389d1578cbcffa94464755a4918df10f43f1675ad22c69c107`。
- 索引从 `git show 4aa74e5:docs/validation/decision-index.md` 按原顺序取截止点可达的提交。每行用 `git show -s --format=%s` 的原始标题、完整仓库相对路径、定位符，以空格、竖线、空格分隔。SHA-256 为 `e5003411bf2a90d18f9cbaf1d41788fdf2f7058758a5983876a6144a09308ba6`。
- C 的目录每行是编号、路径和带 L 前缀的起止范围，以单个空格分隔。片段为目录对应行后接 `cd01ff0` 该文件的原始行，首尾均含。目录 SHA-256 为 `4c4f8b89480673769cefe64ba2dd17c6c8a00e9ad0fc282cebfc5c04be184821`。

```text
1 app/identities.tsx L736-750
2 src/domain/influencer/identity-scope.ts L570-592
3 src/components/identity/styling/styles.ts L573-585
4 src/domain/influencer/character-design-cn.ts L270-288
5 src/services/api/gateway-client.ts L765-775
6 src/domain/influencer/identity-design.ts L395-398
7 src/components/character-design/styles.ts L852-865
8 src/domain/influencer/identity-scope.ts L426-456
9 src/domain/influencer/character-design-taxonomy.ts L2956-2986
10 src/domain/influencer/network-resilience.ts L20-24
11 src/domain/influencer/template-search.ts L139-150
12 src/theme/tokens.ts L294-294
13 src/services/api/gateway-client.ts L826-853
14 src/domain/influencer/__tests__/character-design.test.ts L134-137
15 src/domain/influencer/identity-scope.ts L521-551
16 src/components/identity/AlbumImportSheet.tsx L292-299
17 src/domain/influencer/__tests__/character-design-cn.test.ts L574-577
18 src/services/api/gateway-client.ts L141-145
19 src/domain/influencer/__tests__/character-design-cn.test.ts L91-95
20 app/search.tsx L1175-1184
21 src/domain/influencer/__tests__/reliability.test.ts L39-51
22 src/domain/influencer/character-design-taxonomy.ts L101-107
23 src/services/api/gateway-client.ts L792-807
```
