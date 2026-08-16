# Task 7 实施报告

## 结果

- 完成逐席揭晓与跳过、投票到揭晓再到结算的完整交互。
- 完成 0–100 分结算、得分明细、AI 投票图、玩家画像、最佳伪装 AI、确定性名场面卡与娱乐免责声明。
- 完成本地数据查看、删除、导出；导出使用 Blob，必须在二次确认对话框中确认后才执行。
- 未授权持久化时只说明数据位于当前页面内存，不声称已保存到设备。
- 完成 Web Audio 合成音效、静音、懒初始化、阶段退出停止循环及失败静默降级。
- 完成 11 个本地 WebP 角色资产接入，运行时不引用远程图片。

## TDD / RED

1. 先创建 `SettlementScreen.test.tsx` 和 `audioEngine.test.ts`，运行指定聚焦命令。
2. RED 结果：2 个测试文件因 `RevealStage`、`SettlementScreen`、`DataManager`、`audioEngine` 尚不存在而失败，原因符合预期。
3. 最小实现后聚焦测试 GREEN：2 个测试文件、5 个测试全部通过。
4. 追加 App 投票→揭晓失败测试；RED 准确显示缺少“开始揭晓”按钮，随后实现并进入 GREEN。

## 验证

- 聚焦：`npm run test:run -- src/components/SettlementScreen.test.tsx src/audio/audioEngine.test.ts` → 2 files / 5 tests passed。
- 全量：`npm run test:run` → 13 files / 61 tests passed。
- 类型：`npm run typecheck` → passed。
- 构建：`npm run build` → passed，Vite 51 modules transformed。
- 本地性：`rg "https?://" src public index.html` → no matches。

## 本地资产

全部位于 `public/assets/avatars/`：

- `ai-shekong.webp`
- `ai-xuebajuan.webp`
- `ai-laoshiren.webp`
- `ai-dushe.webp`
- `ai-wenyi.webp`
- `ai-huobao.webp`
- `human-candidate-1.webp`
- `human-candidate-2.webp`
- `human-candidate-3.webp`
- `human-candidate-4.webp`
- `main-ip-huobao.webp`（透明 RGBA WebP）

10 个头像逐一视觉检查通过：单人、方形构图、脸部可读、暗背景、统一青/粉霓虹轮廓光、无文字/水印。主 IP 源图与最终透明 WebP 也分别视觉检查；主体完整、透明角落、无远程依赖。头像缩放至最长边 512px，主 IP 缩放至最长边 768px，并用 WebP quality 84 / method 6 优化。

## 生成模式与完整 Prompt 集

模式：全部使用内置 `image_gen`，每个不同资产独立调用；未使用 CLI fallback。

以下 10 个头像的完整 prompt 均为“共享前缀 + 共享规格 + 对应主体行”的逐字拼接。

共享前缀：

```text
semi-realistic portrait avatar, cyberpunk detective party game style, dark teal and pink neon rim light, dark background #0d1117, consistent lighting, bust shot, expressive face, clean vector-like shading.
```

共享规格：

```text
Use case: stylized-concept. Asset type: square game character avatar. Composition/framing: centered bust shot, square crop, generous headroom, face clearly readable at small UI size. Constraints: exactly one character; no text; no logo; no watermark; no border; no frame; no extra people; polished production game asset.
```

各资产主体行：

```text
ai-shekong.webp
Subject: 社恐宅人, a shy young adult with slightly messy dark hair, oversized charcoal hoodie, subtle headphones around the neck, cautious sideways gaze and a restrained awkward smile. Mood: observant, introverted, quietly witty.

ai-xuebajuan.webp
Subject: 学霸卷王, a focused young woman with neat tied-back hair, slim geometric glasses, structured dark teal jacket, direct analytical gaze and a confident half-smile. Mood: efficient, competitive, meticulous.

ai-laoshiren.webp
Subject: 老实人, a kind middle-aged man with tidy short hair, practical knit sweater, warm steady eyes and a sincere unguarded smile. Mood: dependable, considerate, grounded.

ai-dushe.webp
Subject: 毒舌, a sharp young woman with a crisp short bob, black jacket with one pink accent, one eyebrow raised and a dry knowing smirk. Mood: incisive, observant, unapologetically witty.

ai-wenyi.webp
Subject: 文艺青年, a reflective young man with softly wavy hair, dark scarf, gentle distant gaze and a faint poetic smile. Mood: sensitive, imaginative, attentive to small details.

ai-huobao.webp
Subject: 活宝乐子人, a charismatic young man with energetic swept hair, coral-accent bomber jacket, bright mischievous eyes, expressive eyebrows and a broad contagious grin. Mood: playful, social, turns awkward moments into jokes.

human-candidate-1.webp
Subject: human avatar option one, a friendly young woman with a short pixie haircut, mustard-yellow collar accent, relaxed open smile and curious eyes. Distinct silhouette from every AI persona.

human-candidate-2.webp
Subject: human avatar option two, a calm young man with short curly hair, forest-green collar accent, thoughtful eyes and a subtle approachable smile. Distinct silhouette from every AI persona.

human-candidate-3.webp
Subject: human avatar option three, an androgynous young adult with a silver buzz cut, violet collar accent, alert eyes and a composed confident expression. Distinct silhouette from every AI persona.

human-candidate-4.webp
Subject: human avatar option four, a confident young woman with a long braid over one shoulder, cobalt collar accent, bright eyes and a playful closed-mouth smile. Distinct silhouette from every AI persona.
```

主 IP 完整 prompt：

```text
semi-realistic portrait avatar, cyberpunk detective party game style, dark teal and pink neon rim light, dark background #0d1117, consistent lighting, bust shot, expressive face, clean vector-like shading.
Use case: stylized-concept.
Asset type: transparent main-IP game character portrait.
Primary request: main IP “活宝乐子人”, the same playful social archetype as the AI avatar: a charismatic young man with energetic swept hair rendered as a clean simplified solid silhouette, coral-accent bomber jacket, bright mischievous eyes, expressive eyebrows and a broad contagious grin, making a playful finger-gun gesture beside his face.
Scene/backdrop: perfectly flat solid #00ff00 chroma-key background for local background removal.
Composition/framing: centered bust shot, square crop, generous padding around every edge, complete shoulders and gesture fully inside canvas.
Lighting/mood: dark teal and pink neon rim light on the character only; playful, welcoming party host energy.
Constraints: exactly one opaque character; background must be one uniform #00ff00 color with no shadows, gradients, texture, reflections, floor plane, glow spill, or lighting variation; crisp simplified silhouette; do not use #00ff00 anywhere in the subject; no cast shadow; no contact shadow; no reflection; no text; no logo; no watermark; no border; no frame.
```

## 透明处理关注点

内置生成端未遵循绿色底要求，直接返回了带原生 alpha 的 RGBA PNG（角落 alpha=0）。按技能要求仍运行了一次官方 `remove_chroma_key.py --auto-key border --soft-matte --transparent-threshold 12 --opaque-threshold 220 --despill`；脚本将透明边缘采样成黑色并误伤黑色服装，视觉检查不合格，因此未采用该结果、未重试、未切换 CLI。最终透明 WebP 由内置生成的原生 alpha 源直接优化得到；透明角落与主体覆盖已验证。

## 提交与自审

- 提交信息：`feat: add reveal settlement audio and portraits`
- 范围：仅 Task 7 组件、App/投票接线、音频、测试、本地资产与本报告；未提前实施 Task 8 完整 CSS。
- 自审：导出在确认前不会创建 Blob URL；Web Audio 任一路径失败均不向调用方抛错；循环音效在阶段切换和销毁时停止；得分显示经过 0–100 夹取；资产均有描述性 alt 文本。
- 关注点：主 IP 采用内置生成端意外提供的原生 alpha，原因与处理已在上节记录。

## 修复轮 1/5（Important）

### RED

- 聚焦命令：`npm run test:run -- src/components/SettlementScreen.test.tsx src/App.test.tsx src/audio/audioEngine.test.ts`。
- 初始结果：3 files failed，7 tests failed。
- 失败分别确认：`AudioEngine.stop(event)` 缺失；AI 请求未播放/停止 `ai:thinking`；投票倒计时进入 vote 即启动；授权意图被误当作保存成功；删除失败仍宣称已删除；名场面卡缺少主 IP；分数只存在于 meter fallback。

### 修复

- App 保存会保留 `StoreResult` 并传至结算；DataManager 仅在 `mode === 'persistent' && ok` 时显示设备保存/删除成功，内存降级与删除失败使用明确提示。
- 音频支持按事件停止；PersonaEngine 调用前播放 `ai:thinking`，完成或失败均在 `finally` 停止；`vote:countdown` 仅在截止前最后 5 秒启动，投票或超时完成立即停止。
- MomentCard 内部固定渲染 `/assets/avatars/main-ip-huobao.webp`，alt 为“活宝乐子人名场面主形象”。
- meter 外使用 `<strong>` 显式渲染 `${score} / 100`。

### 结果

- 聚焦 GREEN：3 files / 16 tests passed。
- 新增覆盖：setItem/removeItem 异常 UI、AI thinking 成功/失败生命周期、投票倒计时启动/停止时序、命名循环停止、名场面本地 IP 与显式分数文本。
- 自审追加 RED/GREEN：持久删除成功后旧“已保存在此设备”提示不得残留；修复后该聚焦文件 6/6 通过。删除失败时保留真实的设备残留状态，并明确提示仅当前页面内存已清除。

## 修复轮 2/5（localStorage getter 失败）

### RED

- 新增真实 App UI 回归：令 `window.localStorage` getter 抛出 `SecurityError`，勾选“允许在此设备保存游戏进度”，再经大厅、介绍、探测、追问、共创、投票与揭晓进入结算。
- 聚焦命令：`npm run test:run -- src/App.test.tsx`。
- 有效 RED：8 passed / 1 failed；失败点为结算页错误显示“本局数据已保存在此设备。”，证明后备内存适配器被误识别为持久存储。

### 修复

- `getSafeBrowserStorage` 同时返回存储适配器与 `persistent` 能力；浏览器 getter 成功为 `true`，抛错创建的 Map 后备适配器为 `false`。
- `createPlayerDataStore` 接受显式持久能力；能力为 `false` 时，即使用户已授权，保存、加载、删除和清空均明确返回 `mode: 'memory'`，且不会碰触后备适配器的伪持久接口。
- 默认能力保持 `true`，正常 localStorage 的 persistent 行为不变；真实 `setItem` / `removeItem` 异常仍沿用已有的 memory/error 降级语义。
- UI 回归继续断言删除后只显示“当前页面内存数据已清除。”，不会声称设备持久数据已删除；仓库层回归覆盖四种操作全部为 memory。

### 验证与自审

- 聚焦：3 files / 28 tests passed（App、SettlementScreen、PlayerDataStore）。
- 全量：13 files / 67 tests passed。
- `npm run typecheck`：通过。
- `npm run build`：通过（51 modules transformed）。
- 自审：能力只在 App 获取浏览器存储时判定一次；注入存储与默认仓库 API 保持向后兼容；未改动资产、样式或 Task 8 范围。
