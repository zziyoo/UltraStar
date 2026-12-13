# 奥特之星（UltraStar）

以奥特曼为核心主题的无名杀综合扩展，收录奥特曼、原神、崩坏：星穹铁道、赛马娘、KOF、东方Project及其他作品的角色与装备，并提供技能 BGM、角色评级、彩蛋与独立肉鸽模式。

项目采用作品内容包与公共系统分离的模块化结构，便于新增角色和维护扩展。

## 项目结构

```text
UltraStar/
├── extension.js          # 无名杀扩展入口
├── info.json             # 扩展元信息与加载清单
├── CHANGELOG.md          # 更新日志
├── LICENSE
├── README.md
├── src/                  # 扩展公共代码
│   ├── index.js          # 扩展对象组装
│   ├── config/           # 扩展设置
│   ├── core/             # 初始化、加载、注册、素材与版本
│   ├── rogue/            # 奥特肉鸽模式
│   ├── systems/          # BGM、更新日志、彩蛋、评级
│   └── ui/               # 公共界面组件
├── packages/             # 作品内容包
│   ├── ultraman/         # 奥特曼（主题分包、装备、公共技能）
│   ├── genshin/          # 原神
│   ├── honkai-star-rail/ # 崩坏：星穹铁道
│   ├── uma-musume/       # 赛马娘
│   ├── kof/              # KOF
│   ├── touhou/           # 东方Project
│   └── misc/             # 其他作品
├── assets/               # 图片、音频等素材
├── data/                 # 素材清单、角色评级、BGM 等数据
└── tools/                # 校验、测试、打包与维护脚本
```

## 核心架构

无名杀通过 `extension.js` 进入 `src/index.js`，由公共核心完成初始化、作品包加载及内容注册。具体角色与技能放在 `packages/`，不在扩展入口中堆放内容。

| 目录 | 职责 |
| --- | --- |
| `src/core/` | `bootstrap.js` 初始化；`loader.js` 加载作品包及装备；`registry.js` 合并总包、维护选将顺序；`assets.js` 管理素材路径；`version.js` 提供版本信息 |
| `src/config/` | 扩展设置，包括技能 BGM、彩蛋、肉鸽音量及各功能入口 |
| `src/systems/` | 技能 BGM、更新日志、彩蛋与角色评级等公共系统 |
| `src/ui/` | 通用浮层与角色强度分析界面 |

### src/rogue/ —— 奥特肉鸽

通过无名杀原生 `game.addMode()` 注册，模式 ID 为 `aozhan_rogue`，在模式选择界面进入。支持闯关与无尽玩法、六个存档槽、技能与属性强化、商店、随机事件、奇物及深渊强化等内容。

| 模块 | 职责 |
| --- | --- |
| `mode.js` / `runtime.js` / `state.js` | 模式入口、页面路由、运行状态、存档校验与迁移 |
| `flow/` | 战斗、商店、事件和结算的流程编排 |
| `config.js` | 模式参数、价格、刷新次数与存档版本等配置 |
| `battle.js` / `enemy.js` | 本体对局接入、敌方生成与运行时强化 |
| `shop.js` / `skillPool.js` / `skillCompat.js` | 技能及属性商店、候选池和技能兼容性检查 |
| `curioManager.js` / `eventManager.js` | 奇物效果、品质、商店与随机事件 |
| `reward.js` / `penalty.js` / `skillSacrifice.js` | 胜负结算、技能损失与故人的心 |
| `endless/` | 无尽模式深渊强化配置、随机分配与词缀技能 |
| `data/` | 事件、奇物、关卡、奖励、属性及技能配置 |
| `ui/` | 存档、营地、商店、图鉴、事件与结算界面 |
| `bgm.js` / `perf.js` | 模式音频与性能诊断 |

维护要点：

- 闯关的技能栏即持有列表；无尽区分技能背包与已装备技能。
- 阵容、事件及商店随机结果生成后随存档保存，恢复时不重复随机。
- 存档通过本体机制持久化；战斗强化只作用于当前对局，不回写角色定义。
- 技能发放、兼容性检查、奇物效果和技能损失沿用现有统一入口。
- 一关对应一次对局会话，流程层负责落盘、重载与恢复。详细机制、参数及兼容性约束以相应源码及测试为准。

## 作品内容包

### packages/

这是项目最重要的内容层，每个目录代表一个独立的作品/内容集合：

| 目录 | 作品 | 组织方式 |
| --- | --- | --- |
| `packages/ultraman/` | 奥特曼 | 二级模块化（见下文） |
| `packages/genshin/` | 原神 | 平铺结构 |
| `packages/honkai-star-rail/` | 崩坏：星穹铁道 | 平铺结构 |
| `packages/uma-musume/` | 赛马娘 | 平铺结构 |
| `packages/kof/` | KOF | 平铺结构 |
| `packages/touhou/` | 东方Project | 平铺结构 |
| `packages/misc/` | 其他作品 | 平铺结构 |

`packages/` 的设计目标是让不同作品之间尽量解耦。新增一个作品时，应优先新建独立目录：

```text
packages/
└── new-project/
```

而不是把角色直接加入其他作品包。

### 普通作品包的标准结构

规模较小的作品包采用平铺结构，以原神包为例（`kof`、`uma-musume`、`misc` 无专属装备，故没有装备文件）：

```text
packages/genshin/
├── index.js              # 作品包入口
├── characters.js         # 角色定义
├── skills.js             # 技能定义
├── translate.js          # 技能翻译
├── characters-meta.js    # 角色元数据
├── equipment.js          # 作品专属装备牌（仅原神、星穹铁道）
├── equipment-skills.js   # 装备技能（仅原神、星穹铁道）
├── voices.js             # 角色台词
└── dynamicTranslate.js   # 动态技能描述
```

各文件职责：

- **`index.js`**：作品包入口。统一导出该作品的角色、技能、翻译、装备等内容，并携带包标识 `id` 与显示名 `name`；有专属装备的包同时导出 `registerEquipment` / `registerEquipmentSkills`。
- **`characters.js`**：角色定义。每名角色包含性别、势力、体力、技能列表、立绘路径、死亡配音等信息。
- **`skills.js`**：技能定义。
- **`translate.js`**：技能名称、技能描述及相关翻译（含使命技成功/失败等衍生描述）。
- **`characters-meta.js`**：角色相关元数据，包括角色名称翻译（`characterTranslate`）、称号（`characterTitle`）、简介（`characterIntro`）。
- **`equipment.js`**：作品专属装备牌（卡牌属性与名称、描述翻译的注册）。
- **`equipment-skills.js`**：装备技能的注册。
- **`voices.js`**：角色台词。组织方式同无名杀本体 `character/<包>/voices.js`：`#<技能名>1` 为技能台词，`#<角色名>:die` 为死亡台词。
- **`dynamicTranslate.js`**：动态技能描述。键为技能名，值为返回描述字符串的函数。

## 奥特曼内容包

`packages/ultraman/` 是当前项目规模最大的作品包，因此没有继续全部平铺，而是进行了第二层模块化：

```text
packages/ultraman/
├── index.js              # 合并各分包结果并导出，附带分包分组信息
├── loader.js             # 分包清单与合并校验
├── equipment/            # 奥特曼装备
│   ├── equipment.js      # 装备牌注册
│   └── skills.js         # 装备技能注册
├── shared/               # 跨分包共用内容
│   └── skills.js         # 跨分包共用技能
└── packs/                # 奥特曼主题分包
    ├── eternal-torch/    # 薪火不灭
    ├── starsea-beacon/   # 星海狼烟
    ├── daybreak/         # 长夜破晓
    ├── devour-world/     # 雄吞天地
    ├── end-of-all/       # 万物终焉
    └── boundless-cosmos/ # 寰宇无极
```

- **`packs/`**：存放不同奥特曼主题的具体内容包。每个分包内部结构与普通作品包类似（`index.js` / `characters.js` / `skills.js` / `translate.js` / `voices.js` / `dynamicTranslate.js`），其中称号、简介等元数据保存在分包的 `characters-meta.js` 中。未来可以继续按昭和、平成、新生代、电影、特别篇等作品/系列拆分新分包。
- **`equipment/`**：奥特曼相关装备牌及其内容，装备定义与装备技能分文件存放。
- **`shared/`**：不同奥特曼分包之间共用的基础定义与公共技能。准入规则：只有被两个及以上分包实际依赖的代码才能放这里，不把无归属的技能丢进 `shared`。
- **`loader.js`**：负责奥特曼大型内容包内部的进一步加载：维护分包清单 `packs` 数组（新增分包只需新建 `packs/<id>/` 并加入此数组），并在 `loadPacks()` 中完成合并与校验（分包 id 重复/缺失、显示名缺失、角色重复、技能重复、角色引用技能是否存在），问题通过 `console.error` 报告，便于开发期快速发现。

**奥特曼内容规模较大，因此采用二级模块化结构。未来继续增加奥特曼角色时，优先按作品/系列拆分新分包，而不是持续增大单个文件。**

## 素材

### assets/

所有普通图片、音频等资源，资源文件名全局唯一，按类型分目录存放：

```text
assets/
├── audio/                # 音频（BGM 与语音 .mp3）
│   ├── dieaudio/         # 角色死亡语音
│   ├── easteregg/        # 彩蛋音频
│   └── rogue/            # 奥特肉鸽的界面音频
├── camp/                 # 扩展自定义势力的图标
├── curios/               # 奥特肉鸽奇物配图（192×192）
├── equipment/            # 装备卡面
├── events/               # 奥特肉鸽事件配图（192×192）
├── image/                # 角色立绘（按「角色名.jpg」扁平存放）
└── sundry/               # 模式封面等杂项
```

- **`assets/audio/dieaudio/`**：角色死亡语音（各包 `characters.js` 的 `dieAudios` 字段引用；个别特殊死亡语音由技能在死亡时机直接播放）。
- **`assets/audio/easteregg/`**：彩蛋音频（供 `src/systems/easterEgg.js` 使用）。
- **`assets/audio/rogue/`**：奥特肉鸽模式的界面音频（`src/rogue/bgm.js` 用 `start.mp3` 做存档页与营地的循环 BGM）。
- **`assets/camp/`**：扩展自定义势力的图标（由 `src/core/bootstrap.js` 在初始化时注册）。
- **`assets/image/`**：角色立绘，一个角色一张 `.jpg`，包内 `characters.js` 直接引用。

新增素材时需要注意：

1. **资源命名必须全局唯一**，不能与其他作品、其他角色已使用的文件名冲突；
2. 音频放入 `assets/audio/`，角色立绘放入 `assets/image/`；其余按用途分目录（死亡语音、彩蛋音频、阵营图标、装备卡面、肉鸽的事件 / 奇物配图各有各的目录）；
3. 新增素材后，需要同步将其登记进 `data/assets.js` 素材清单，供启动时的完整性检测使用；
4. 代码中引用素材时，使用 `src/core/assets.js` 提供的路径工具，保持引用方式统一。

未来如果素材规模进一步扩大，可以考虑在 `audio/`、`image/` 之下按作品继续分组；在实施之前，请先沿用当前的组织方式，避免素材路径大面积变动。

## 数据

### data/

这里保存的是"数据"，而不是具体功能实现：

| 文件 | 内容 |
| --- | --- |
| `assets.js` | 全扩展素材清单，用于启动时的素材完整性检测（缺失时向玩家提示） |
| `bgmList.js` | 技能 → BGM 文件的映射数据（路径相对 `assets/audio/` 目录） |
| `characterRank.js` | 角色评级与稀有度的静态数据（`rankMap` / `rarityMap`） |
| `tierConfig.js` | 强度排行的分档配置（`tierList`） |
| `characterAnalysis.js` | 角色强度分析数据与评分函数（`calculateCharacterScore` / `getCharacterTier`） |
| `xnnequipment.js` | 装备元数据（名称、花色点数、数值范围、技能描述、AI 价值等） |
| `装备价值列表.txt` | 原版牌堆装备的 AI 价值参考表 |

数据与实现是分离的。以角色评级为例：**评级数据保存在 `data/characterRank.js`，评级系统的功能实现则在 `src/systems/tierlist.js`**——"角色评级"属于数据，而不是 `systems` 本身。

以后如果还有角色标签、作品分类、装备价值、BGM 分类、图鉴数据、角色关系等类似内容，都应优先考虑放入 `data/`，不要直接硬编码到 UI 或系统逻辑中。

## 工具

### tools/

开发、校验与维护脚本，需要 Node.js 运行。`tools/check/` 下有三个一致性校验脚本，`tools/update-manifest.mjs` 用于素材清单登记：

| 脚本 | 作用 |
| --- | --- |
| `update-manifest.mjs` | 执行 `node tools/update-manifest.mjs --all` 补登 Git 已跟踪的所有图片和音频。未暂存的新增文件可以用 `node tools/update-manifest.mjs <文件路径...>` 单独登记。删除或改名后请移除旧条目。 |
| `sync-files.mjs` | 运行 `node tools/sync-files.mjs` 从入口和 `data/`、`packages/`、`src/` 中的 JS 文件生成 `info.json` 的 `files` 字段。加 `--check` 只校验。 |
| `check-imports.mjs` | 校验所有 `.js` 文件的 `import` / `export from` 相对路径都能解析到真实存在的文件 |
| `check-assets.mjs` | 校验代码中的素材引用与磁盘文件一致、`data/assets.js` 清单与磁盘一致、无旧路径残留 |
| `verify-parity.mjs` | 对比重构前后的扩展注册结果（合并后的包结构与 `lib.*` 注册内容）是否一致，用于大型重构的回归验证 |

用法示例（在仓库根目录执行）：

```bash
node tools/sync-files.mjs --check
node tools/check/check-imports.mjs .
node tools/check/check-assets.mjs .
```

未来可以增加：重名检查、角色 ID 冲突检查、技能 ID 冲突检查、作品包结构检查、自动生成索引、构建/发布脚本等，让维护大型扩展时减少人工检查。

## 新增角色

推荐流程：

```text
1. 确认角色属于哪个作品，找到对应 packages/<作品>/；
2. 在 characters.js 中添加角色定义；
3. 在 skills.js / translate.js 中添加技能与技能翻译；
4. 在 characters-meta.js 中补充角色名称翻译、称号等元数据；
5. 按需在 voices.js / dynamicTranslate.js 中添加台词与动态描述；
6. 添加角色立绘、语音等素材到 assets/，并确认命名不冲突；
7. 将新素材登记进 data/assets.js 素材清单（推送到 GitHub 后，"素材清单同步"工作流会自动登记本次推送新增的图片/语音并提交清单更新；本地也可用 `node tools/update-manifest.mjs --all` 补登 Git 已跟踪的素材）；
8. 将角色名加入 src/core/registry.js 的 CHARACTER_ORDER（否则合并总包时会被忽略，不会出现在选将界面）；
9. 如需评级，将评级数据加入 data/characterRank.js；如技能触发 BGM，将映射加入 data/bgmList.js；
10. 运行 tools/check/ 下的校验脚本进行完整性检查。
```

补充说明：

- 奥特曼角色应加入 `packages/ultraman/packs/` 下对应主题分包，而不是平铺在包根目录；
- 任何情况下都**不要为了添加一个角色而修改 `extension.js`**。

## 新增作品

推荐流程：

```text
1. 在 packages/ 下新建作品目录；
2. 创建作品入口 index.js，导出 id、name 及 characters / skills / translate 等标准字段；
3. 根据作品规模决定采用平铺结构还是二级模块结构；
4. 实现 characters / skills / translate 等内容模块；
5. 添加作品对应素材到 assets/，并登记进 data/assets.js；
6. 如需公共系统功能，仅在确有必要时修改 src/systems/；
7. 将作品包注册进 src/core/loader.js 的 packages 数组；
8. 执行 node tools/sync-files.mjs，更新 info.json 的文件清单；
9. 检查素材与角色/技能 ID 是否冲突。
```

**小型作品使用简单结构，大型作品采用模块化结构。** 不要为了追求统一而让所有作品都复制奥特曼的大型目录结构——规模较小时，平铺结构更直观、更好维护。

## 新增装备

- 作品专属装备优先放入对应作品包：装备牌定义（含名称、描述翻译的注册）放在包内 `equipment.js`，装备技能放在 `equipment-skills.js`，两者保持分离；
- 奥特曼装备统一放在 `packages/ultraman/equipment/` 下；
- 装备图片放入 `assets/`，命名需保证全局唯一，并登记进 `data/assets.js`；
- 装备元数据、AI 价值等属于数据的内容，参考并维护在 `data/xnnequipment.js` 与 `data/装备价值列表.txt`；
- 如果多个作品共享某个公共机制，再考虑抽取到公共层，不要过早抽象。

## 新增公共系统

判断标准——如果一个功能：

- 与某一个作品没有强绑定；
- 多个作品都可能使用；
- 属于扩展整体功能；

则考虑放入 `src/systems/`，例如：彩蛋、BGM、评级、更新日志。

实现时：

- 数据与实现分离，具体数据放入 `data/`；
- 需要弹窗展示时，复用 `src/ui/overlay.js` 的通用浮层；
- 需要用户配置项时，加入 `src/config/index.js`；
- 通过 `src/core/bootstrap.js` 的初始化流程挂载。

如果只是某个角色的专属技能，不应该放到 `src/systems/`。

## 肉鸽模式内容维护

新增内容优先修改配置文件，通用结算逻辑由对应模块处理。

| 配置位置 | 内容 |
| --- | --- |
| `src/rogue/data/challengeStages.js` | 闯关前 10 关的敌方配置 |
| `src/rogue/data/challengeCombos.js` | 后续闯关的敌方组合 |
| `src/rogue/data/events.js` | 随机事件、选项与奖励 |
| `src/rogue/data/curios.js` | 奇物、品质与效果配置 |
| `src/rogue/data/skills.js` / `stats.js` / `rewards.js` | 技能池配置、属性与奖励 |
| `src/rogue/endless/abyssConfig.js` / `abyssAffixes.js` | 深渊词缀配置、技能与翻译 |
| `src/rogue/config.js` | 全局机制及数值参数 |

关卡配置应使用真实角色 ID，而非显示名称。新增效果键或新触发时机时，需同步检查相应的效果处理、自动文案与测试；纯数据调整不必修改流程代码。

修改后建议在扩展目录运行：

```bash
node tools/test/rogue-data.test.mjs
node tools/test/rogue.test.mjs
node tools/test/rogue-mode-smoke.mjs
```

技能池或兼容性规则调整时，再运行 `tools/test/rogue-compat.test.mjs` 与 `tools/test/rogue-derived-skills.test.mjs`。

**素材注意：** `tools/gen-event-curio-images.mjs` 为占位图生成工具，批量执行可能覆盖正式事件或奇物配图，请按需使用。

## 项目设计原则

### 内容与框架分离

- 角色、技能属于 `packages`；
- 公共系统属于 `src/systems`；
- 核心加载机制属于 `src/core`；
- 数据属于 `data`；
- 素材属于 `assets`。

### 小型模块保持简单，大型模块再拆分

不要为了形式上的统一而过度工程化：小作品平铺即可，规模大了再引入二级模块结构。

### 公共功能优先复用

多个作品都需要的功能应进入公共系统，而不是复制多份；`shared` 与 `systems` 都有明确的准入门槛。

### 新增内容优先"增加文件"，而不是"不断扩大巨型文件"

尤其是奥特曼内容已经比较庞大，后续应继续保持按分包、按模块拆分的习惯。

## 更新日志

项目的版本变更记录见 [CHANGELOG.md](CHANGELOG.md)，也可以在游戏内扩展设置界面中点击"查看历史更新记录"查看。

版本发布时，在 `CHANGELOG.md` 顶部追加版本条目，再执行：

```bash
node tools/sync-version.mjs
```

脚本会同步生成 `src/core/version.js` 并更新 `info.json` 的版本号。无需分别手动修改各引用位置。

手动发布前请确认版本号已更新。若同名标签已经指向另一提交，工作流会停止发布，避免下载文件与标签源码不一致。Release 保留完整包和不同起始版本的增补包，重新上传只替换同名文件。
