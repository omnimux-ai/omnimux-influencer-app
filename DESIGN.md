---
version: "4.1"
name: "Starmiro Atelier Glass & Tonal Motion"
description: "A darkroom-first mobile creative studio for women creators combining Apple optical clarity, continuous-curvature squircles, and generous whitespace with Google Material-inspired soft dynamic tonal accents, pill CTAs, and interruptible spring motion. Neutral obsidian surfaces protect female skin tones and garment color accuracy; translucent Liquid Glass and blur belong strictly to floating chrome."

colors:
  bg-app: "#09090B"
  surface-card: "#131316"
  surface-soft: "#18181C"
  surface-control: "#1E1E24"
  surface-elevated: "#24242A"
  surface-media: "#0B0B0D"
  surface-studio-grey: "#B4B4B4"
  surface-ink: "#F8F7F4"
  surface-ink-hover: "#ECEAE5"
  text-primary: "#FFFFFF"
  text-secondary: "rgba(255, 255, 255, 0.72)"
  text-muted: "rgba(255, 255, 255, 0.56)"
  text-disabled: "rgba(255, 255, 255, 0.30)"
  text-on-ink: "#0B0B0D"
  text-on-ink-muted: "rgba(11, 11, 13, 0.58)"
  hairline: "rgba(255, 255, 255, 0.08)"
  hairline-strong: "rgba(255, 255, 255, 0.16)"
  glass-edge: "rgba(255, 255, 255, 0.18)"
  media-edge: "rgba(255, 255, 255, 0.10)"
  media-dim: "rgba(9, 9, 11, 0.44)"
  media-scrim: "#09090B"
  pure-black: "#000000"
  backdrop-dim: "rgba(0, 0, 0, 0.68)"
  backdrop-full-web: "#050507"
  grabber: "rgba(255, 255, 255, 0.24)"
  surface-tile: "rgba(255, 255, 255, 0.08)"
  surface-tile-border: "rgba(255, 255, 255, 0.11)"
  success: "#4ADE80"
  success-bg: "rgba(74, 222, 128, 0.16)"
  success-border: "rgba(74, 222, 128, 0.45)"
  success-text: "#DCFCE7"
  warning: "#FBBF24"
  warning-border: "rgba(251, 191, 36, 0.48)"
  error: "#F87171"
  error-bg: "rgba(248, 113, 113, 0.16)"
  error-border: "rgba(248, 113, 113, 0.50)"
  error-text: "#FECACA"
  progress-track-on-ink: "rgba(11, 11, 13, 0.16)"
  progress-track-on-dark: "rgba(255, 255, 255, 0.16)"

accents:
  default: "studio-rose"
  studio-rose:
    label: "柔雾玫瑰"
    primary: "#F29BB5"
    on-primary: "#1A0B11"
    light: "#F8C4D4"
    container: "rgba(242, 155, 181, 0.18)"
    on-container: "#FFD6E2"
    border: "rgba(242, 155, 181, 0.68)"
    glow: "rgba(242, 155, 181, 0.22)"
  warm-peach:
    label: "暖桃珊瑚"
    primary: "#F5A98E"
    on-primary: "#1A0E0A"
    light: "#FCD0BF"
    container: "rgba(245, 169, 142, 0.18)"
    on-container: "#FFE0D4"
    border: "rgba(245, 169, 142, 0.68)"
    glow: "rgba(245, 169, 142, 0.22)"
  champagne-gold:
    label: "香槟流金"
    primary: "#E6C79C"
    on-primary: "#17120A"
    light: "#F2DFC2"
    container: "rgba(230, 199, 156, 0.18)"
    on-container: "#F7E7CE"
    border: "rgba(230, 199, 156, 0.68)"
    glow: "rgba(230, 199, 156, 0.20)"
  pearl-sage:
    label: "雾青珠光"
    primary: "#9ED9C5"
    on-primary: "#091712"
    light: "#C6EDE0"
    container: "rgba(158, 217, 197, 0.18)"
    on-container: "#D4F5E9"
    border: "rgba(158, 217, 197, 0.68)"
    glow: "rgba(158, 217, 197, 0.20)"

materials:
  glass-chrome:
    liquid-glass-style: "regular"
    blur-intensity: 48
    tint-overlay: "rgba(14, 14, 18, 0.56)"
    web-backdrop: "saturate(180%) blur(20px)"
    web-tint: "rgba(14, 14, 18, 0.72)"
    solid-fallback: "rgba(12, 12, 16, 0.94)"
  glass-floating:
    liquid-glass-style: "regular"
    blur-intensity: 42
    tint-overlay: "rgba(22, 22, 26, 0.62)"
    web-backdrop: "saturate(180%) blur(20px)"
    web-tint: "rgba(22, 22, 26, 0.78)"
    solid-fallback: "rgba(22, 22, 26, 0.95)"
  glass-clear:
    liquid-glass-style: "clear"
    blur-intensity: 28
    tint-overlay: "rgba(9, 9, 11, 0.42)"
    web-backdrop: "saturate(180%) blur(16px)"
    web-tint: "rgba(14, 14, 16, 0.58)"
    solid-fallback: "rgba(14, 14, 16, 0.88)"
  sheet-surface:
    solid-fallback: "rgba(19, 19, 22, 0.96)"

typography:
  display-kpi:
    fontFamily: "System (SF Pro Display / PingFang SC)"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 1.12
    letterSpacing: -0.6px
    fontVariant: "tabular-nums"
  title-hero:
    fontFamily: "System (SF Pro Display / PingFang SC)"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 1.22
    letterSpacing: -0.35px
  title-page:
    fontFamily: "System (SF Pro Text / PingFang SC)"
    fontSize: 17px
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: -0.2px
  title-section:
    fontFamily: "System (SF Pro Text / PingFang SC)"
    fontSize: 16px
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: -0.15px
  card-title:
    fontFamily: "System (SF Pro Text / PingFang SC)"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 1.33
    letterSpacing: 0
  body:
    fontFamily: "System (SF Pro Text / PingFang SC)"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0
  label:
    fontFamily: "System (SF Pro Text / PingFang SC)"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.28
    letterSpacing: 0
  caption:
    fontFamily: "System (SF Pro Text / PingFang SC)"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.38
    letterSpacing: 0
  micro:
    fontFamily: "System (SF Pro Text / PingFang SC)"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.33
    letterSpacing: 0

rounded:
  none: 0px
  xs: 8px
  sm: 12px
  card: 18px
  media: 22px
  input: 24px
  sheet: 28px
  pill: 999px

spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  xxl: 32px
  section: 28px

motion:
  spring-tactile:
    damping: 22
    stiffness: 420
    mass: 0.8
    pressScale: 0.96
  spring-morph:
    damping: 26
    stiffness: 320
    mass: 0.9
  spring-sheet:
    damping: 28
    stiffness: 280
    mass: 0.95
  spring-toast:
    damping: 24
    stiffness: 340
    mass: 0.85

components:
  button-primary-pill:
    backgroundColor: "{accents.active.primary}"
    textColor: "{accents.active.on-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    minHeight: 44px
    motion: "{motion.spring-tactile}"
    border: none
  button-tonal-pill:
    backgroundColor: "{colors.surface-control}"
    textColor: "{colors.text-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    minHeight: 44px
    motion: "{motion.spring-tactile}"
    border: none
  button-ink-pill:
    backgroundColor: "{colors.surface-ink}"
    textColor: "{colors.text-on-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    minHeight: 44px
    motion: "{motion.spring-tactile}"
    border: none
  header-glass:
    material: "{materials.glass-chrome}"
    textColor: "{colors.text-primary}"
    typography: "{typography.title-page}"
    borderBottom: "hairline {colors.hairline}"
  sheet-glass:
    backgroundColor: "{colors.surface-card}"
    backdropColor: "{colors.backdrop-dim}"
    roundedTop: "{rounded.sheet}"
    borderCurve: "continuous"
    grabberColor: "{colors.grabber}"
    motion: "{motion.spring-sheet}"
    border: none
  segmented-pill:
    trackBackground: "{colors.surface-tile}"
    indicatorBackground: "{accents.active.container}"
    indicatorBorder: "{accents.active.border}"
    activeTextColor: "{accents.active.on-container}"
    inactiveTextColor: "{colors.text-secondary}"
    rounded: "{rounded.pill}"
    motion: "{motion.spring-morph}"
  toast-glass:
    backgroundColor: "{colors.surface-elevated}"
    elevationShadow: "0 4px 8px rgba(0, 0, 0, 0.28)"
    textColor: "{colors.text-primary}"
    typography: "{typography.caption}"
    rounded: "{rounded.pill}"
    motion: "{motion.spring-toast}"
  card-tonal:
    backgroundColor: "{colors.surface-card}"
    rounded: "{rounded.card}"
    borderCurve: "continuous"
    border: none
  card-media:
    backgroundColor: "{colors.surface-media}"
    rounded: "{rounded.card}"
    borderCurve: "continuous"
    border: "1px {colors.media-edge}"
  floating-icon-glass:
    material: "{materials.glass-clear}"
    size: 44px
    rounded: "{rounded.pill}"
    motion: "{motion.spring-tactile}"
---

# DESIGN.md — 星镜拍（Starmiro）品牌视觉与全端 UI 设计规范

> **设计体系名称**：`Atelier Glass & Tonal Motion`（v4.1 高定光影暗房 × 活力交互）
> **仓库范围**：`omnimux-influencer-app`（iOS / Android / Web H5 全端与品牌宣发视觉）
> **方法论基准**：以 YAML 机器可读 Token 头 + `{token.ref}` 强引用 + Apple 光学通透秩序 + Google 动态色调与弹性交互为骨架，融合原生导航语义、动效频次门控、手势两阶段物理、表单防错恢复与认知负荷控制。
> **权威地位**：本文件是星镜拍所有页面路由、共享组件、设计 Token、界面文案、App Icon 及对外宣发样机视觉的**单一真源（Single Source of Truth）**，并在 [`AGENTS.md`](./AGENTS.md) 注册强制执行。

---

## 1. Overview & Authority

### 1.1 North Star

**底层画布保持绝对中性的暗房秩序，让女性人像肤色与服装面料色准零干扰地呈现；悬浮控制层采用克制的光学通透玻璃材质与充裕留白，让导航与工具退居幕后；主按钮、选中容器、关键数字与交互反馈引入柔和明亮的动态主题色与物理弹簧动效，令产品既精致克制，又年轻友好、充满生命力。**

**品牌正反属性锚点（防止演进时失真为临近失败形态）**：

| 目标属性 | 临近失真反属性（禁止滑向） | 可观测落点 |
| :--- | :--- | :--- |
| 暗房影棚精准 | 冷峻极客工控 | 纯中性黑底 `#09090B` + `tabular-nums`，但保留温润中文措辞与饱满女性人像主视觉 |
| 柔雾年轻活力 | 甜腻荧光买量粉 | 4 套低眩光柔和动态色（如 `#F29BB5` 配深墨字 `#1A0B11`），强调色面积 `<= 12%` 且零发光阴影 |
| 光学通透轻盈 | 内容卡片泛滥玻璃化 | 玻璃模糊仅限顶栏、底栏 Dock、悬浮控制钮等铬件层，内容卡片坚持哑光色调表面 |

### 1.2 Surface Archetype & Audience

- **界面原型**：Mobile Native Creative Studio（iOS 375–430pt、Android、Web/H5 居中限宽 `430px`）。
- **纯女性专属定位（Women-Only Boundary）**：
  - 星镜拍（Starmiro）专为女性创作者打造（秀场/颜值/才艺女主播、颜值/穿搭女博主、女装店播主播及服务女主播的公会编导）。
  - 所有产品方案、页面设计、视觉组件、爆款模板、妆造穿搭与发型预设、提示词示例、主题色板命名、内置人像素材、界面文案及对外宣发物料，主体一律为女性；不设虚拟分身或动物/宠物替身角色。
  - 真人妆造工作台中的「动物」参考项（如猫咪、小狗、骏马）仅作为女性人像写真的同框合拍元素，主体始终是女性本人。
  - 除用户在当前任务中明确指定外，严禁设计或引入男性人设、男性模板、男装与男性妆发预设、男性示例成片，以及性别切换、男女通用等扩展方案。
- **使用场景锚点**：晚间 19:00–24:00 黄金开播间隙暗光操作（不刺眼、两步出片）+ 高审美博主内容创作（零电光紫、零荧光粉、零买量工具感）。

### 1.3 Brand Mark & Icon Isolation Boundary

- **App Icon（`assets/icon.svg`、`assets/icon.png`、`assets/logo.svg` 与自适应图标）**：保持纯黑底板 `{colors.pure-black}`、白色交错蝴蝶丝带主体及 `#9E2BFF` / `#E61CB5` / `#FF2478` / `#FF471A` 多层霓虹光晕（`assets/icon.png` 需满足 `1024×1024` 8-bit 无 Alpha `colorType: 2` PNG 且 `<= 300 KiB`）。
- **端内视觉隔离**：霓虹渐变与发光效果**仅限品牌图标与 Favicon 资产**；App 端内所有页面路由、表面底色、描边、主 CTA 与控件严格执行本规范的中性暗房 + 柔和动态主题色系，严禁引入紫蓝光污染或霓虹发光按钮。
- **对外宣发海报**：回归深邃暗房底调，内嵌手机样机必须忠实还原端内 `v4.0` 视觉语法（严禁端内与宣发割裂）。仅对外宣传海报主标题允许使用高对比宋体（`"Songti SC", "Noto Serif SC", serif`），App 端内统一使用系统无衬线体。

### 1.4 Conflict Precedence & Styling Stack

冲突裁决顺序（从高到低）：
1. 用户在当前任务中的显式指令或覆盖条件；
2. 本文件（`DESIGN.md`）与 [`AGENTS.md`](./AGENTS.md) 中的工程及 UI 契约；
3. 共享实现（[`src/theme/tokens.ts`](./src/theme/tokens.ts) 与 [`src/components/ui/`](./src/components/ui/)）；
4. 历史市场研究文档（[`docs/market-research-and-brand-positioning.md`](./docs/market-research-and-brand-positioning.md)）与旧版宣发稿。

**唯一技术栈**：React Native `StyleSheet` + [`src/theme/tokens.ts`](./src/theme/tokens.ts)（Web 壳层配合 [`app/+html.tsx`](./app/+html.tsx)）+ `lucide-react-native` 单一图标库；动效与手势沿用仓内已安装的 RN `Animated`（原生驱动）与 `react-native-gesture-handler`。严禁引入第二套 CSS/Tailwind/UI 组件库或未授权的新动画依赖。

**精修与重设计边界及豁免升格**：日常 PR 属于**精修（Refinement）**，必须保留本规范锁定的色板、字体、圆角体系与既有业务行为，严禁夹带重设计；仅在用户明确批准替换视觉世界时才更新 `DESIGN.md` 全局基线。同一局部视觉例外若连续出现 `>= 3` 次，须正式升格写入本规范变体或 Token，或按漂移清理，不得长期靠临时豁免维持。

### 1.5 Design Dials

| 维度 | 档位 | 可观测工程约束 |
| :--- | :--- | :--- |
| **密度（Density）** | `4.5/10` | 略宽松的移动创作节奏，优先用留白与色调分离替代框线 |
| **版式变化度（Variance）** | `5/10` | 主视觉锚定清晰，主次操作卡比例拉开（`1.55 : 1`），人像构图稳定 |
| **动效预算（Motion）** | `5/10` | 交互控件全量接入原生驱动物理弹簧按压、滑块形变与抽屉弹性过渡，无无意义循环漂浮 |
| **能量（Energy）** | 低底高点 | 暗房背景极静，成片内容极亮，动态主题胶囊适度轻盈有活力 |
| **质感（Finish）** | 光学通透 | 悬浮层用原生 Liquid Glass / 磨砂玻璃，内容层用哑光色调表面与连续曲率圆角 |
| **色温（Temperature）** | 中性暗底 + 柔和动态色 | 零蓝紫偏中性黑底，4 套低眩光女性高定动态色板可选 |

---

## 2. Colors & Dynamic Tonal Accents

> 核心原则：**暗房画布绝对中性（零紫蓝偏）；主按钮与选中态使用柔和明亮的动态主题色配深墨字；非人像区域强调色总面积 `<= 12%`（主按钮单屏最多 1 处突出）；主 CTA 零霓虹发光投影。**

### 2.1 Neutral Darkroom Surface Ladder & Ink Roles

| Token | Value | Use |
| :--- | :--- | :--- |
| `{colors.bg-app}` | `#09090B` | 全屏根画布与 `+html.tsx` 首屏底色 |
| `{colors.surface-card}` | `#131316` | 一级无边框色调面板、BottomSheet 主体、分组列表容器 |
| `{colors.surface-soft}` | `#18181C` | 二级柔和底面、未选中选项行、次要卡片 |
| `{colors.surface-control}` | `#1E1E24` | 柔和次级胶囊按钮、未选中工具卡与星钻余额胶囊底面 |
| `{colors.surface-elevated}` | `#24242A` | 激活态中性浮起表面、按压微提亮表面 |
| `{colors.surface-media}` | `#0B0B0D` | 媒体容器加载占位底色（零蓝偏） |
| `{colors.surface-studio-grey}` | `#B4B4B4` | 灰底标尺/影棚对比底面 |
| `{colors.surface-ink}` / `{colors.surface-ink-hover}` | `#F8F7F4` / `#ECEAE5` | 中性高对比象牙白胶囊变体（保留用于少数需绝对无色偏主动作） |
| `{colors.text-primary}` | `#FFFFFF` | 一级标题、核心数字、强操作文本（对 `bg-app` `19.90:1`） |
| `{colors.text-secondary}` | `rgba(255, 255, 255, 0.72)` | 副标签、未选中 Tab、说明文案（对 `surface-card` `9.80:1`） |
| `{colors.text-muted}` | `rgba(255, 255, 255, 0.56)` | 辅助元信息、时间戳、占位提示（对 `surface-card` `6.2+ : 1`） |
| `{colors.text-disabled}` | `rgba(255, 255, 255, 0.30)` | 禁用文本（配合整体 `opacity: 0.42` 与原生 `disabled`） |
| `{colors.text-on-ink}` / `{colors.text-on-ink-muted}` | `#0B0B0D` / `rgba(11, 11, 13, 0.58)` | 落在象牙白胶囊上的深墨主/次字色（`18.36:1`） |
| `{colors.hairline}` / `{colors.hairline-strong}` | `rgba(255, 255, 255, 0.08)` / `rgba(255, 255, 255, 0.16)` | 极克制结构分隔细线、分组内缩进线与输入框边界 |
| `{colors.media-edge}` | `rgba(255, 255, 255, 0.10)` | 人像/视频媒体框 `1px` 纯中性内描边（防止浅色影棚图融于暗底） |
| `{colors.success}` / `{colors.warning}` / `{colors.error}` | `#4ADE80` / `#FBBF24` / `#F87171` | 仅用于真实成功、星钻预警、错误状态；禁止用作装饰色 |

### 2.2 Dynamic Women-Only Atelier Accent Palettes (4 Presets)

借鉴 Google Material 3 的 **Tonal Color Roles** 机制，端内保持暗房大底不变，用户可在「我的」页自由切换 4 套面向女性创作者的高定柔和主题色板（本地持久化，实时全端生效，切换时遵循 Show, Don't Tell 不弹冗余 Toast）：

| Palette ID | 中文名 | `primary` | `on-primary` | 实测主按钮对比度 | `container`（18% 柔和容器） | `on-container` | 实测容器文字对比度 | `border` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `studio-rose`（默认） | 柔雾玫瑰 | `#F29BB5` | `#1A0B11` | `9.21:1` (AAA) | `rgba(242, 155, 181, 0.18)` | `#FFD6E2` | `9.5+ : 1` (AAA) | `rgba(242, 155, 181, 0.68)` |
| `warm-peach` | 暖桃珊瑚 | `#F5A98E` | `#1A0E0A` | `9.85:1` (AAA) | `rgba(245, 169, 142, 0.18)` | `#FFE0D4` | `9.8+ : 1` (AAA) | `rgba(245, 169, 142, 0.68)` |
| `champagne-gold` | 香槟流金 | `#E6C79C` | `#17120A` | `11.54:1` (AAA) | `rgba(230, 199, 156, 0.18)` | `#F7E7CE` | `9.5+ : 1` (AAA) | `rgba(230, 199, 156, 0.68)` |
| `pearl-sage` | 雾青珠光 | `#9ED9C5` | `#091712` | `11.54:1` (AAA) | `rgba(158, 217, 197, 0.18)` | `#D4F5E9` | `9.9+ : 1` (AAA) | `rgba(158, 217, 197, 0.68)` |

> **颜色角色约束**：
> - **主按钮**：使用 `{accents.active.primary}` 实底 + `{accents.active.on-primary}` 深墨字（禁止在浅亮主题色上使用纯白字）。
> - **柔和选中容器与胶囊标签**：使用 `{accents.active.container}` + `{accents.active.on-container}`，常规状态无硬灰框；容器内次级文字须沿用同色系调和文字（严禁糊上发脏纯灰）；需要强选焦点时仅加单层 `1px` `{accents.active.border}`（`>= 3:1`）。
> - **局部氛围微光（`glow`）**：仅限会员星钻总额卡片或关键状态焦点区以极柔和方式点缀，禁止铺满整页背景或做霓虹光斑。
> - **人像对比与媒体浮条**：保持纯中性玻璃，避免主题色渗入用户肤色判断区。

### 2.3 Contrast Floor (WCAG 2.1 AA/AAA)

- 常规正文与按钮标签对所在底面对比度 **`>= 4.5:1`**；动态主题主按钮与柔雾容器文字目标 **`>= 7.0:1`**（由纯领域单测锁定）。
- 大号标题（`>= 18pt` 或 `>= 14pt` 加粗）、功能图标与聚焦/选中环对比度 **`>= 3:1`**。
- `{colors.hairline}` 与 `{colors.hairline-strong}` 对比度低于 `3:1`，**仅作装饰性微弱分层，严禁充当交互边界或选中状态的唯一区分信号**。

---

## 3. Materials, Elevation & Optical Depth

### 3.1 Optical Glass & Liquid Glass Layering Rules

借鉴 Apple Liquid Glass 与 HIG 材质分层约束，玻璃与磨砂材质**只允许用于悬浮在内容之上的功能铬件层（Floating Chrome）**，严禁放置在普通内容卡片、列表行、表格单元或全屏背景上：

| Material Token | 实现层级 | 适用场景 | 禁止场景 |
| :--- | :--- | :--- | :--- |
| `{materials.glass-chrome}` | iOS 26+ `GlassView(regular)` / 旧 iOS `BlurView(48)` + 暗色色调层 / Web `saturate(180%) blur(20px)` | `OverlayHeader` 顶栏、吸底工作台工具 Dock（`RemakeStyleDock`、`remake` 底栏） | 普通卡片、列表容器、表单行 |
| `{materials.glass-floating}` | 同上（`blurIntensity: 42`）；遇淡入淡出动画容器须设 `allowLiquidGlass: false` | `ToastHost`、AI 修图浮层输入卡（`RetouchComposer`）、弹窗内悬浮操作提示 | 静态页面正文区域 |
| `{materials.glass-clear}` | iOS 26+ `GlassView(clear)` / 旧 iOS `BlurView(28)` + `42%` 暗遮罩 | 压在封面海报/全屏照片/视频之上的圆形导航与播放控制胶囊 | 白字易失可读性的杂乱背景（须加暗遮罩） |

### 3.2 Platform Fallback & Pitfall Guardrails

1. **`GlassView` 透明度坑点防护**：iOS 26 原生 `GlassView` 及其祖先节点在动画至 `opacity: 0` 时会出现渲染失效。凡需在 `opacity: 0 ↔ 1` 间切换的浮层（如 `ToastHost`、`FullscreenImageViewer`、`FullscreenVideoViewer`），**必须**传 `allowLiquidGlass={false}`，回退为 `BlurView` + 半透明暗底。
2. **`Reduce Transparency` 与 Android 降级**：开启系统「降低透明度」或在 Android 平台运行时，所有 `GlassSurface` 自动回退至对应 `solid-fallback` 高对比不透明表面 + 极细光学边，保证清晰可读且零性能损耗。
3. **禁止玻璃套玻璃**：避免在已有 `GlassSurface` 内部直接再叠一层大面积高模糊 `GlassSurface`；次级控件优先用 `{colors.surface-tile}` 或 `{colors.surface-control}` 色块区分。
4. **阴影克制**：深色界面中**禁止**大面积弥散黑影（如 `shadowRadius: 18, shadowOpacity: 0.45`）和彩色霓虹发光投影；层级靠「表面明度阶梯 + 留白 + 悬浮光学玻璃」表达。

---

## 4. Typography

1. **字体族**：端内全界面使用系统默认无衬线体（iOS `SF Pro` / `PingFang SC`；Web 根节点启用 `-webkit-font-smoothing: antialiased` 与 `-moz-osx-font-smoothing: grayscale`）。禁止为展示数字引入第三套等宽字体。
2. **命名排版阶梯（拉大标题/核心数据与正文字重对比）**：

| Token | Size | Weight | Line Height | Tracking | Use |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `{typography.display-kpi}` | `32pt` | `700` | `1.12` | `-0.6px` | 会员/钱包总星钻余额（强制 `tabular-nums`） |
| `{typography.title-hero}` | `22pt` | `700` | `1.22` | `-0.35px` | 首页核心主行动卡标题、重点引导标题 |
| `{typography.title-page}` | `17pt` | `600` | `1.25` | `-0.2px` | `OverlayHeader` 页面标题、BottomSheet 标题 |
| `{typography.title-section}` | `16pt` | `700` | `1.30` | `-0.15px` | 分区标题（中文 `<= 8–10` 字） |
| `{typography.card-title}` | `15pt` | `600` | `1.33` | `0` | 卡片标题、分组列表行主标签 |
| `{typography.body}` | `15pt` | `400` | `1.50` | `0` | 正文、说明与阅读段落 |
| `{typography.label}` | `14pt` | `600` | `1.28` | `0` | 胶囊按钮标签、强交互控件 |
| `{typography.caption}` | `13pt` | `400` | `1.38` | `0` | 次级标签、未选中 Tab、首屏辅助文字 |
| `{typography.micro}` | `12pt` | `500` | `1.33` | `0` | 元数据、时长、缩略卡名（**中文绝对下限**） |

3. **排版红线**：
   - **Web/H5 所有 `<TextInput>` 硬性 `fontSize >= 16`**，防止 iOS Safari 聚焦自动放大。
   - **严禁出现 `9–11pt` 微小灰字**；首屏关键可读内容 `>= 13pt`。
   - **等宽数字（`tabular-nums`）**：星钻余额、消耗数值、视频时长（`12s`）、进度百分比、时间戳一律启用 `fontVariant: ['tabular-nums']`。
   - **粗体克制**：正文中禁止大段加粗（`< 35%`），标题与关键数字果断拉开 `700` vs `400` 对比，避免整屏停留在平淡的 `500`。
   - **中文排印**：数字与单位不跨行断开（如 `12 秒`、`35 星钻`）；中英文及数字间保留单个半角空格（保留 `3D`、`4K`、`H5`、`360°` 等紧凑惯例）；英文辅助标签使用 Sentence case，禁用拉宽字距的全大写微标。

---

## 5. Layout & Whitespace

1. **分层优先级（Space First, Tonal Shift Second, Hairline Last）**：
   - 必须按「**1. 邻近性与留白 → 2. 字阶与字重对比 → 3. 柔和表面色差（Tonal Shift） → 4. 极细单层分割线**」顺序建立结构。
   - **能用色差和留白分清，就不加 `borderWidth: 1`**。同质分组列表（如「我的」「关于」页导航项）应合并为一张无外框 `{colors.surface-card}` 柔和面板，内部行间仅用左缩进 `hairline` 或留白分隔。
   - **嵌套边框硬上限 `<= 2` 层**；严禁带边面板内再包带边轨道、带边小卡和带边缩略图（Card-ception）。
   - **禁单侧装饰色条**：禁止在连续曲率圆角卡片的左侧、顶部等单边添加 `borderLeftWidth` 装饰色条（所有状态均优先用完整细边、柔和底色或前置图标/标签表达）。
   - **认知负荷控制（工作记忆 `<= 4`）**：单步工具栏或弹层中并列的显性决策项保持精简（建议 `<= 4` 组），次要参数收纳进渐进披露抽屉；避免「记忆桥」，在造型微调与生成确认步骤中保持当前 `出镜形象` 与 `参考视频` 缩略上下文可见。
2. **间距网格（4 / 8pt 基准）**：
   - 统一复用 `SPACING`（`xs: 4`、`sm: 8`、`md: 12`、`lg: 16`、`xl: 24`、`xxl: 32`、`section: 28`）。
   - 由父容器掌控模块间距，子组件只管内部 padding，禁止三层包裹叠加冗余留白。
3. **人像与媒体构图（纯女性摄影核心区）**：
   - 全部内置人像示例图、模板封面、造型预览图与宣发样机必须为女性出镜，严禁男性模特或动物替身。
   - 人像槽位强制声明 `aspectRatio`（优先 `3/4` 或 `4/5`），以面部与肩颈为裁剪锚点，避免切头切脸。
   - 媒体卡片仅使用 `1px` 纯中性 `{colors.media-edge}` 内描边，严禁在人像/视频封面上叠加非交互角标贴纸（如 `[6s]`、`[HD]`、`[默认]`）或超过卡片高度 `20%` 的重黑遮罩。
4. **工作台 5 项减法标杆（以 `app/remake.tsx` 为蓝本）**：
   1. **去套娃**：移除「造型参考」外层描边盒，用留白与底部磨砂抽屉通透展示；
   2. **解放人像**：双主槽采用图外顶置无框标题（`出镜形象` / `参考视频` + 等宽时长），点击已选卡片直接更换；
   3. **删回声**：移除选卡下方重复复述已选结果的胶囊标签；
   4. **实态化**：不渲染静态规则说明书胶囊，仅在具备真实状态后呈现可交互入口；
   5. **降噪 CTA**：主操作按钮采用柔和动态主题胶囊 + 等宽星钻数值，零荧光投影。

---

## 6. Shapes & Continuous Curvature

采用 **Apple Squircle × Google Pill** 二元形状语法：

1. **结构骨架 → Apple 连续曲率圆角（Squircle）**：
   - 所有非胶囊、非纯圆形的卡片、媒体槽位、底部弹窗与分组面板在 iOS 上**强制启用 `borderCurve: 'continuous'`**（统一复用 `SQUIRCLE` 常量）。
   - 紧密嵌套且 `padding <= 24pt` 的容器遵守同心圆角：**`outerRadius = innerRadius + padding`**（例如外卡 `card: 18`、内边距 `6` 时，内部缩略图圆角取 `sm: 12`）。
2. **关键交互与标签 → Google 柔和胶囊（Pill）**：
   - 主/次按钮、筛选标签、分段轨道与滑动指示器、星钻余额胶囊、Toast 轻提示、Grabber 拖拽条统一使用 `{rounded.pill}`（`999`）。

| Token | Value | Use |
| :--- | :--- | :--- |
| `{rounded.none}` | `0px` | 通栏海报、全屏画布边缘 |
| `{rounded.xs}` | `8px` | 紧贴内缩的微缩图/色块（需 `SQUIRCLE`） |
| `{rounded.sm}` | `12px` | 卡片内缩略图、icon 底盒、小操作块（需 `SQUIRCLE`） |
| `{rounded.card}` | `18px` | 通用内容卡、分组面板、模板卡、人像槽位（需 `SQUIRCLE`） |
| `{rounded.media}` | `22px` | 首页主/次行动大卡、重点展示卡（需 `SQUIRCLE`） |
| `{rounded.input}` | `24px` | 大型浮层输入卡（如 `RetouchComposer`）（需 `SQUIRCLE`） |
| `{rounded.sheet}` | `28px` | `BottomSheetModal` 与各创作页底部工具栏/抽屉（`RemakeStyleDock`、形象设计、角色设计）顶圆角（需 `SQUIRCLE`） |
| `{rounded.pill}` | `999px` | 主/次按钮、筛选胶囊、SegmentedTrack、Toast、图标圆钮 |

3. **光学对齐**：
   - 图标加文字按钮：图标侧内边距比文本侧少 `2pt`（如左 `16`、右 `18`）。
   - 播放三角等非对称图标：向右微移 `+1.5~2pt` 以达成视觉居中。
   - 图标与文本按大写字母视觉中线对齐。

---

## 7. Motion Physics & Tactile Feedback

1. **4 档动效频次门控（克制优于堆砌）**：
   - **极高频（100+ 次/天，如顶/底 Tab 切换、滚动浏览、搜索键入）**：零多余进场或位移切换动画，优先直切保持跟手。
   - **常规高频（数十次/天，如按压、筛选点选、列表行点击）**：极克制反馈（`<= 150ms` 或轻触弹簧）；**列表行点击优先底色微提亮，避免整行宽卡片剧烈缩放**。
   - **偶发操作（BottomSheet 抽屉、模式弹层、Toast）**：标准弹簧过渡（`MOTION_SPRINGS.sheet` / `MOTION_SPRINGS.toast`）。
   - **首次/稀有时机（新手指引、首张形象完成）**：允许适度轻盈动效增强成就感，且必须支持跳过与减少动效降级。

2. **物理弹簧、原点约束与状态先行**：
   - 交互热路径统一复用 RN 原生驱动（`useNativeDriver: true`）`Animated.spring` 预设，并强制在启动新动画前 `stopAnimation()` 保证**可随时打断**：
     - **`{motion.spring-tactile}`**（`damping: 22, stiffness: 420, mass: 0.8`）：主/次按钮、工具卡、模板卡按压（`scale: 0.96`，禁止小于 `0.95`），松开带轻微回弹。
     - **`{motion.spring-morph}`**（`damping: 26, stiffness: 320, mass: 0.9`）：`SegmentedTrack` 胶囊指示器滑动微变形与状态切换（首次挂载不闪跳）。
     - **`{motion.spring-sheet}`**（`damping: 28, stiffness: 280, mass: 0.95`）：`BottomSheetModal` 与 `RemakeStyleDock` 抽屉弹出、吸附档位切换。
     - **`{motion.spring-toast}`**（`damping: 24, stiffness: 340, mass: 0.85`）：`ToastHost` 浮层胶囊上浮进场。
   - **禁从 `scale(0)` 凭空出现**：弹层与浮层进场须从 `scale(0.94–0.96)` + `opacity: 0` 起步；触发点锚定的浮出菜单从触发源方向展开，居中模态弹窗保持居中缩放。
   - **状态在点击瞬间提交**：禁止等待动画结束回调才更新选中/开关状态，禁止在动画期间禁用按钮或忽略快速连点；连点时必须从当前帧位置平滑转向最后一次意图。

3. **手势两阶段规范（贴合 `react-native-gesture-handler` + RN `Animated`）**：
   - **Track 阶段（手指按住）**：位置与手指 `1:1` 直接跟随，**零缓动、零弹簧滞后、零逐帧 React `setState`**，边界外施加柔和阻尼阻力。
   - **Release 阶段（手指松开）**：携带松手速度交接回原生驱动弹簧，短快甩按动量意图吸附档位，飞行途中允许随时重新抓取并从当前位置继续拖拽。

4. **性能与无障碍边界**：
   - 仅动画合成属性（`transform`、`opacity`），严禁交互热路径动画 `width`、`height`、`padding`、`margin`。
   - 禁止列表项、筛选结果逐行淡入或卡片/角标无意义循环漂浮。
   - 统一通过 `AccessibilityInfo.isReduceMotionEnabled()` 订阅无障碍设置：开启减少动效时剥离位移与缩放，仅保留平稳透明度变化或瞬时直切。

5. **Show, Don't Tell & Toast 严格作用域**：
   - 开关切换、主题色板切换、造型点选、参数联动、模式路由等已经在控件/画面中直接呈现的变化，**严禁**再弹 Toast 或横幅重复播报。
   - `ToastHost` 仅允许用于 3 类场景：① 非表单/非交易的轻量阻塞或提示；② 需关注的状态回执但无原地变更；③ 原地无视觉变化的后台动作回执（已复制、已保存到相册）。
   - **持久报错红线**：保存失败、任务生成失败、StoreKit 支付失败与表单校验错误**严禁仅靠 3–5 秒自动消失的 `ToastHost` 汇报**，必须持久展示在对应行内或 `ModalActionNotice` 区域直至问题解决或用户手动关闭。
   - 严禁往用户可见 UI 注入测试专用文案。

---

## 8. Components

### 8.1 Shared Primitives Contract (`src/components/ui/`)

- **`button-primary-pill`（`InkButton` `variant="primary"`）**：`{accents.active.primary}` 实底 + `{accents.active.on-primary}` 深墨字，无描边、无发光阴影，最小高度 `44pt`，`{rounded.pill}`，内置 `SpringPressable` 与 `tabular-nums` trailing 星钻值。
- **`button-tonal-pill`（`InkButton` `variant="secondary"`）**：`{colors.surface-control}` 无边框柔和色块 + `{colors.text-primary}`，最小高度 `44pt`，`{rounded.pill}`。
- **`button-ink-pill`（`InkButton` `variant="ink"`）**：`{colors.surface-ink}` 象牙白 + `{colors.text-on-ink}`，专用于需绝对无色偏的少数高对比动作。
- **`header-glass`（`OverlayHeader`）**：`{materials.glass-chrome}` 悬浮顶栏，去掉厚重纯黑底与粗 `1px` 底线（至多保留 `hairlineWidth` 光学边缘）；左返回/关闭圆钮与右星钻柔和胶囊均接入 `SpringPressable`。
- **`sheet-glass`（`BottomSheetModal`）**：顶部 `28pt` 连续曲率圆角 + `36×4` Apple Grabber 拖拽条，去除顶/标题底/底栏顶 3 条冗余硬横线（以留白与色调差区分），弹簧进场。
- **`segmented-pill`（`SegmentedTrack`）**：无双层描边的柔和轨道 `{colors.surface-tile}`（确保在深色玻璃 Dock 内仍具清晰边界）+ 单一物理弹簧滑动胶囊指示器（`{accents.active.container}` + `{accents.active.border}` + `hasDot` 动态色圆点）。
- **`toast-glass`（`ToastHost`）**：采用不透明浮起表面 `{colors.surface-elevated}`（`#24242A`）配克制阴影（`shadowOpacity: 0.28, shadowRadius: 8`）保证全屏媒体上高对比可读性（沿用 PR #186 修复），叠加 `{motion.spring-toast}` 弹簧上浮进场，绝对定位不挤动布局。
- **`card-tonal`**：无外框 `{colors.surface-card}` + `{rounded.card}` 连续曲率，同组多行以留白或左缩进 `hairline` 分隔。
- **`card-media`**：暗房中性底色（`{colors.surface-soft}` / `{colors.surface-control}` / `{colors.surface-media}`）+ `aspectRatio` + `{rounded.card}` 连续曲率，无浮贴角标。媒体容器本身不设 `borderWidth`（避免图片内缩露出 1–2px 白边或黑边），纯中性细边（`hairlineWidth` `{colors.media-edge}`）与选中高亮环统一作为 `pointerEvents="none"` 叠加层绘制在满铺图片上方。棚拍人物、体型、发型与妆容走 `cover`；需完整展示主体的穿搭与配饰走 `AmbientMediaImage` 模糊无缝补边，禁用亮白或写死不匹配的 `studioBackgroundColor`。
- **`floating-icon-glass`**：`44×44` 圆形 `{materials.glass-clear}` 交互按钮，压在海报/全屏媒体上使用。
- **`compact-filter-pill` / `compact-dock-icon`**：首页分类、搜索历史、修图建议、卡片头微按钮及各创作页底部工具栏/抽屉的图标与筛选胶囊统一采用 `32pt` 视觉高度（`32×32` 圆形图标或 `height: 32` 紧凑胶囊），外层保留 `44pt`（`TOUCH_TARGET_MIN`）透明触控热区，保证轻盈比例与舒适点按。

### 8.2 Full Interactive State Matrix

| 状态 | 强制要求 |
| :--- | :--- |
| **Default** | 覆盖变长真实中文标签、长用户名与多维度组合，检查换行与截断 |
| **Pressed / Active** | `scale(0.96)` 物理弹簧（不小于 `0.95`）+ `Haptics.selectionAsync()`，不触发邻近元素位移 |
| **Selected** | `{accents.active.container}` 柔雾容器 + 可选单层 `{accents.active.border}` 焦点环或滑动指示块（非纯颜色区分，配合字重/图标/ARIA 状态） |
| **Disabled** | `opacity: 0.42` + 原生 `disabled` / `accessibilityState={{ disabled: true }}` |
| **Loading** | 保留几何占位（`aspectRatio` / 骨架高度），已知失败立即停止转圈 |
| **Empty** | 平静说明原因 + 最多 1 个清晰下一步行动按钮，不堆插画与空洞口号 |
| **Error** | 可恢复报错：说清「发生了什么 + 怎么解决」，提供原地重试或直达入口 |
| **Overlays & 390pt** | 弹窗、ActionSheet、选择器在 `390px` 窄屏下按钮与文案完整不截断 |

### 8.3 Route Visual Roles (`app/`)

- `app/index.tsx`（灵感首页）：全屏封面海报、悬浮玻璃顶栏圆钮、动态主题主行动大卡 + 柔和次卡、去硬边近期作品条与热门工具、动态色分类胶囊与「爆款模板」搜索入口、双列模板流（上滑到达分类栏时吸顶为光学玻璃分类条，并同步在右下角浮现回顶圆形玻璃按钮）。
- `app/search.tsx`（模板搜索）：吸顶磨砂玻璃搜索栏、最近搜索（支持逐项删除与清空）、仿微信双列「大家在搜」、双列 `2:3` 模板结果流与空态推荐兜底。
- `app/remake.tsx`（动作复刻）：双槽纯净人像/视频 + 底部磨砂造型 Dock 与两档弹簧抽屉 + 质量确认弹窗。
- `app/identities.tsx` & `app/identity-studio.tsx`（我的形象 / 形象设计）：仿 iOS 相册的三列等格无遮罩女性形象网格（`3:4` 满幅贴边、横版 `3:2` 居中柔和底衬、底部悬浮玻璃操作栏与长按快捷操作，点开进入支持左右滑切图与连续胶片快拖条的全屏看图器并保留历史 `360°` 只读切换）、专注妆造与 `单视图` / `三视图` / `六视图`（`3:2` 三格或六格中灰棚拍母版）生成的暗房工作台与磨砂 AI 修图输入浮层。
- `app/character-design.tsx`（角色设计）：独立角色创建工作台，按双版本隔离能力渲染。国内版（`cn`）锁定 14 项纯女性维度且全部提供可视缩略图：发型、妆容、穿搭与配饰复用 `/api/assets/v1/*` 国内公开素材库（`3:4` 竖图），体型与身高复用内置亚洲女性棚拍示意图（`3:4` 竖图，`cover` 居中满铺），脸型/眼形/五官细节/发色/肤色/瞳色/身材比例/年龄 8 个维度（共 52 项）采用 `1:1` 方形内置棚拍压缩图（`assets/character-design-cn/`），发色/肤色/瞳色 3 个色彩类目为纯图配左下角微色点，默认展示亚洲女性主图与 4 套国内灵感预设，输出规格为 `16:9` 双视图角色卡并隐藏类型/性别/胡须/动物档位。海外版（`global`）保留 5 档（`普通` / `大胆` / `极致` / `猫` / `狗`）与全部 21 个特征维度（默认 `普通` + `女性`）。国内版默认展开脸型，海外版保留角色类型入口，人物特征先列头型、眼形和瞳色。已选栏、特征清单和生成确认页沿用参数顺序。两端的「导入参考」可从相册选照片或视频、从链接或模板截取人物画面，也可拍照。更换人物参考保留已选特征和锁定状态。两端共享单栏横向滑动的浮动已选缩略图栏（右侧紧凑数字胶囊 `N >` 如 `14 >` 弹出完整已选特征列表，不再叠加独立文字行）、顶部圆角（`28pt` 连续曲率）统一单行底部选区工具栏（对称 `32pt` 视觉圆钮（`44pt` 触控热区）与 `32pt` 紧凑子分类胶囊，云端维度内联横向子分类筛选，本地维度仅留精简标题与多选计数）、维度锁定与随机搭配、确认弹窗；点击「开始生成」提交后与其他创作工具一致直接跳转 `/works` 查看排队与进度，并在作品页预览支持 `存为形象`、`拍同款`、`保存相册`、`超清` 与历史 `360°` 切换；其余页面保持纯女性专属定位。
- `app/upscale-video.tsx` & `app/upscale-image.tsx`（超清视频 / 超清图片）：直观前后对比工作台。
- `app/works.tsx`（作品）：顶部标题下拉筛选（含进行中状态指示与轻量磨砂浮层菜单）、任务队列、自适应网格与全屏玻璃控制条预览。
- `app/me.tsx`、`app/invite.tsx`、`app/about.tsx` & `app/recharge.tsx`（我的 / 邀请好友 / 关于 / 星钻会员）：Apple 式柔和分组列表（含能力门控的「邀请好友得星钻」入口，以及默认收起、点击后从底部弹出菜单切换的「主题色」与海外版「语言」选项）、暗房专属邀请码与矢量二维码海报、高亮 `display-kpi` 星钻余额与无硬框会员套餐卡。

### 8.4 原生导航呈现语义、草稿保护与表单防错

1. **Expo Router 导航与呈现语义**：
   - **深入用 `push`，告别过期态用 `replace`**：返回键撤销的是导航而非已完成的业务事件（如 `identities -> identity-studio`、`index -> search` 用 `push`；新手指引完成、壁垒登录、支付完成后退栈用 `replace`，避免返回重入旧页）。
   - **就地唤醒保持上下文**：从 `remake` 或 `identity-studio` 中因点击生成/保存而唤起的登录或会员墙（`PaywallModal`），完成后关闭并返回原工作台，保留已选形象、参考视频与草稿。
   - **呈现方式即语义**：短时打断（`RemakeGenerateSheet`、`TemplateShareSheet`、重命名/选项菜单）用 `BottomSheetModal`；沉浸预览（`TemplateVideoPreviewModal`、`FullscreenVideoViewer`、`FullscreenImageViewer`）用全屏浮层配显式关闭；多步流程走独立页面栈，禁止在一个 Sheet 内不断叠放多步子流程。
2. **返回规则与未保存草稿保护**：
   - 页内临时态（搜索激活态、历史删除模式、展开抽屉）优先消费首次返回，再次返回才退出页面。
   - 仅两种场景允许阻断返回：① 不可逆请求正在进行中（展示明确进度）；② 含未保存编辑的弹窗/表单（弹二次确认）。
   - **含未保存自定义提示词或参考图草稿的 Sheet 禁止点击外部遮罩静默丢弃**。
   - 冷启动等待鉴权与会话态就绪后再落页（防止先闪现登录页再跳首页）；外部 `xingjingpai://template?id=...` 深链须挂载首页作为底层返回栈。
3. **表单防错、幂等防重提与乱序响应保护**：
   - **禁预禁用主提交钮遮掩校验**：未填合规前保持可点击并在点击后给出明确行内原因；**仅在请求在途态禁用/加锁防连点**（严守星钻扣费生成与 StoreKit 2 购买幂等）。
   - **宽容输入与不拦粘贴**：链接导入、验证码、搜索与重命名输入框禁止拦截粘贴；校验前自动修剪首尾空白；提交失败完整保留用户已输入内容；用户修正输入时立即清除对应行内报错与错误描边。
   - **过期响应保护**：高频切换云端造型分类、子标签或槽位时，须丢弃先发后到的过期响应，禁止旧数据覆盖当前新选择。

---

## 9. UI Copy, Naming & Controlled Glossary

1. **去极客化与女性向表达**：对女性创作者完全隐藏 `OmniMux`、底层模型技术代号、美元计价与 Prompt 工程词（仅开发者调试面板内保留）。所有文案、占位提示、预设命名与案例面向女性创作者。
2. **控件文案长度门控**：
   - 主导航 / 顶栏标题：`2–5 字`名词。
   - 分段 Tab / 筛选胶囊：`2–4 字`上位名词（同排节奏一致，禁止用 `与 / 和 / 及` 拼接）。
   - 主 / 次按钮：`2–6 字`动宾短语（如 `生成视频`、`换形象`、`导入链接`、`保存图片`）；高危确认用「动作 + 对象」（如 `删除分身`），严禁裸用 `确定`、`确认`、`提交`、`OK`。
   - 卡片标题 `<= 8 字`，区块标题 `<= 10 字`。
3. **中文洁净规则**：
   - **严禁使用中点（`·`）作界面分隔符**，改用间距、换行或独立次级文字。
   - 剔除容器废词（`管理 / 中心 / 工厂 / 列表 / 专区 / 大全`）、`进行 + 动词`、推销词（`智能 / 极速 / 一键开启 / 极致体验 / 全方位`）及翻译腔（`你的设备` → `本机`，`检测到` → `发现`，`点击这里查看` → `查看说明`）。
   - 报错公式：「发生了什么 + 原因 + 下一步操作」，不裸抛 HTTP 状态码；**禁止「抱歉」「哎呀」等拟人道歉腔**，平静直述事实与恢复动作；重试按钮尽量指明重试对象（如 `重试加载模板`、`重新上传照片`）。
   - **动词与回执一致**：触发动作与完成回执沿用同一动词族（如 `保存图片` → `已保存到相册`、`复制链接` → `已复制`、`生成视频` → `已加入队列`），每个控件文案脱离上下文单读仍能准确表达点击结果。
4. **星镜拍官方统一词表**：

| 概念 | 标准用词 | 禁止混用词 |
| :--- | :--- | :--- |
| 品牌与工具 | `星镜拍` | OmniMux、AI 换脸相机 |
| 核心视频工作台 | `动作复刻` / `拍同款` | 爆款复刻、动作迁移工作流、Video Remake |
| 人物输入槽 | `出镜形象` / `我的形象` | Character、数字人资产库、主体图、虚拟分身 |
| 视频输入槽 | `参考视频` | Source Video、原视频流 |
| 造型微调区 | `造型参考` / `素材库` / `重置` / `添加参考` | Prompt 配方、魔改、滤镜工厂 |
| 造型元素提取与对比 | `截取画面` / `选定画面` / `保存画面` / `直接用原图` / `提取后` / `提取前` / `生成中` | 抠图、特征剥离、AI 抽帧 |
| 形象设计工具 | `形象设计` / `真人妆造` / `单视图` / `三视图` / `六视图` | 形象建模、形象模组、二次元滤镜、LoRA 建档 |
| 角色设计工具 | `角色设计` / `角色类型` / `灵感预设` / `已选特征` | Character Builder、捏脸工厂 |
| 画质工具 | `超清视频` / `超清图片` | Upscale、超分算力引擎 |
| 成片任务页 | `作品` | 生成队列管理中心、Tasks |
| 计费单位 | `星钻` | Credits、USD、积分点 |
| 链接导入动作 | `导入链接` | 解析 URL、抓链 |
| 界面配色切换 | `主题色`（`柔雾玫瑰` / `暖桃珊瑚` / `香槟流金` / `雾青珠光`） | 皮肤中心、换肤工厂、主题包 |
| 邀请拉新活动 | `邀请好友得星钻` / `专属邀请码` / `保存专属海报` / `待完成首张定妆` | 返现、分销、拉人头、提现 |

5. **Starmiro 英文官方统一词表（Global Edition）**：

   面向海外女性创作者默认使用简洁、自然的英文短词（同步真源 `src/i18n/en.ts` 与 `src/domain/influencer/styling-labels-en.ts`），严禁出现中点（`·`）、装饰星号（`✦`）、工程术语（`OmniMux`、`Upscale`、`Prompt`、`Credits`、`USD` 以外的内部计价词）或男性/通用性别表述。语言选择器保留中文自称 `简体中文` 以便中英互切。

| 概念 | 英文标准用词 | 避免混用 |
| :--- | :--- | :--- |
| 品牌名 | `Starmiro` | OmniMux, XingJingPai |
| 核心视频工作台 | `Video Remake` | Motion Workflow, Video Transfer |
| 形象设计与多视图 | `Look Studio` / `Single` / `3-View` / `6-View` | Character Modeling, Avatar Builder |
| 角色设计工具 | `Character Design` / `Character Type` / `Selected Traits` | Character Factory, Avatar Builder |
| 个人形象库 | `My Looks` | Characters, Digital Humans, Avatars |
| 造型分类（套装与修图） | `Looks` / `AI Retouch` | Presets Pack, Filter Factory |
| 首页模板区 | `Trending` | Reference Templates, Hot Feed |
| 作品页总视图 | `All Creations` | Task Queue, Job Center |
| 画质工具 | `HD Video` / `HD Image` | Upscaler, Super-Res, SR Engine |
| 计费单位 | `Gems` | Credits, Coins, Tokens |
| 安全与合规弹窗 | `Report Content` / `Photo Consent Check` | Flag Bot, Abuse Form |

---

## 10. Do's, Don'ts & Responsive Behavior

### 10.1 Do's and Don'ts

**Do**
- 保持根画布 `{colors.bg-app}` 与文字 `{colors.text-primary}` 绝对中性，让成片与女性肤色永远是最高饱和视觉重心。
- 主操作胶囊统一使用 `{accents.active.primary}` 配深墨字 `{accents.active.on-primary}`，次要按钮使用无边框 `{colors.surface-control}` 柔和色块。
- 仅在悬浮导航栏、底栏 Dock、Toast 与媒体悬浮控制钮上使用 `GlassSurface`（`{materials.glass-*}`）。
- 卡片、面板、弹窗与媒体容器在 iOS 统一开启 `borderCurve: 'continuous'`，嵌套遵守 `outer = inner + padding`。
- 交互反馈统一走原生驱动物理弹簧（`{motion.spring-*}`），快速连点可打断，并尊重 `Reduce Motion` 与 `Reduce Transparency`。

**Don't**
- 禁止任何页面背景、描边或主按钮使用 `#7961F2`、`#9E2BFF`、`#E61CB5`、`#FF2478` 等紫光/霓虹色或发光阴影。
- 禁止在浅亮动态主题色按钮上使用纯白文字（必须用深墨字保障 AAA 对比度）。
- 禁止在普通内容卡片、列表行或图片背景上铺设玻璃模糊材质；禁止在淡入淡出动画层内直接渲染 `GlassView`。
- 禁止超过 2 层的带边框嵌套（Card-ception），禁止在有边卡片紧邻处再画多余分割线。
- 禁止在人像或视频封面上覆盖重黑渐变遮罩（`> 20%` 高度）或浮贴非交互角标贴纸。
- 禁止同屏信息回声、假选项（真实差异选项 `< 2`）、非交互说明胶囊、冗余副标题及 Emoji 充当 UI 图标。
- 禁止在 `app/` 或 `src/components/` 中散写裸 hex/rgba 或绕过 `RADII` 的零散圆角数字。
- 禁止给缩略图容器或 `AmbientMediaImage` 的 `studioBackgroundColor` 使用亮白/象牙白底色，禁止在媒体容器上写 `borderWidth` 配 `borderColor: 'transparent'` 或半透描边导致图片内侧出现白边或黑边（细边与选中高亮环一律作为 `pointerEvents="none"` 叠加层盖在满铺图片上方）。
- 禁止引入男性人设/模板/选项/性别选择器或动物替身角色。

### 10.2 Responsive, Touch & Safe-Area Strategy

- **视口范围**：iOS `375–430pt` 竖屏主视口（iPhone SE / 标准 / Pro Max）；Android 自适应全宽；Web/H5 在桌面宽屏下居中限宽 `maxWidth: 430`，所有交互仅靠点击完成，不依赖 hover。
- **触控热区**：所有可点击控件最小热区 `TOUCH_TARGET_MIN = 44pt`（Android `48dp` / Web `44px`），相邻触控目标间距 `>= 8pt`，严禁热区重叠。
- **安全区与键盘避让**：顶栏、底栏与 BottomSheet 必须消费 `useSafeAreaInsets()` 避让灵动岛/刘海与底部 Home 指示条；含 `<TextInput>` 的弹窗必须使用 `KeyboardAvoidingView` 保证输入框与提交钮不被软键盘遮挡。
- **手势防冲突**：避免在 iOS 左边缘返回手势热区内放置强拦截横向滑动；拖拽/滑块功能须具备点击替代入口；在横向分类条、`ReferenceTemplateCarousel` 或造型横轨上起手的竖向滑动必须仍能顺畅滚动外层页面。
- **Web/H5 原生手感 CSS 基线**：hover 态限定在 `@media (hover: hover) and (pointer: fine)` 防止触屏点击后粘滞；使用 `100dvh` 而非 `100vh`；交互按钮启用 `touch-action: manipulation` 与 `user-select: none`（正文保持可选）；弹层/抽屉滚动容器启用 `overscroll-behavior: contain`；**禁止**设置 `user-scalable=no` 或 `maximum-scale=1` 锁死缩放。

---

## 11. Iteration Guide & Known Gaps

### 11.1 Single-Component Iteration Rules

1. 每次修改聚焦 1 个共享原语或 1 个页面路由，优先通过 `{components.*}`、`{colors.*}`、`{accents.*}`、`{materials.*}`、`{typography.*}`、`{rounded.*}` 与 `{motion.*}` 对齐规范，不在页面散写魔法值。
2. **交付前减法自检与反“美容凑数”原则**：逐项追问「如果删掉这层边框、这个角标、这句副标题或这条 Toast，用户能否顺利完成核心操作？」——只要不影响，立即删除。若页面感觉平淡或单薄，优先检查真实女性样片构图、状态完整性与信息层级，严禁靠反复调整圆角、阴影或堆叠微动效凑数。
3. **漂移根因分流、极端数据与验证闭环**：
   - **4 类漂移分流与修复顺序**：发现问题先归类为 `Missing Token` / `One-Off Implementation` / `Conceptual Mismatch` / `Local Defect` 并于最窄层修复；按 `1. 任务阻断、丢数与无障碍 -> 2. 缺失状态 -> 3. 流程与层级漂移 -> 4. 视觉微调` 推进。
   - **真实极端数据与交互后防抖动**：覆盖超长中英文混排模板名、缺省封面、`0 / 1 / 99999` 星钻余额、`已复制` 等态切换不引起按钮宽跳、行内报错不顶跑底部主操作钮，并确认同起点前后对比（相同数据/排序/筛选/滚动位/视口/主题）及跨状态连续性（切页或切视图不丢核心选择）。重设计评审须补答「旧版哪里更好」防止关键易用性退化。
   - **轻量设计决策记录（DDR）**：涉及跨页面 Token、原语或导航结构调整时，在 PR 描述记录简要 `背景 / 决策 / 代价 / 备选方案 / 证据`，防止后续反复摇摆。
   - **原生实测诚实边界**：纯文档改动跑 `git diff --check`、路径与链接校验、`bun run check:hygiene`、`gitleaks`。UI / Token / 原语改动跑 `bun run check`、`bun run check:hygiene`、`bun run check:versions`、`gitleaks`，以及通过 [`scripts/ops/sim-verify.mjs`](./scripts/ops/sim-verify.mjs) 在隔离端口 iOS Simulator（含 `390pt` 窄屏、展开 Sheet/抽屉、主题色切换前后；多模拟器并存时显式指定 `xcrun simctl io <UDID> screenshot`）实看渲染截图，并将关键截图存至仓库外会话目录后内联嵌在最终回复正文中。**Web 预览不能替代 iOS Simulator 原生验收，Simulator 截图也不能替代真机 Release 构建的 60fps 与手势跟手性声明**；动效验收须配合录屏核查慢拖、快甩、反转、取消与中途再次抓取。

### 11.2 Rollout Status & Known Gaps

> 显式区分**本规范确立目标**与**当前代码仓落地进度**：

| 模块 | 当前状态（基于主干代码核验） | 后续专项 PR 计划 |
| :--- | :--- | :--- |
| **`DESIGN.md` v4.1 规范** | 已升级（从 v4.0 增量吸收导航语义、动效频次门控、手势两阶段、表单防错与极端数据验收） | 持续随设计演化同步 |
| **Token 基建与动态 4 色主题** | 已落地：`theme-accent.ts`、`theme-storage.ts`、`theme-store.ts`、`use-theme-accent.ts` 与扩展 `tokens.ts`（含 `TYPOGRAPHY`、`MOTION_SPRINGS`、`MATERIALS`、`SQUIRCLE`），全端页面与组件均接入 `useThemeAccent()` | 持续维护 |
| **光学玻璃与物理弹簧原语** | 已落地：`GlassSurface`（`expo-glass-effect` + `expo-blur` + 降级）、`SpringPressable`、`useAccessibilityPrefs`、核心原语（`InkButton`、`OverlayHeader`、`BottomSheetModal`、`SegmentedTrack`、`ToastHost`），并覆盖 `RetouchComposer`、`ReferenceTemplateCarousel` 与全屏预览浮条（淡出动画祖先传 `allowLiquidGlass={false}`） | 持续维护 |
| **P0 / P1 / P2 全端页面与组件迁移** | 已落地：P0（`app/index.tsx`、`app/remake.tsx`、`RemakeStyleDock`、`RemakeGenerateSheet`、`app/me.tsx`）与 P1/P2（`works`、`recharge`、`about`、`identities`、`identity-studio` 含单视图/三视图/六视图、`upscale-video`、`upscale-image` 及全部弹层/预览/辅助组件）已完成连续曲率、边框减法、裸色与裸圆角收敛 | 持续维护 |
| **基于封面图自动采色** | 未实现 | 二期视动态主题色板真实体验反馈决定是否引入（须避免肤色冲撞） |
| **浅色模式（Light Mode）** | 未实现 | 当前严格保持 Darkroom-First（`userInterfaceStyle: 'dark'`），保护晚间开播与人像色准 |
| **Android 液态玻璃差异** | 未实现原生 blur | 按 HIG 与跨端最佳实践，Android 固定回退高对比不透明表面 |
