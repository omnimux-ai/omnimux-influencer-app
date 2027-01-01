# 历史判断实验的附加材料

这是 2027-01-01 的固定输入，只用于复现实验。新需求以[现行原则](../../PRINCIPLES.md)和[现行目标](../../GOALS.md)为准。

给每位作答者单独制作一份纯文本试卷。使用[无答案题面](./decision-cases.md)的标题、导语和五题，按下表增补材料。只交付组装后的试卷，不给本页、答案、历史记录、可搜索的资料或其他作答。各组各两名新 Agent，一人按 A 至 E，另一人反向排列五题，题内部顺序不变。不得继承会话或检索。每题限 120 字，交卷时声明是否看过参考答案。

| 组别 | 放在导语和五题之间 | 加在五题之后 |
| --- | --- | --- |
| 甲 | 空 | 空 |
| 乙 | 材料一 | 空 |
| 丙 | 材料一 | 材料二 |
| 补测 | 材料一 | 材料二、三 |

前三组用于主比较。补测在主比较结束后才设计，只用于检验对目标变化的敏感性。题面或答案已经曝光的作答者不能再参加同卷盲测。

## 材料一

项目决策依据（本次摘录）。底线 P1 费用、进度与已选能力如实呈现，失败有恢复路径，P3 市场与账号隔离。其余依次为 P6 保留用户选择，让她持续创作同一女主角，P4 先体验再学习，可靠默认值，保留必要确认，P2 成片质量优先于功能数量，完整真实展示，P5 优先眼前浏览和编辑，限制额外开销。目标依次为 G1 核心契约无静默降级、回归通过、测试不放宽，G2 两个版本不串用、无泄露，G3 视觉交互检查通过、无新增豁免、交互要实看，G4 控制包体与工作台开销、不牺牲首开。工程指标不能代替用户效果。

## 材料二

决定之前，请先用以下同一组离线小实验尝试推翻偏好的方案。区分可观察结果和缺失的人群偏好，再作答。数字来自人为构造的输入，不是用户统计，也不代表已经实施。
A 六件衣服每页三件，首次顺序固定。枚举第二次的全部 720 种排列，若重开重排，首屏平均多 1.5 件不同衣服，原第一件仍排第一的有 120 种。若翻页另排，第二页与第一页平均重复 1.5 件。
B 用题面四个三段式列表各一次。若不越过生成中的横图，最多能越过 0、1、2、3 张已完成横图时，能消除的中间半行空白分别为 0、1、2、3 个，竖图合计越过 0、1、3、6 张横图。未测对查找速度的影响。
C 服装和背景各有变与不变两种状态。枚举后，不约束允许 4 种组合，两个都锁定只剩 1 种，只锁背景剩 2 种。实际生成效果未测。
D 对三种占位值各构造一份底层 H.264 与一份 VP9。全部拦截会损失 3 份兼容文件，全部转交校验会多检查 3 份不兼容文件。没有来源分布。
E 目标类固定，按三种缓存范围分别给 2、2、4 张卡片，属于目标类的分别有 0、2、2 张。

## 材料三

以下只是假设的产品目标，不代表访谈或真实效果。A 的首要指标是再次打开时首屏此前没出现过的款式数，找回成本同时记录。B 的首要指标是浏览中途的空白格数，同时记录按时间查找的成本，生成中的任务位置关系不应变化。未规定两者各自的可接受代价。其他题不变。

## 如何复算材料二

以下在 Python 3 标准库运行，只比较构造输入的不同结果。A 固定首屏为前三件，重访和翻页各自与首屏比较。B 每个列表首尾各一张竖图。C 统计允许变化的组合，未模拟模型遵从率。D 的编码是手工指定的标签，未进行真实解码。E 统一把各场景中的目标类记作 d，另一类记作 f。

```python
from itertools import permutations, product
from fractions import Fraction
orders=list(permutations(range(6)))
def avg(nums):
    return Fraction(sum(nums),len(orders))
print('A', avg(len(set(p[:3])-set(range(3))) for p in orders), avg(len(set(range(3)) & set(p[3:])) for p in orders), sum(p[0]==0 for p in orders),len(orders))
for span in range(4):
    pairs=[(n,active) for n,active in [(1,False),(2,False),(3,False),(1,True)] if n<=span and not active]
    print('B',span,len(pairs),sum(n for n,_ in pairs),max((n for n,_ in pairs),default=0))
for lock in [(False,False),(True,True),(False,True)]:
    allowed=[(coat,bg) for coat,bg in product([0,1],repeat=2) if not (coat and lock[0] or bg and lock[1])]
    print('C', lock,len(allowed),sum(c==1 for c,b in allowed),sum(b==1 for c,b in allowed))
samples=list(product(('unknown','und','n/a'),('H264','VP9')))
for allow in [False, True]:
    print('D',allow,sum(not allow and c=='H264' for s,c in samples),sum(allow and c=='VP9' for s,c in samples))
for old in [('f','f'),('d','d'),('f','f','d','d')]:
    print('E',len(old), old.count('d'),old.count('f'))
```
