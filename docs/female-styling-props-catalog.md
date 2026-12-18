# 星镜拍（Starmiro）女性向形象设计「道具」首批 60 件清单与网格切分规范

> **定位边界**：严格面向女性主播、颜值与穿搭女博主、女装店播及才艺主播（与 [`AGENTS.md`](../AGENTS.md) 和 [`DESIGN.md`](../DESIGN.md) 保持一致）。
> **机器真源**：[`scripts/props/female-props-catalog.json`](../scripts/props/female-props-catalog.json)
> **切分脚本**：[`scripts/props/slice_prop_grid.py`](../scripts/props/slice_prop_grid.py)

---

## 一、设计原则与网格规范

1. **严格女性向与高频场景覆盖**：首批 60 件全部对齐星镜拍 6 大高频场景（`live_warmup` 开播预热、`post_cover` 图文封面、`editorial_mood` 氛围大片、`ootd_fashion` 穿搭测款、`studio_portrait` 形象肖像、`talent_live` 才艺直播），替代现网老旧红木家具与不符定位的古装男性器物。
2. **零品牌商标与零可读乱码文字**：所有单品明确去品牌化（无星巴克杯标、相机品牌铭牌、奢侈品老花或杂乱印刷英文），避免模型还原出畸变伪字或侵权商标。
3. **两档网格划分原则（保清晰防串格）**：
   - **`3x3`（4 张，共 36 件）**：用于紧凑型手持饮品、花束、复古数码相机、居家桌麦与美妆摆件，2K 原图单格约 `680px`，自动紧裁居中输出 `600x600` WebP 预览图。
   - **`2x2`（6 张，共 24 件）**：用于高挑/大体积坐具、全身落地镜、挂衣架、石膏柱、雨伞阳伞、乐器与古风长道具，2K 原图单格约 `1024px`，兼顾细长纵横比，同时保留 8 件强造型单品在需要时作为参考图（`prompt_or_ref`）的高清底图条件。
4. **统一影棚底与预览提交同源约束**：
   - 网格原图统一采用无边框、无分割线、无人物手部遮挡的 `#B4B4B4` 均匀中灰影棚底（与奶油白、纯白、透明材质拉开足够色差），限定单品占单格 `60%` 至 `72%` 且仅保留物体正下方接触阴影、禁长侧影。
   - 每件道具的预览外观（`grid_item_prompt`）与提交生图指令（`submit_prompt_zh`）共享同一份材质、色调与廓形描述，并在提交段补充女性主体自然持握、倚坐或桌面置景交互约束，避免“预览图是银色卡片机、出片变成黑单反”的货不对板。

---

## 二、10 张网格图总览

| 序号 | Sheet ID | 主题分组 | 所属大类 | 网格规格 | 数量 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 01 | `sheet_01_cafe_drinks_3x3` | 饮品甜品氛围手持 | 饮品花艺 | `3x3` (`1:1` 2K) | 9 件 |
| 02 | `sheet_02_floral_picnic_3x3` | 花艺手捧花与野餐 | 饮品花艺 | `3x3` (`1:1` 2K) | 9 件 |
| 03 | `sheet_03_retro_lifestyle_3x3` | 复古数码与生活方式 | 复古生活 | `3x3` (`1:1` 2K) | 9 件 |
| 04 | `sheet_04_bedroom_beauty_3x3` | 直播间桌麦与居家美妆 | 居家美妆 | `3x3` (`1:1` 2K) | 9 件 |
| 05 | `sheet_05_cafe_seating_2x2` | 网红咖啡与法式坐具 | 坐具棚拍 | `2x2` (`1:1` 2K) | 4 件 |
| 06 | `sheet_06_luxury_seating_2x2` | 轻奢晚宴与显腿长坐具 | 坐具棚拍 | `2x2` (`1:1` 2K) | 4 件 |
| 07 | `sheet_07_ootd_mirrors_rack_2x2` | 女装店播与棚拍竖长置景 | 坐具棚拍 | `2x2` (`1:1` 2K) | 4 件 |
| 08 | `sheet_08_studio_umbrella_2x2` | 棚拍几何道具与雨伞阳伞 | 坐具棚拍 | `2x2` (`1:1` 2K) | 4 件 |
| 09 | `sheet_09_talent_instruments_2x2` | 才艺女主播立麦与乐器 | 才艺国风 | `2x2` (`1:1` 2K) | 4 件 |
| 10 | `sheet_10_new_chinese_female_2x2` | 女性向新中式雅集道具 | 才艺国风 | `2x2` (`1:1` 2K) | 4 件 |

---

## 三、60 件道具完整明细

### 01. 饮品甜品氛围手持（`sheet_01_cafe_drinks_3x3` / `3x3`）

| ID | 中文名 | 网格位置 | 交互 / 景别 / 提交模式 | 网格生图词（预览） | 提交任务交互 Prompt 段 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `prop_iced_latte` | 冰拿铁咖啡杯 | `Row 1 Left` (`[0,0]`) | 手持 / 特写、半身、全身 / 纯 Prompt | unbranded clear plastic iced latte cup with flat lid, thin black straw, creamy espresso and milk swirl, realistic condensation droplets and ice cubes inside, straight front studio shot, no text or logo | 单手自然轻握一杯无品牌标识的透明塑料杯冰拿铁，杯内呈现奶咖渐变大理石纹与冰块，杯壁附着细微冷凝水珠并插有细黑吸管，手指握持舒展不遮挡杯身且无畸变 |
| `prop_iced_americano` | 冰美式透明杯 | `Row 1 Center` (`[0,1]`) | 手持 / 特写、半身、全身 / 纯 Prompt | unbranded clear takeaway cup of dark amber iced americano coffee with crystal clear ice cubes, fine water condensation, plain kraft paper cup sleeve, straight front view, zero text or brand logo | 单手轻提或手拿一杯无品牌标识的冰美式透明外带杯，深琥珀色冷萃咖啡液面浮着透亮冰块，套着素色牛皮纸隔热杯套，杯壁有细小水珠且光线自然通透 |
| `prop_ceramic_coffee_cup` | 法式陶瓷咖啡杯碟 | `Row 1 Right` (`[0,2]`) | 桌面陈设 / 特写、半身 / 纯 Prompt | cream stoneware French coffee cup on matching round ceramic saucer with delicate warm latte art foam inside and small brushed brass spoon resting on the saucer, three-quarter side view, unbranded | 面前木质桌面放置或指尖轻扶一只奶白色法式粗陶咖啡杯与配套圆碟，杯中盛有细腻奶泡拉花热咖啡，碟边斜放一把小巧拉丝黄铜咖啡勺，呈现温柔松弛的下午茶质感 |
| `prop_champagne_flute` | 香槟高脚杯 | `Row 2 Left` (`[1,0]`) | 手持 / 特写、半身、全身 / 纯 Prompt | slender crystal champagne flute glass half filled with pale golden sparkling champagne and delicate rising bubbles, clean thin glass stem, straight front view, realistic specular reflection | 手指优雅轻捏纤细水晶香槟高脚杯的杯茎，杯中盛有半杯浅金香槟并升腾细腻气泡，薄透玻璃杯壁反射周围柔和暖光，指尖纤长自然不僵硬 |
| `prop_red_wine_glass` | 勃艮第红酒杯 | `Row 2 Center` (`[1,1]`) | 手持 / 特写、半身 / 纯 Prompt | large rounded crystal burgundy wine glass with slender tall stem, poured one-third full with deep ruby red wine, clean studio glass highlights, straight front view, unbranded | 单手轻持一只大肚细脚水晶勃艮第红酒杯，杯底盛有三分之一深宝石红葡萄酒，薄水晶杯壁折射环境暗调暖光，营造微醺晚宴松弛氛围 |
| `prop_strawberry_mini_cake` | 奶油草莓小蛋糕 | `Row 2 Right` (`[1,2]`) | 桌面陈设 / 特写、半身 / 纯 Prompt | petite Korean-style white whipped cream sponge cake topped with fresh glossy red strawberries on a vintage scalloped cream ceramic dessert plate and tiny silver fork, clean angle, no text | 身前餐桌摆放或单手端起一只复古花边米白瓷盘，盘内盛着点缀新鲜红草莓的韩系白奶油海绵小蛋糕与银色小叉子，奶油质感蓬松细腻 |
| `prop_croissant_paper_bag` | 牛皮纸法式可颂 | `Row 3 Left` (`[2,0]`) | 手持 / 半身、全身 / 纯 Prompt | unbranded brown kraft bakery paper bag slightly rolled at the rim with two golden flaky French croissants peeking out of the top, clean three-quarter front view, zero printed text or logos | 单臂自然抱持或手拎一个无印花牛皮纸烘焙袋，袋口微微卷边并露出两只金黄酥脆层叠的法式牛角可颂，呈现随性法式街拍买菜生活感 |
| `prop_matcha_latte_glass` | 玻璃杯冰抹茶拿铁 | `Row 3 Center` (`[2,1]`) | 手持 / 特写、半身 / 纯 Prompt | minimalist ribbed clear drinking glass filled with layered creamy oat milk and vibrant emerald green iced matcha latte, clear ice cubes and curved glass straw, straight front view, unbranded | 轻握或放在桌边的极简竖纹透明玻璃杯冰抹茶拿铁，杯内呈现浓绿抹茶与乳白燕麦奶的自然分层、晶莹冰块与透明弯折玻璃吸管，色彩清透高级 |
| `prop_macaron_box` | 浅粉法式马卡龙礼盒 | `Row 3 Right` (`[2,2]`) | 手持 / 特写、半身 / 纯 Prompt | open blush-pink matte cardboard patisserie gift box holding six pastel French macarons in cream, pistachio, and rose hues tied with a thin champagne satin ribbon, elevated front view, unbranded | 双手或单手轻捧一盒敞开的浅雾粉哑光法式甜品礼盒，盒内整齐排列六枚奶油、开心果与浅玫瑰粉马卡龙，盒侧系着纤细香槟色缎带，无文字商标 |

### 02. 花艺手捧花与野餐（`sheet_02_floral_picnic_3x3` / `3x3`）

| ID | 中文名 | 网格位置 | 交互 / 景别 / 提交模式 | 网格生图词（预览） | 提交任务交互 Prompt 段 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `prop_tulip_bouquet` | 白粉郁金香手捧花 | `Row 1 Left` (`[0,0]`) | 手持 / 特写、半身、全身 / 纯 Prompt | hand-tied bouquet of fresh creamy white and soft blush pink tulips with crisp green stems wrapped in matte beige Korean wrapping paper and a sheer cream ribbon, upright front view, no text | 臂弯自然轻抱一束新鲜奶白与淡粉渐变的郁金香手捧花，外裹浅米色哑光韩系花艺包装纸并系奶白色雪纺丝带，花瓣水润含苞，衬托人物柔和气色 |
| `prop_white_rose_bouquet` | 法式白玫瑰花束 | `Row 1 Center` (`[0,1]`) | 手持 / 特写、半身、全身 / 纯 Prompt | abundant round French bouquet of lush ivory white garden roses with subtle sage eucalyptus leaves wrapped in raw kraft linen paper and black grosgrain ribbon, upright front view, unbranded | 双手斜抱一束饱满蓬松的象牙白法式花园玫瑰与灰绿尤加利叶花束，外包原色棉麻包装纸并系简洁黑罗纹丝带，花瓣层次舒展自然，不遮挡面部轮廓 |
| `prop_pink_rose_bouquet` | 浅粉荔枝玫瑰花束 | `Row 1 Right` (`[0,2]`) | 手持 / 特写、半身 / 纯 Prompt | soft romantic bouquet of ruffled blush pink lychee roses with fresh green leaves wrapped in translucent frosted pearlescent paper and dusty rose ribbon, upright front view, no text | 怀抱一束柔美多瓣浅粉荔枝玫瑰手捧花，外衬半透明雾面珠光花纸并系烟粉色丝带，花朵呈自然高低错落，增添温柔约会氛围 |
| `prop_sunflower_bouquet` | 暖阳向日葵花束 | `Row 2 Left` (`[1,0]`) | 手持 / 半身、全身 / 纯 Prompt | bright bouquet of five blooming golden yellow sunflowers with dark brown centers and crisp green foliage wrapped in simple brown kraft paper and twine, upright front view, unbranded | 单臂轻松抱着一束五朵盛开的明黄向日葵，深褐花盘搭配绿叶并由素净牛皮纸与麻绳扎束，充满夏日户外元气抓拍感 |
| `prop_babysbreath_bouquet` | 雾面纸满天星花束 | `Row 2 Center` (`[1,1]`) | 手持 / 特写、半身 / 纯 Prompt | airy cloud-like bouquet of pure white baby's breath gypsophila flowers wrapped in matte charcoal black paper with a white satin bow, upright front view, clean studio silhouette | 手捧一束蓬松云朵般的纯白满天星花束，配哑光炭黑花艺纸与奶白缎带蝴蝶结形成高级黑白反差，极佳衬托冷白肤质 |
| `prop_glass_vase_flowers` | 极简玻璃花瓶插花 | `Row 2 Right` (`[1,2]`) | 桌面陈设 / 特写、半身 / 纯 Prompt | clear cylindrical fluted glass vase holding clear water and a loose arrangement of white ranunculus and trailing green stems, crisp transparent refraction, straight front view | 身旁窗台或桌面上置有一只透明竖纹圆柱玻璃花瓶，瓶内清水插着几枝错落白洋牡丹与绿枝，光线穿透玻璃水面产生自然光斑 |
| `prop_picnic_basket` | 法式藤编野餐篮 | `Row 3 Left` (`[2,0]`) | 手持 / 半身、全身 / 纯 Prompt | classic warm honey woven willow wicker picnic basket with hinged double lid, tan faux-leather straps, and folded cream gingham cloth peeking inside, three-quarter front view, unbranded | 手提或身旁草地放着一只温润蜜糖色法式编织藤条野餐篮，配有浅棕皮扣带与微微露出的米白格纹棉麻餐布，呈现慵懒南法度假感 |
| `prop_calla_lily_stem` | 极简白色马蹄莲花束 | `Row 3 Center` (`[2,1]`) | 手持 / 特写、半身、全身 / 纯 Prompt | three sculptural pure white calla lily blooms on long sleek emerald green stems tied cleanly with a thin ivory silk ribbon, no wrapping paper, vertical straight front view | 单手斜握三枝线条修长雕塑感十足的纯白马蹄莲，无多余花纸仅在绿茎处轻系一条象牙白真丝细带，打造极简高冷时装杂志质感 |
| `prop_dried_flower_ceramic_vase` | 奶油陶瓶干花摆件 | `Row 3 Right` (`[2,2]`) | 桌面陈设 / 特写、半身 / 纯 Prompt | matte cream textured artisanal ceramic amphora vase holding feathery pampas grass and dried cream bunny tails, straight front view, minimalist wabi-sabi home decor | 身侧木柜或桌角陈设一只哑光奶油肌理手捏陶瓶，瓶中插着蓬松米白芦苇与兔尾草干花，增添柔和安静的居家侘寂格调 |

### 03. 复古数码与生活方式（`sheet_03_retro_lifestyle_3x3` / `3x3`）

| ID | 中文名 | 网格位置 | 交互 / 景别 / 提交模式 | 网格生图词（预览） | 提交任务交互 Prompt 段 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `prop_vintage_film_camera` | 银黑复古旁轴胶片机 | `Row 1 Left` (`[0,0]`) | 手持 / 特写、半身、全身 / 纯 Prompt | unbranded vintage 35mm rangefinder film camera with brushed silver metal top plate, black pebbled leatherette body, classic prime lens, and slim brown leather neck strap, three-quarter front view, zero text or brand logo | 双手自然持握或斜挎挂在胸前一台无品牌铭牌的银黑复古旁轴 35mm 胶片相机，拉丝银金属顶盖搭配黑荔枝纹机身与浅棕皮质细肩带，手指轻搭快门缘不挡脸 |
| `prop_silver_ccd_camera` | 银色卡片数码相机 | `Row 1 Center` (`[0,1]`) | 手持 / 特写、半身 / 纯 Prompt | unbranded Y2K compact silver brushed aluminum point-and-shoot digital camera with small extending cylindrical zoom lens and thin white wrist cord, three-quarter front view, zero text or logo | 单手举持一台无品牌标识的千禧风银色拉丝金属紧凑型卡片数码相机，伸出小巧圆柱变焦镜头并套着细白腕带，呈现少女感对镜或街拍打卡瞬间 |
| `prop_cream_instant_camera` | 奶白复古即时成像相机 | `Row 1 Right` (`[0,2]`) | 手持 / 特写、半身 / 纯 Prompt | unbranded rounded matte cream white instant film camera with subtle sage pastel lens ring, optical viewfinder, and built-in flash window, three-quarter front view, zero text or logo | 双手捧持一台无品牌标识的圆润奶白色哑光即时成像相机，镜头外圈点缀淡鼠尾草绿细环与内置闪光窗，轻松俏皮不遮挡主面容 |
| `prop_retro_headphones` | 奶油银头戴复古耳机 | `Row 2 Left` (`[1,0]`) | 手持 / 特写、半身、全身 / 纯 Prompt | unbranded minimalist retro over-ear wireless headphones with brushed silver metal slider arms, cream leatherette headband, and soft taupe ear cushions, three-quarter front view, zero brand logo | 轻戴于发顶或舒适挂在颈肩，也可单手轻扶耳机罩的极简无标奶油银复古头戴式耳机，纤细拉丝银金属滑轨配米白皮质头梁与浅灰褐耳垫，呈现高智通勤或校园氛围 |
| `prop_fashion_magazine` | 极简英文时尚杂志 | `Row 2 Center` (`[1,1]`) | 手持 / 特写、半身、全身 / 纯 Prompt | thick glossy minimalist coffee-table fashion magazine with abstract neutral beige architectural cover photo and clean white borders, zero readable text or brand masthead, slightly angled front view | 单手夹持或随意放在身侧桌面的一本厚实极简大地色摄影封面的时尚画报杂志，版面留白干净无杂乱可读印刷文字，营造随性法式咖啡阅读感 |
| `prop_hardcover_art_book` | 米白精装艺术画册 | `Row 2 Right` (`[1,2]`) | 手持 / 半身、全身 / 纯 Prompt | unbranded hardcover linen-bound art monograph book in warm oatmeal fabric cover with subtle blind-debossed geometric frame, zero readable text, resting upright at three-quarter angle | 怀抱或轻捧一本燕麦米色棉麻精装艺术画册，封面仅带极简素雅暗压纹框而无印刷文字，展现知性知识分子文艺气息 |
| `prop_vintage_leather_case` | 焦糖复古手提小皮箱 | `Row 3 Left` (`[2,0]`) | 手持 / 半身、全身 / 纯 Prompt | unbranded structured caramel tan leather vintage mini vanity trunk suitcase with antique brass corner clasps, stitched top handle, and clean smooth leather grain, three-quarter front view, zero logo | 单手优雅拎着一只无品牌标的焦糖棕硬挺复古小手提皮箱，配复古做旧黄铜锁扣与细密车线手柄，增添千金旅拍或画报质感 |
| `prop_pearl_evening_clutch` | 珍珠链条晚宴手拿包 | `Row 3 Center` (`[2,1]`) | 手持 / 半身、全身 / 纯 Prompt | unbranded sleek black satin evening clutch handbag with warm gold frame clasp and draped faux-pearl short handle strap, clean three-quarter front view, zero brand logo | 指尖轻挽或手拎一只无品牌标的黑色丝缎极简晚宴手拿包，配浅金包口金属框与垂坠温润珍珠短链，适配千金晚宴礼服氛围 |
| `prop_vinyl_record_player` | 奶油复古黑胶唱片机 | `Row 3 Right` (`[2,2]`) | 桌面陈设 / 半身、全身 / 纯 Prompt | unbranded cream and walnut wood vintage suitcase-style vinyl turntable record player with black vinyl record on platter and silver tonearm, open lid three-quarter front view, zero text or logo | 身旁低矮边几或桌面上敞开摆放一台无品牌标识的奶油胡桃木复古黑胶唱片机，黑色黑胶唱片配银色唱臂，指尖轻放唱臂旁增添怀旧音乐氛围 |

### 04. 直播间桌麦与居家美妆（`sheet_04_bedroom_beauty_3x3` / `3x3`）

| ID | 中文名 | 网格位置 | 交互 / 景别 / 提交模式 | 网格生图词（预览） | 提交任务交互 Prompt 段 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `prop_desktop_condenser_mic` | 奶油金复古电容桌麦 | `Row 1 Left` (`[0,0]`) | 桌面陈设 / 特写、半身 / 纯 Prompt | unbranded minimalist champagne gold and cream matte desktop condenser microphone on weighted round table stand with fine metal mesh grille, three-quarter front view, zero brand text | 身前桌面稳放一只无品牌标识的香槟金与哑光奶白复古桌面电容麦克风，配细腻金属网格音头与圆形底座，自然贴合才艺女主播直播或语音房互动场景 |
| `prop_plush_bunny` | 奶油软绒垂耳兔玩偶 | `Row 1 Center` (`[0,1]`) | 手持 / 特写、半身 / 纯 Prompt | soft curly cream fleece stuffed lop-eared bunny plush toy with long floppy ears and delicate beige linen neck bow, sitting upright, three-quarter front view, no tags or text | 怀抱或单手轻靠一只软糯奶油卷毛垂耳兔毛绒玩偶，长长软耳与颈间浅米亚麻蝴蝶结细节点缀，呈现甜美纯欲居家松弛感 |
| `prop_knit_throw_pillow` | 米白粗针织流苏抱枕 | `Row 1 Right` (`[0,2]`) | 手持 / 半身、全身 / 纯 Prompt | plump square cream oatmeal chunky cable-knit wool throw pillow with subtle corner tassels, soft tactile yarn folds, straight front angled view, unbranded | 怀中自然抱靠一只饱满松软的米白粗绞花针织羊毛抱枕，四角缀有精致流苏且呈现真实织物绒毛折痕，适配卧室居家预热抓拍 |
| `prop_scented_candle` | 琥珀玻璃香薰蜡烛 | `Row 2 Left` (`[1,0]`) | 桌面陈设 / 特写、半身 / 纯 Prompt | minimalist warm amber ribbed glass scented candle jar with creamy soy wax and small gently glowing lit wick flame, clean blank glass surface with zero printed label, straight front view | 身旁床头柜或木桌点亮一只无字无标极简琥珀竖纹玻璃香薰蜡烛，乳白大豆蜡面跳动着微弱温暖烛火，烘托松弛微醺夜间居家氛围 |
| `prop_glass_perfume_bottle` | 极简无标棱面香水瓶 | `Row 2 Center` (`[1,1]`) | 手持 / 特写、半身 / 纯 Prompt | unbranded minimalist faceted clear crystal perfume flacon filled with pale champagne perfume liquid, smooth sculptural translucent glass cap, zero paper label or brand text, straight front view | 指尖轻举或桌面衬放一只无贴纸无文字的极简多棱面水晶香水瓶，内盛浅香槟色通透香水液与晶莹几何玻璃瓶盖，折射精致通透光影 |
| `prop_vanity_table_mirror` | 玫瑰金椭圆台式化妆镜 | `Row 2 Right` (`[1,2]`) | 桌面陈设 / 特写、半身 / 纯 Prompt | delicate brushed rose gold metal oval tabletop vanity mirror on slender pedestal base with frosted marble round tray base, slightly angled front view, realistic mirror reflection | 梳妆台面前置有一面纤细拉丝玫瑰金椭圆台式化妆镜，配浅白磨砂大理石圆底座，呈现真实清透的精致梳妆日常感 |
| `prop_pleated_table_lamp` | 奶油风褶皱百褶台灯 | `Row 3 Left` (`[2,0]`) | 桌面陈设 / 半身、全身 / 纯 Prompt | cozy Korean cream-style ceramic base table lamp with warm beige fabric pleated lampshade emitting soft warm glow, straight front view, unbranded | 身侧床头或小圆桌摆有一盏韩系奶油风米白褶皱布艺百褶台灯，哑光圆润陶瓷灯座透出柔和暖黄漫射光，自然温暖面部轮廓 |
| `prop_sunset_lamp` | 极简落日氛围小台灯 | `Row 3 Center` (`[2,1]`) | 桌面陈设 / 特写、半身 / 纯 Prompt | sleek matte black minimalist sphere-head sunset projection lamp on slim weighted pedestal stand, glowing warm amber glass lens tilted upward, three-quarter front view, unbranded | 室内一角放有一盏极简哑光黑金属落日投影氛围小灯，暖琥珀玻璃透镜向侧墙打出一圈自然柔和的落日余晖光晕，丰富夜拍氛围层次 |
| `prop_vintage_hand_mirror` | 复古银雕花手持化妆镜 | `Row 3 Right` (`[2,2]`) | 手持 / 特写、半身 / 纯 Prompt | antique silver embossed oval handheld vanity mirror with delicate floral relief handle, front-angled studio product view, unbranded | 单手轻持一面精致的复古银色浮雕花纹椭圆手持化妆镜，纤细雕花手柄自然贴合掌心，呈现闺蜜视角的复古试妆瞬间 |

### 05. 网红咖啡与法式坐具（`sheet_05_cafe_seating_2x2` / `2x2`）

| ID | 中文名 | 网格位置 | 交互 / 景别 / 提交模式 | 网格生图词（预览） | 提交任务交互 Prompt 段 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `prop_cream_boucle_armchair` | 奶油羊羔绒云朵单人椅 | `Top-Left` (`[0,0]`) | 坐靠 / 半身、全身 / Prompt 优先（可选参考图） | sculptural curved cream white boucle teddy fleece cloud armchair with plush rounded backrest and hidden low wooden legs, three-quarter front view, clean studio proportions | 慵懒舒展地靠坐在一张奶白色羊羔绒材质的弧形云朵单人沙发椅中，圆润厚实靠背自然包裹肩背并呈现真实绒毛纹理<br>特写降级：肩背微靠着一只奶白色羊羔绒材质的圆润云朵沙发椅靠背边缘，绒毛纹理柔软真实 |
| `prop_rattan_cane_chair` | 中古藤编实木休闲椅 | `Top-Right` (`[0,1]`) | 坐靠 / 半身、全身 / Prompt 优先（可选参考图） | mid-century walnut and natural woven rattan cane armchair with clean geometric V-shaped wooden legs and slatted cane backrest, three-quarter front view | 自然倚坐或手扶一张深胡桃木与天然编织藤面组合的中古风休闲椅，清晰可见透气网格藤编靠背与斜切木腿，呈现清冷法式咖啡馆格调<br>特写降级：身旁自然露出深胡桃木与天然编织藤面中古休闲椅的椅背轮廓，保留细腻编织细节 |
| `prop_clear_acrylic_chair` | 极简透明亚克力椅 | `Bottom-Left` (`[1,0]`) | 坐靠 / 半身、全身 / 纯 Prompt | minimalist molded crystal clear transparent acrylic dining armchair with smooth rounded edges and crisp optical light refraction, three-quarter front view | 轻盈坐于一张高透极简透明亚克力流线单人椅上，晶莹透明椅身清晰折射棚拍光线且完全不遮挡腿部与服装版型<br>特写降级：身下隐约透出极简透明亚克力椅背的晶莹边缘与柔和光线折射 |
| `prop_marble_bistro_table` | 法式大理石金边圆桌 | `Bottom-Right` (`[1,1]`) | 桌面陈设 / 半身、全身 / 纯 Prompt | classic French cafe bistro round table with white Carrara marble top, brushed brass rim band, and cast black iron pedestal base, three-quarter elevated view | 坐在一张经典白色天然大理石台面配拉丝金边与黑铁铸柱底座的法式圆桌旁，单肘轻搭光滑微凉的石材桌沿<br>特写降级：肘部轻搭身前白色天然大理石配金边法式圆桌一角，石纹细腻自然 |

### 06. 轻奢晚宴与显腿长坐具（`sheet_06_luxury_seating_2x2` / `2x2`）

| ID | 中文名 | 网格位置 | 交互 / 景别 / 提交模式 | 网格生图词（预览） | 提交任务交互 Prompt 段 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `prop_velvet_accent_chair` | 酒红丝绒法式单人椅 | `Top-Left` (`[0,0]`) | 坐靠 / 半身、全身 / 纯 Prompt | luxurious French scalloped-back burgundy velvet armchair with slender brushed brass tapered legs, rich soft velvet nap sheen, three-quarter front view | 优雅微侧坐在一张酒红色丝绒弧形高背法式单人椅上，丝绒面料带真实倒毛光泽与细金锥形椅脚，衬托冷白肤色与轻奢氛围<br>特写降级：肩后衬出酒红色丝绒弧形椅背的高级绒面光泽，烘托轻奢冷白肤色 |
| `prop_champagne_chaise_lounge` | 香槟丝绒欧式贵妃榻 | `Top-Right` (`[0,1]`) | 坐靠 / 全身、半身 / Prompt 优先（可选参考图） | modern luxury champagne beige tufted velvet chaise lounge daybed with gracefully curved single armrest and brushed gold legs, side three-quarter view | 舒展半躺或斜倚在一张香槟米色拉扣丝绒欧式现代贵妃榻上，单臂自然搭于弧形扶手，展现修长肩颈与礼服裙摆线条<br>特写降级：身下轻靠着香槟米色拉扣丝绒贵妃榻柔软的弧形靠枕边缘 |
| `prop_high_bar_stool` | 极简细黑高脚吧台凳 | `Bottom-Left` (`[1,0]`) | 坐靠 / 全身、半身 / 纯 Prompt | tall minimalist matte black steel high bar stool with slim round padded saddle-black seat and low footrest ring, three-quarter front view, clean studio geometry | 轻盈半坐或单腿踩在脚踏环上倚靠一只极简细黑金属高脚吧台凳，利落高度自然拉长下肢比例，适合女装店播显高测款<br>特写降级：微靠于极简哑光黑金属高脚凳上方，上身挺拔舒展 |
| `prop_cantilever_steel_chair` | 中古不锈钢皮面悬臂椅 | `Bottom-Right` (`[1,1]`) | 坐靠 / 半身、全身 / Prompt 优先（可选参考图） | minimalist modernist chrome tubular steel cantilever armchair with taut matte black saddle leather slings for seat, back, and armrests, three-quarter front view | 帅气松弛地落座在一张极简镀铬亮面钢管与黑马鞍皮绑带构成的现代主义悬臂椅中，冷感金属反光配硬朗线条凸显高智时装感<br>特写降级：身旁可见镀铬不锈钢圆管扶手与哑光黑马鞍皮椅背，呈现高智利落现代主义细节 |

### 07. 女装店播与棚拍竖长置景（`sheet_07_ootd_mirrors_rack_2x2` / `2x2`）

| ID | 中文名 | 网格位置 | 交互 / 景别 / 提交模式 | 网格生图词（预览） | 提交任务交互 Prompt 段 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `prop_wavy_floor_mirror` | 奶油白波浪全身落地镜 | `Top-Left` (`[0,0]`) | 落地置景 / 全身、半身 / Prompt 优先（可选参考图） | tall full-length freestanding floor mirror with thick plump sculptural wavy cream white foam-textured frame leaning upright, clear neutral mirror glass, straight front view | 身旁斜立或对镜拍摄一面高挑的奶油白波浪异形厚框全身落地镜，蓬松雕塑感奶白波浪边框清晰完整，还原极简高质感穿搭博主对镜场景<br>特写降级：身侧一角露出奶油白立体波浪异形镜框与洁净镜面边缘反光 |
| `prop_arched_wood_mirror` | 极简原木拱形试衣镜 | `Top-Right` (`[0,1]`) | 落地置景 / 全身、半身 / 纯 Prompt | tall arched-top full-length freestanding dressing mirror with slender light natural oak wood frame and rear easel stand, straight three-quarter front view | 立于一面极简浅橡木细框拱形全身试衣镜旁，温润原木弧形镜框衬托清爽韩系穿搭测款实拍氛围<br>特写降级：背景一侧自然虚化映出浅原木拱形试衣镜的顶部弧线轮廓 |
| `prop_minimal_garment_rack` | 极简细金落地挂衣架 | `Bottom-Left` (`[1,0]`) | 落地置景 / 全身、半身 / 纯 Prompt | sleek freestanding minimalist brushed champagne gold metal clothing garment rack with four clean cream wooden hangers and a neutral linen blazer and silk dress neatly hung, three-quarter view | 身旁摆有一组极简纤细香槟金落地挂衣架，整齐挂着数件浅色真丝与亚麻女装成衣及木质衣架，营造女装买手与店播试衣间真实感<br>特写降级：背景虚化中隐约可见纤细香槟金挂衣架与浅色女装垂坠衣角 |
| `prop_roman_plaster_column` | 纯白罗马雕纹石膏柱 | `Bottom-Right` (`[1,1]`) | 落地置景 / 全身、半身 / 纯 Prompt | classical matte pure white fluted plaster Roman column display plinth pedestal about waist height with crisp carved vertical grooves, three-quarter front view | 身旁立有一根腰部高度的哑光纯白罗马雕纹石膏展示柱，单手轻扶冰凉干爽的垂直凹槽石膏柱面，突出服装垂感与棚拍立体造型<br>特写降级：手肘或掌心轻靠纯白罗马雕纹石膏柱顶部边缘，立体沟壑光影分明 |

### 08. 棚拍几何道具与雨伞阳伞（`sheet_08_studio_umbrella_2x2` / `2x2`）

| ID | 中文名 | 网格位置 | 交互 / 景别 / 提交模式 | 网格生图词（预览） | 提交任务交互 Prompt 段 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `prop_white_studio_cube` | 白色摄影几何方块墩 | `Top-Left` (`[0,0]`) | 坐靠 / 全身、半身 / 纯 Prompt | crisp matte pure white minimalist geometric cubic photography posing block box with clean sharp edges and subtle soft studio shadow, three-quarter isometric front view | 利落微侧坐在或踩脚轻倚在一只纯白哑光极简摄影几何方块坐墩上，干净几何体块将视觉重心完全集中于人物体态与穿搭版型<br>特写降级：位于纯净极简的白调几何棚拍空间内，线条干净克制 |
| `prop_cream_louver_shutter` | 复古奶白百叶窗装饰框 | `Top-Right` (`[0,1]`) | 落地置景 / 半身、全身 / 纯 Prompt | tall freestanding two-panel vintage painted matte cream wood louvered window shutter folding screen with adjustable slats, three-quarter front view | 微侧倚立在一扇复古奶白木质百叶窗折屏旁，自然光穿过百叶木条在肩颊与墙壁投下柔和条纹光影，营造法式午后胶片氛围<br>特写降级：身旁是一扇复古奶白木质百叶窗框，柔光穿透叶片在面颊投影 |
| `prop_clear_umbrella` | 日系透明长柄雨伞 | `Bottom-Left` (`[1,0]`) | 手持 / 半身、全身 / 纯 Prompt | open Japanese minimalist transparent clear vinyl dome umbrella with slim white metal ribs and curved clear frosted J-handle, three-quarter front view, clean transparent canopy | 单手撑起一柄日系透明波波球形长柄雨伞，配纤细白伞骨与半磨砂弧形手柄，清透塑料伞面完全不遮挡光影与五官神情 |
| `prop_lace_parasol` | 法式米白蕾丝阳伞 | `Bottom-Right` (`[1,1]`) | 手持 / 半身、全身 / 纯 Prompt | open vintage French ivory cotton Battenberg lace sun parasol umbrella with delicate floral embroidery cutouts and slender light wooden carved handle, three-quarter front view | 肩头轻斜撑一把法式象牙白棉质钩花蕾丝阳伞，镂空蕾丝花边在阳光下于面部和肩颈投射细腻碎光影，仙气浪漫 |

### 09. 才艺女主播立麦与乐器（`sheet_09_talent_instruments_2x2` / `2x2`）

| ID | 中文名 | 网格位置 | 交互 / 景别 / 提交模式 | 网格生图词（预览） | 提交任务交互 Prompt 段 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `prop_vintage_stand_mic` | 复古银色立式电容麦 | `Top-Left` (`[0,0]`) | 落地置景 / 半身、全身 / 纯 Prompt | classic 1950s vintage chrome silver ribbed vocal microphone mounted atop a sleek straight chrome tripod floor mic stand, straight three-quarter front view, unbranded | 站在舞台或室内一盏无标复古银色镀铬立式麦架前，经典棱纹镀铬话筒微微倾靠向嘴边，单手轻扶细银麦杆呈现实力女唱将现场直拍感<br>特写降级：嘴边斜侧方出现一只经典银色镀铬复古棱纹话筒特写，金属光泽细腻 |
| `prop_acoustic_guitar` | 原木质感民谣吉他 | `Top-Right` (`[0,1]`) | 手持 / 半身、全身 / 纯 Prompt | unbranded natural spruce wood acoustic folk guitar with warm matte wood grain, black teardrop pickguard, and six steel strings, standing upright straight front view, zero headstock logo | 怀抱一把无品牌琴头标的自然云杉原木色哑光民谣吉他，清晰木纹与黑色水滴护板搭配柔和钢弦反光，手势按弦自然松弛不穿模 |
| `prop_classical_violin` | 古典木纹小提琴配琴弓 | `Bottom-Left` (`[1,0]`) | 手持 / 半身、全身 / 纯 Prompt | classical warm chestnut varnished wooden violin with carved scroll, ebony chinrest, f-holes, and matched wooden horsehair bow resting beside it, upright front view | 优雅手持一把温润栗棕漆面古典木纹小提琴与细长琴弓，黑檀木腮托与 F 音孔质感精良，指法姿态从容高雅不遮面 |
| `prop_classical_pipa` | 典雅素面中式琵琶 | `Bottom-Right` (`[1,1]`) | 手持 / 半身、全身 / Prompt 优先（可选参考图） | elegant traditional Chinese four-stringed pipa lute crafted from warm satin rosewood and cream bone frets, pear-shaped soundboard, upright front view, clean unbranded silhouette | 怀抱一把红木配象牙白竹品的中式经典四弦梨形琵琶，温润木纹琴箱搭配传统弯颈琴头，指尖轻拢琴弦展现东方才艺韵味 |

### 10. 女性向新中式雅集道具（`sheet_10_new_chinese_female_2x2` / `2x2`）

| ID | 中文名 | 网格位置 | 交互 / 景别 / 提交模式 | 网格生图词（预览） | 提交任务交互 Prompt 段 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `prop_silk_round_fan` | 米白苏绣真丝团扇 | `Top-Left` (`[0,0]`) | 手持 / 特写、半身、全身 / Prompt 优先（可选参考图） | traditional Chinese round translucent ivory silk tuanshan hand fan with delicate pale pink peony and green leaf Suzhou embroidery, thin bamboo rim, slim wooden handle, and cream silk tassel, straight front view | 纤手轻执一柄半透象牙白真丝苏绣团扇，扇面绣着素雅浅粉牡丹绿叶与细竹圈边，紫檀木细柄下垂奶白流苏，可轻遮半肩或半露眉眼留白构图 |
| `prop_oil_paper_umbrella` | 竹骨红梅油纸伞 | `Top-Right` (`[0,1]`) | 手持 / 半身、全身 / Prompt 优先（可选参考图） | open traditional Chinese handmade bamboo-ribbed oil-paper umbrella in warm ivory parchment paper painted with delicate ink and crimson plum blossom branches, smooth bamboo handle, three-quarter front view | 单手斜肩执撑一柄手工竹骨油纸伞，米黄温润伞纸绘有疏朗水墨红梅枝影，伞骨结构细密真实，适配新中式庭院竹影雨意大片 |
| `prop_wooden_palace_lantern` | 古风木雕手提花灯 | `Bottom-Left` (`[1,0]`) | 手持 / 半身、全身 / 纯 Prompt | delicate hexagonal traditional Chinese dark walnut wood-framed hand palace lantern with translucent warm rice-paper panels, glowing amber candlelight inside, and long vermilion silk tassel hanging from a short handheld wooden stick, three-quarter front view | 手持短木挑竿轻提一盏精致六角黑胡桃木框宣纸古风手提宫灯，灯内透出柔和暖橘烛光与底部朱红丝穗流苏，提亮夜拍古风人物神韵 |
| `prop_celadon_plum_vase` | 青瓷梅瓶插白梅枝 | `Bottom-Right` (`[1,1]`) | 桌面陈设 / 特写、半身、全身 / 纯 Prompt | Song-style pale ice-blue celadon glazed porcelain meiping vase with subtle crackle glaze holding a single sculptural dark branch of blooming white plum blossoms, straight front view | 身旁茶案或窗边木几陈设一只宋代天青色冰裂纹青瓷梅瓶，瓶内斜插一枝清瘦疏朗的白梅花枝，营造东方留白雅致意境 |

---

## 四、10 张 2K 网格图完整可复制生成 Prompt

> 以下内容与 `python3 scripts/props/slice_prop_grid.py prompts --all --format markdown` 输出完全一致。

### sheet_01_cafe_drinks_3x3 (3x3 | 饮品甜品氛围手持)

```text
Create a crisp 1:1 2K studio product photography reference sheet arranged as an exact 3x3 grid of 9 equal-sized square cells (3 rows, 3 columns).
STRICT LAYOUT & BACKGROUND RULES:
- Every single item must be completely isolated and centered inside its own virtual grid cell with generous empty background margin (at least 12% to 15% clear padding on all 4 sides of each cell).
- Scale each item cleanly to occupy roughly 60% to 72% of its virtual cell width and height so no handle, rim, utensil, or shadow approaches cell boundaries.
- Uniform seamless solid neutral medium-grey studio backdrop (#B4B4B4) across the entire canvas, consistent soft diffused overhead studio lighting — clean separation for white, cream, and transparent items.
- Subtle tight ambient occlusion contact shadow directly underneath each item's base ONLY; ZERO long sideways cast shadows or floor gradients extending toward cell edges.
- ZERO visible grid lines, ZERO cell borders, ZERO frames, ZERO dividers, ZERO drop shadows crossing into adjacent cells.
- ZERO text, ZERO numbers, ZERO labels, ZERO brand logos, ZERO watermarks, and ZERO hands, fingers, or human body parts.
ITEM POSITIONS (饮品甜品氛围手持 / Cafe Drinks & Pastries):
- Row 1 Left [冰拿铁咖啡杯]: unbranded clear plastic iced latte cup with flat lid, thin black straw, creamy espresso and milk swirl, realistic condensation droplets and ice cubes inside, straight front studio shot, no text or logo
- Row 1 Center [冰美式透明杯]: unbranded clear takeaway cup of dark amber iced americano coffee with crystal clear ice cubes, fine water condensation, plain kraft paper cup sleeve, straight front view, zero text or brand logo
- Row 1 Right [法式陶瓷咖啡杯碟]: cream stoneware French coffee cup on matching round ceramic saucer with delicate warm latte art foam inside and small brushed brass spoon resting on the saucer, three-quarter side view, unbranded
- Row 2 Left [香槟高脚杯]: slender crystal champagne flute glass half filled with pale golden sparkling champagne and delicate rising bubbles, clean thin glass stem, straight front view, realistic specular reflection
- Row 2 Center [勃艮第红酒杯]: large rounded crystal burgundy wine glass with slender tall stem, poured one-third full with deep ruby red wine, clean studio glass highlights, straight front view, unbranded
- Row 2 Right [奶油草莓小蛋糕]: petite Korean-style white whipped cream sponge cake topped with fresh glossy red strawberries on a vintage scalloped cream ceramic dessert plate and tiny silver fork, clean angle, no text
- Row 3 Left [牛皮纸法式可颂]: unbranded brown kraft bakery paper bag slightly rolled at the rim with two golden flaky French croissants peeking out of the top, clean three-quarter front view, zero printed text or logos
- Row 3 Center [玻璃杯冰抹茶拿铁]: minimalist ribbed clear drinking glass filled with layered creamy oat milk and vibrant emerald green iced matcha latte, clear ice cubes and curved glass straw, straight front view, unbranded
- Row 3 Right [浅粉法式马卡龙礼盒]: open blush-pink matte cardboard patisserie gift box holding six pastel French macarons in cream, pistachio, and rose hues tied with a thin champagne satin ribbon, elevated front view, unbranded
```

### sheet_02_floral_picnic_3x3 (3x3 | 花艺手捧花与野餐)

```text
Create a crisp 1:1 2K studio product photography reference sheet arranged as an exact 3x3 grid of 9 equal-sized square cells (3 rows, 3 columns).
STRICT LAYOUT & BACKGROUND RULES:
- Every single item must be completely isolated and centered inside its own virtual grid cell with generous empty background margin (at least 12% to 15% clear padding on all 4 sides of each cell).
- Scale each item cleanly to occupy roughly 60% to 72% of its virtual cell width and height so no handle, rim, utensil, or shadow approaches cell boundaries.
- Uniform seamless solid neutral medium-grey studio backdrop (#B4B4B4) across the entire canvas, consistent soft diffused overhead studio lighting — clean separation for white, cream, and transparent items.
- Subtle tight ambient occlusion contact shadow directly underneath each item's base ONLY; ZERO long sideways cast shadows or floor gradients extending toward cell edges.
- ZERO visible grid lines, ZERO cell borders, ZERO frames, ZERO dividers, ZERO drop shadows crossing into adjacent cells.
- ZERO text, ZERO numbers, ZERO labels, ZERO brand logos, ZERO watermarks, and ZERO hands, fingers, or human body parts.
ITEM POSITIONS (花艺手捧花与野餐 / Floral Bouquets & Picnic):
- Row 1 Left [白粉郁金香手捧花]: hand-tied bouquet of fresh creamy white and soft blush pink tulips with crisp green stems wrapped in matte beige Korean wrapping paper and a sheer cream ribbon, upright front view, no text
- Row 1 Center [法式白玫瑰花束]: abundant round French bouquet of lush ivory white garden roses with subtle sage eucalyptus leaves wrapped in raw kraft linen paper and black grosgrain ribbon, upright front view, unbranded
- Row 1 Right [浅粉荔枝玫瑰花束]: soft romantic bouquet of ruffled blush pink lychee roses with fresh green leaves wrapped in translucent frosted pearlescent paper and dusty rose ribbon, upright front view, no text
- Row 2 Left [暖阳向日葵花束]: bright bouquet of five blooming golden yellow sunflowers with dark brown centers and crisp green foliage wrapped in simple brown kraft paper and twine, upright front view, unbranded
- Row 2 Center [雾面纸满天星花束]: airy cloud-like bouquet of pure white baby's breath gypsophila flowers wrapped in matte charcoal black paper with a white satin bow, upright front view, clean studio silhouette
- Row 2 Right [极简玻璃花瓶插花]: clear cylindrical fluted glass vase holding clear water and a loose arrangement of white ranunculus and trailing green stems, crisp transparent refraction, straight front view
- Row 3 Left [法式藤编野餐篮]: classic warm honey woven willow wicker picnic basket with hinged double lid, tan faux-leather straps, and folded cream gingham cloth peeking inside, three-quarter front view, unbranded
- Row 3 Center [极简白色马蹄莲花束]: three sculptural pure white calla lily blooms on long sleek emerald green stems tied cleanly with a thin ivory silk ribbon, no wrapping paper, vertical straight front view
- Row 3 Right [奶油陶瓶干花摆件]: matte cream textured artisanal ceramic amphora vase holding feathery pampas grass and dried cream bunny tails, straight front view, minimalist wabi-sabi home decor
```

### sheet_03_retro_lifestyle_3x3 (3x3 | 复古数码与生活方式)

```text
Create a crisp 1:1 2K studio product photography reference sheet arranged as an exact 3x3 grid of 9 equal-sized square cells (3 rows, 3 columns).
STRICT LAYOUT & BACKGROUND RULES:
- Every single item must be completely isolated and centered inside its own virtual grid cell with generous empty background margin (at least 12% to 15% clear padding on all 4 sides of each cell).
- Scale each item cleanly to occupy roughly 60% to 72% of its virtual cell width and height so no handle, rim, utensil, or shadow approaches cell boundaries.
- Uniform seamless solid neutral medium-grey studio backdrop (#B4B4B4) across the entire canvas, consistent soft diffused overhead studio lighting — clean separation for white, cream, and transparent items.
- Subtle tight ambient occlusion contact shadow directly underneath each item's base ONLY; ZERO long sideways cast shadows or floor gradients extending toward cell edges.
- ZERO visible grid lines, ZERO cell borders, ZERO frames, ZERO dividers, ZERO drop shadows crossing into adjacent cells.
- ZERO text, ZERO numbers, ZERO labels, ZERO brand logos, ZERO watermarks, and ZERO hands, fingers, or human body parts.
ITEM POSITIONS (复古数码与生活方式 / Retro Tech & Lifestyle):
- Row 1 Left [银黑复古旁轴胶片机]: unbranded vintage 35mm rangefinder film camera with brushed silver metal top plate, black pebbled leatherette body, classic prime lens, and slim brown leather neck strap, three-quarter front view, zero text or brand logo
- Row 1 Center [银色卡片数码相机]: unbranded Y2K compact silver brushed aluminum point-and-shoot digital camera with small extending cylindrical zoom lens and thin white wrist cord, three-quarter front view, zero text or logo
- Row 1 Right [奶白复古即时成像相机]: unbranded rounded matte cream white instant film camera with subtle sage pastel lens ring, optical viewfinder, and built-in flash window, three-quarter front view, zero text or logo
- Row 2 Left [奶油银头戴复古耳机]: unbranded minimalist retro over-ear wireless headphones with brushed silver metal slider arms, cream leatherette headband, and soft taupe ear cushions, three-quarter front view, zero brand logo
- Row 2 Center [极简英文时尚杂志]: thick glossy minimalist coffee-table fashion magazine with abstract neutral beige architectural cover photo and clean white borders, zero readable text or brand masthead, slightly angled front view
- Row 2 Right [米白精装艺术画册]: unbranded hardcover linen-bound art monograph book in warm oatmeal fabric cover with subtle blind-debossed geometric frame, zero readable text, resting upright at three-quarter angle
- Row 3 Left [焦糖复古手提小皮箱]: unbranded structured caramel tan leather vintage mini vanity trunk suitcase with antique brass corner clasps, stitched top handle, and clean smooth leather grain, three-quarter front view, zero logo
- Row 3 Center [珍珠链条晚宴手拿包]: unbranded sleek black satin evening clutch handbag with warm gold frame clasp and draped faux-pearl short handle strap, clean three-quarter front view, zero brand logo
- Row 3 Right [奶油复古黑胶唱片机]: unbranded cream and walnut wood vintage suitcase-style vinyl turntable record player with black vinyl record on platter and silver tonearm, open lid three-quarter front view, zero text or logo
```

### sheet_04_bedroom_beauty_3x3 (3x3 | 直播间桌麦与居家美妆)

```text
Create a crisp 1:1 2K studio product photography reference sheet arranged as an exact 3x3 grid of 9 equal-sized square cells (3 rows, 3 columns).
STRICT LAYOUT & BACKGROUND RULES:
- Every single item must be completely isolated and centered inside its own virtual grid cell with generous empty background margin (at least 12% to 15% clear padding on all 4 sides of each cell).
- Scale each item cleanly to occupy roughly 60% to 72% of its virtual cell width and height so no handle, rim, utensil, or shadow approaches cell boundaries.
- Uniform seamless solid neutral medium-grey studio backdrop (#B4B4B4) across the entire canvas, consistent soft diffused overhead studio lighting — clean separation for white, cream, and transparent items.
- Subtle tight ambient occlusion contact shadow directly underneath each item's base ONLY; ZERO long sideways cast shadows or floor gradients extending toward cell edges.
- ZERO visible grid lines, ZERO cell borders, ZERO frames, ZERO dividers, ZERO drop shadows crossing into adjacent cells.
- ZERO text, ZERO numbers, ZERO labels, ZERO brand logos, ZERO watermarks, and ZERO hands, fingers, or human body parts.
ITEM POSITIONS (直播间桌麦与居家美妆 / Bedroom Cozy & Beauty Props):
- Row 1 Left [奶油金复古电容桌麦]: unbranded minimalist champagne gold and cream matte desktop condenser microphone on weighted round table stand with fine metal mesh grille, three-quarter front view, zero brand text
- Row 1 Center [奶油软绒垂耳兔玩偶]: soft curly cream fleece stuffed lop-eared bunny plush toy with long floppy ears and delicate beige linen neck bow, sitting upright, three-quarter front view, no tags or text
- Row 1 Right [米白粗针织流苏抱枕]: plump square cream oatmeal chunky cable-knit wool throw pillow with subtle corner tassels, soft tactile yarn folds, straight front angled view, unbranded
- Row 2 Left [琥珀玻璃香薰蜡烛]: minimalist warm amber ribbed glass scented candle jar with creamy soy wax and small gently glowing lit wick flame, clean blank glass surface with zero printed label, straight front view
- Row 2 Center [极简无标棱面香水瓶]: unbranded minimalist faceted clear crystal perfume flacon filled with pale champagne perfume liquid, smooth sculptural translucent glass cap, zero paper label or brand text, straight front view
- Row 2 Right [玫瑰金椭圆台式化妆镜]: delicate brushed rose gold metal oval tabletop vanity mirror on slender pedestal base with frosted marble round tray base, slightly angled front view, realistic mirror reflection
- Row 3 Left [奶油风褶皱百褶台灯]: cozy Korean cream-style ceramic base table lamp with warm beige fabric pleated lampshade emitting soft warm glow, straight front view, unbranded
- Row 3 Center [极简落日氛围小台灯]: sleek matte black minimalist sphere-head sunset projection lamp on slim weighted pedestal stand, glowing warm amber glass lens tilted upward, three-quarter front view, unbranded
- Row 3 Right [复古银雕花手持化妆镜]: antique silver embossed oval handheld vanity mirror with delicate floral relief handle, front-angled studio product view, unbranded
```

### sheet_05_cafe_seating_2x2 (2x2 | 网红咖啡与法式坐具)

```text
Create a crisp 1:1 2K studio product photography reference sheet arranged as an exact 2x2 grid of 4 equal-sized square cells (2 rows, 2 columns).
STRICT LAYOUT & BACKGROUND RULES:
- Every single item must be completely isolated and centered inside its own virtual grid cell with generous empty background margin (at least 12% to 15% clear padding on all 4 sides of each cell).
- Scale each item cleanly to occupy roughly 60% to 72% of its virtual cell width and height so no handle, rim, utensil, or shadow approaches cell boundaries.
- Uniform seamless solid neutral medium-grey studio backdrop (#B4B4B4) across the entire canvas, consistent soft diffused overhead studio lighting — clean separation for white, cream, and transparent items.
- Subtle tight ambient occlusion contact shadow directly underneath each item's base ONLY; ZERO long sideways cast shadows or floor gradients extending toward cell edges.
- ZERO visible grid lines, ZERO cell borders, ZERO frames, ZERO dividers, ZERO drop shadows crossing into adjacent cells.
- ZERO text, ZERO numbers, ZERO labels, ZERO brand logos, ZERO watermarks, and ZERO hands, fingers, or human body parts.
ITEM POSITIONS (网红咖啡与法式坐具 / Cafe & French Seating):
- Top-Left [奶油羊羔绒云朵单人椅]: sculptural curved cream white boucle teddy fleece cloud armchair with plush rounded backrest and hidden low wooden legs, three-quarter front view, clean studio proportions
- Top-Right [中古藤编实木休闲椅]: mid-century walnut and natural woven rattan cane armchair with clean geometric V-shaped wooden legs and slatted cane backrest, three-quarter front view
- Bottom-Left [极简透明亚克力椅]: minimalist molded crystal clear transparent acrylic dining armchair with smooth rounded edges and crisp optical light refraction, three-quarter front view
- Bottom-Right [法式大理石金边圆桌]: classic French cafe bistro round table with white Carrara marble top, brushed brass rim band, and cast black iron pedestal base, three-quarter elevated view
```

### sheet_06_luxury_seating_2x2 (2x2 | 轻奢晚宴与显腿长坐具)

```text
Create a crisp 1:1 2K studio product photography reference sheet arranged as an exact 2x2 grid of 4 equal-sized square cells (2 rows, 2 columns).
STRICT LAYOUT & BACKGROUND RULES:
- Every single item must be completely isolated and centered inside its own virtual grid cell with generous empty background margin (at least 12% to 15% clear padding on all 4 sides of each cell).
- Scale each item cleanly to occupy roughly 60% to 72% of its virtual cell width and height so no handle, rim, utensil, or shadow approaches cell boundaries.
- Uniform seamless solid neutral medium-grey studio backdrop (#B4B4B4) across the entire canvas, consistent soft diffused overhead studio lighting — clean separation for white, cream, and transparent items.
- Subtle tight ambient occlusion contact shadow directly underneath each item's base ONLY; ZERO long sideways cast shadows or floor gradients extending toward cell edges.
- ZERO visible grid lines, ZERO cell borders, ZERO frames, ZERO dividers, ZERO drop shadows crossing into adjacent cells.
- ZERO text, ZERO numbers, ZERO labels, ZERO brand logos, ZERO watermarks, and ZERO hands, fingers, or human body parts.
ITEM POSITIONS (轻奢晚宴与显腿长坐具 / Luxury & High Stool Seating):
- Top-Left [酒红丝绒法式单人椅]: luxurious French scalloped-back burgundy velvet armchair with slender brushed brass tapered legs, rich soft velvet nap sheen, three-quarter front view
- Top-Right [香槟丝绒欧式贵妃榻]: modern luxury champagne beige tufted velvet chaise lounge daybed with gracefully curved single armrest and brushed gold legs, side three-quarter view
- Bottom-Left [极简细黑高脚吧台凳]: tall minimalist matte black steel high bar stool with slim round padded saddle-black seat and low footrest ring, three-quarter front view, clean studio geometry
- Bottom-Right [中古不锈钢皮面悬臂椅]: minimalist modernist chrome tubular steel cantilever armchair with taut matte black saddle leather slings for seat, back, and armrests, three-quarter front view
```

### sheet_07_ootd_mirrors_rack_2x2 (2x2 | 女装店播与棚拍竖长置景)

```text
Create a crisp 1:1 2K studio product photography reference sheet arranged as an exact 2x2 grid of 4 equal-sized square cells (2 rows, 2 columns).
STRICT LAYOUT & BACKGROUND RULES:
- Every single item must be completely isolated and centered inside its own virtual grid cell with generous empty background margin (at least 12% to 15% clear padding on all 4 sides of each cell).
- Scale each item cleanly to occupy roughly 60% to 72% of its virtual cell width and height so no handle, rim, utensil, or shadow approaches cell boundaries.
- Uniform seamless solid neutral medium-grey studio backdrop (#B4B4B4) across the entire canvas, consistent soft diffused overhead studio lighting — clean separation for white, cream, and transparent items.
- Subtle tight ambient occlusion contact shadow directly underneath each item's base ONLY; ZERO long sideways cast shadows or floor gradients extending toward cell edges.
- ZERO visible grid lines, ZERO cell borders, ZERO frames, ZERO dividers, ZERO drop shadows crossing into adjacent cells.
- ZERO text, ZERO numbers, ZERO labels, ZERO brand logos, ZERO watermarks, and ZERO hands, fingers, or human body parts.
ITEM POSITIONS (女装店播与棚拍竖长置景 / OOTD Mirrors & Studio Sets):
- Top-Left [奶油白波浪全身落地镜]: tall full-length freestanding floor mirror with thick plump sculptural wavy cream white foam-textured frame leaning upright, clear neutral mirror glass, straight front view
- Top-Right [极简原木拱形试衣镜]: tall arched-top full-length freestanding dressing mirror with slender light natural oak wood frame and rear easel stand, straight three-quarter front view
- Bottom-Left [极简细金落地挂衣架]: sleek freestanding minimalist brushed champagne gold metal clothing garment rack with four clean cream wooden hangers and a neutral linen blazer and silk dress neatly hung, three-quarter view
- Bottom-Right [纯白罗马雕纹石膏柱]: classical matte pure white fluted plaster Roman column display plinth pedestal about waist height with crisp carved vertical grooves, three-quarter front view
```

### sheet_08_studio_umbrella_2x2 (2x2 | 棚拍几何道具与雨伞阳伞)

```text
Create a crisp 1:1 2K studio product photography reference sheet arranged as an exact 2x2 grid of 4 equal-sized square cells (2 rows, 2 columns).
STRICT LAYOUT & BACKGROUND RULES:
- Every single item must be completely isolated and centered inside its own virtual grid cell with generous empty background margin (at least 12% to 15% clear padding on all 4 sides of each cell).
- Scale each item cleanly to occupy roughly 60% to 72% of its virtual cell width and height so no handle, rim, utensil, or shadow approaches cell boundaries.
- Uniform seamless solid neutral medium-grey studio backdrop (#B4B4B4) across the entire canvas, consistent soft diffused overhead studio lighting — clean separation for white, cream, and transparent items.
- Subtle tight ambient occlusion contact shadow directly underneath each item's base ONLY; ZERO long sideways cast shadows or floor gradients extending toward cell edges.
- ZERO visible grid lines, ZERO cell borders, ZERO frames, ZERO dividers, ZERO drop shadows crossing into adjacent cells.
- ZERO text, ZERO numbers, ZERO labels, ZERO brand logos, ZERO watermarks, and ZERO hands, fingers, or human body parts.
ITEM POSITIONS (棚拍几何道具与雨伞阳伞 / Studio Blocks & Umbrellas):
- Top-Left [白色摄影几何方块墩]: crisp matte pure white minimalist geometric cubic photography posing block box with clean sharp edges and subtle soft studio shadow, three-quarter isometric front view
- Top-Right [复古奶白百叶窗装饰框]: tall freestanding two-panel vintage painted matte cream wood louvered window shutter folding screen with adjustable slats, three-quarter front view
- Bottom-Left [日系透明长柄雨伞]: open Japanese minimalist transparent clear vinyl dome umbrella with slim white metal ribs and curved clear frosted J-handle, three-quarter front view, clean transparent canopy
- Bottom-Right [法式米白蕾丝阳伞]: open vintage French ivory cotton Battenberg lace sun parasol umbrella with delicate floral embroidery cutouts and slender light wooden carved handle, three-quarter front view
```

### sheet_09_talent_instruments_2x2 (2x2 | 才艺女主播立麦与乐器)

```text
Create a crisp 1:1 2K studio product photography reference sheet arranged as an exact 2x2 grid of 4 equal-sized square cells (2 rows, 2 columns).
STRICT LAYOUT & BACKGROUND RULES:
- Every single item must be completely isolated and centered inside its own virtual grid cell with generous empty background margin (at least 12% to 15% clear padding on all 4 sides of each cell).
- Scale each item cleanly to occupy roughly 60% to 72% of its virtual cell width and height so no handle, rim, utensil, or shadow approaches cell boundaries.
- Uniform seamless solid neutral medium-grey studio backdrop (#B4B4B4) across the entire canvas, consistent soft diffused overhead studio lighting — clean separation for white, cream, and transparent items.
- Subtle tight ambient occlusion contact shadow directly underneath each item's base ONLY; ZERO long sideways cast shadows or floor gradients extending toward cell edges.
- ZERO visible grid lines, ZERO cell borders, ZERO frames, ZERO dividers, ZERO drop shadows crossing into adjacent cells.
- ZERO text, ZERO numbers, ZERO labels, ZERO brand logos, ZERO watermarks, and ZERO hands, fingers, or human body parts.
ITEM POSITIONS (才艺女主播立麦与乐器 / Talent Mic & Instruments):
- Top-Left [复古银色立式电容麦]: classic 1950s vintage chrome silver ribbed vocal microphone mounted atop a sleek straight chrome tripod floor mic stand, straight three-quarter front view, unbranded
- Top-Right [原木质感民谣吉他]: unbranded natural spruce wood acoustic folk guitar with warm matte wood grain, black teardrop pickguard, and six steel strings, standing upright straight front view, zero headstock logo
- Bottom-Left [古典木纹小提琴配琴弓]: classical warm chestnut varnished wooden violin with carved scroll, ebony chinrest, f-holes, and matched wooden horsehair bow resting beside it, upright front view
- Bottom-Right [典雅素面中式琵琶]: elegant traditional Chinese four-stringed pipa lute crafted from warm satin rosewood and cream bone frets, pear-shaped soundboard, upright front view, clean unbranded silhouette
```

### sheet_10_new_chinese_female_2x2 (2x2 | 女性向新中式雅集道具)

```text
Create a crisp 1:1 2K studio product photography reference sheet arranged as an exact 2x2 grid of 4 equal-sized square cells (2 rows, 2 columns).
STRICT LAYOUT & BACKGROUND RULES:
- Every single item must be completely isolated and centered inside its own virtual grid cell with generous empty background margin (at least 12% to 15% clear padding on all 4 sides of each cell).
- Scale each item cleanly to occupy roughly 60% to 72% of its virtual cell width and height so no handle, rim, utensil, or shadow approaches cell boundaries.
- Uniform seamless solid neutral medium-grey studio backdrop (#B4B4B4) across the entire canvas, consistent soft diffused overhead studio lighting — clean separation for white, cream, and transparent items.
- Subtle tight ambient occlusion contact shadow directly underneath each item's base ONLY; ZERO long sideways cast shadows or floor gradients extending toward cell edges.
- ZERO visible grid lines, ZERO cell borders, ZERO frames, ZERO dividers, ZERO drop shadows crossing into adjacent cells.
- ZERO text, ZERO numbers, ZERO labels, ZERO brand logos, ZERO watermarks, and ZERO hands, fingers, or human body parts.
ITEM POSITIONS (女性向新中式雅集道具 / New Chinese Female Props):
- Top-Left [米白苏绣真丝团扇]: traditional Chinese round translucent ivory silk tuanshan hand fan with delicate pale pink peony and green leaf Suzhou embroidery, thin bamboo rim, slim wooden handle, and cream silk tassel, straight front view
- Top-Right [竹骨红梅油纸伞]: open traditional Chinese handmade bamboo-ribbed oil-paper umbrella in warm ivory parchment paper painted with delicate ink and crimson plum blossom branches, smooth bamboo handle, three-quarter front view
- Bottom-Left [古风木雕手提花灯]: delicate hexagonal traditional Chinese dark walnut wood-framed hand palace lantern with translucent warm rice-paper panels, glowing amber candlelight inside, and long vermilion silk tassel hanging from a short handheld wooden stick, three-quarter front view
- Bottom-Right [青瓷梅瓶插白梅枝]: Song-style pale ice-blue celadon glazed porcelain meiping vase with subtle crackle glaze holding a single sculptural dark branch of blooming white plum blossoms, straight front view
```

---

## 五、本地脚本使用指南与 QA 指标说明

### 1. 常用命令

```bash
# 1. 校验清单完整性、网格位置与女性向/无商标规范
python3 scripts/props/slice_prop_grid.py validate-catalog

# 2. 导出全部或单张 2K 网格图生图 Prompt
python3 scripts/props/slice_prop_grid.py prompts --all --format markdown
python3 scripts/props/slice_prop_grid.py prompts --sheet sheet_01_cafe_drinks_3x3 --format markdown

# 3. 切分单张生成的网格图并输出质检报告与拼版预览图
python3 scripts/props/slice_prop_grid.py slice \
  --input /path/to/sheet_01_cafe_drinks_3x3.png \
  --sheet sheet_01_cafe_drinks_3x3 \
  --out-dir /tmp/props-out/sheet_01

# 4. 批量切分目录中所有 <sheet_id>.{png,webp,jpg,jpeg} 网格图
python3 scripts/props/slice_prop_grid.py batch \
  --input-dir /path/to/generated-sheets \
  --out-dir /tmp/props-out/batch \
  --strict
```

### 2. 自动质检（QA）状态与处置方式

每次切分均生成 `qa-report.json` 与可视化 `qa-contact-sheet.png`（绿框 `PASS`、琥珀框 `WARN`、红框 `FAIL`）：

| 告警代码 | 级别 | 触发条件（默认值） | 推荐处置方式 |
| :--- | :--- | :--- | :--- |
| `EMPTY_CELL` | `FAIL` | 单元格无前景或前景占比低于 `1.5%` | 该格漏生成，需重抽或局部重绘该网格格位 |
| `OVERFLOW_TOP` / `OVERFLOW_BOTTOM` / `OVERFLOW_LEFT` / `OVERFLOW_RIGHT` | `FAIL` | 前景贴近单元格 `6px` 安全边且接触比例超过 `2%` 或连续像素 `>= 12px` | 道具出界或跨格，优先调大提示词留白重新生成该张网格图；若仅为 AI 绘制的极细外框线可尝试 `--gutter-trim 0.02` |
| `BG_NON_UNIFORM` | `WARN` | 去除前景后的四边背景像素通道标准差超过 `18.0` 或纯背景边缘不足 `25%` | 存在背景渐变或暗角；默认 `--normalize-bg` 会切换为 `exterior_cutout` 替换为 `#B4B4B4`（均匀背景且与目标色差 `<=12` 时走 `preserve_feather` 匹配底色并完整保护奶油/透明高光） |
| `OVERSIZED_CELL` | `WARN` | 前景包围盒宽度或高度超过单格尺寸的 `94%` | 主体过满但未出界，检查是否贴边截断 |
| `LOW_RESOLUTION` | `WARN` | 原始单格最小边长低于 `480px` | 建议使用 2K 原图生成后重新切分，避免放大发糊 |
