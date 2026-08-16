# 《谁是真人》最终修复报告

- 日期：2026-08-16
- 修复基线：`d9023faed7c39a81eacfff7f68e3088763a16d7b`
- 代码修复终点：`ebbe2cba67e86c772112de15473f5f495fa7997c`
- 工作树：`D:\AI coding\mic\.worktrees\whos-real`
- 范围：最终审查列出的 7 组发现；未扩展产品功能，未改固定色板，未增加网络依赖。

## 结果摘要

7 组开放发现均已关闭。应用现在能够恢复未完成对局；PersonaEngine 的真实输出经过异步校验与 0.8–2.2 秒等待后才进入状态机；人格字段实际参与 AI 投票与最佳伪装计算；本地保存改为带授权审计信息的多局信封；删除文案与内存事实一致；reduced-motion 直接展示全部席位；桌面与移动 E2E 实际覆盖刷新恢复和下载 JSON 脱敏。

最终门槛：typecheck 通过，18 个单测文件共 109 个测试通过，生产构建通过，14 个 Playwright 测试（桌面/移动双视口）全部通过。

## 逐项修复

### 1. 恢复接线

完成内容：

- `App` 启动时调用 `loadSession()`，加载状态分为检查中、无存档、兼容存档、错误存档。
- 兼容且未完成的快照显示“继续对局 / 重新开始”。继续操作明确通过 `RESTORE` action 恢复；重新开始按 sessionId 删除旧副本。
- 未知版本和畸形数据进入安全错误界面；用户可清除旧存档后开始新对局，解析失败不抛到 UI。
- 已完成结算不会被当作“未完成对局”再次提示。
- Playwright 在真实 `page.reload()` 后选择继续，并在桌面、移动两个项目中完成整局。
- 自审补充：恢复时校验 pending AI 请求的座位、人格、阶段/用途、上下文边界、投票候选及输出范围，无法安全恢复的快照直接拒绝。

主要文件：

- `src/App.tsx`
- `src/components/RecoveryScreen.tsx`
- `src/data/playerDataStore.ts`
- `src/game/gameMachine.ts`
- `src/App.test.tsx`
- `src/data/playerDataStore.test.ts`
- `src/game/gameMachine.test.ts`
- `e2e/game.spec.ts`

### 2. PersonaEngine 真实驱动

完成内容：

- reducer 不再读取 `personaResponses` 同步生成 AI 消息。
- 状态机新增版本可序列化的 `aiTurns`，显式管理 pending / resolved、请求上下文长度、用途、引擎输出、降级标记和完成时间。
- 用户动作只排队 AI turn；`RESOLVE_AI_RESPONSE` / `RESOLVE_AI_FAILURE` 才能将内容加入消息、写入探测答案或 AI 投票。
- `App` 对每个 pending turn 调用注入的 `PersonaGenerator`，传入稳定的上下文切片、候选人怀疑值和标签，再通过编排层校验输出。
- 文本长度、非空、delay 800–2200ms、suspicionDelta -5 至 5、voteFor 候选白名单均为 fail-closed 校验；异常或拒绝使用安全本地回退并继续对局。
- 实际等待引擎返回的 0.8–2.2 秒 delay 后才派发 resolve action；pending 期间推进按钮禁用、思考音频保持，全部完成后停止。
- 对话视觉文本以 35ms/字呈现；完整文本同时通过隐藏的可访问内容一次性提供给辅助技术，避免逐字 live-region 噪音。reduced-motion 下文字即时完整显示。
- 测试证明：消息在 delay 完成前不存在；完成后使用引擎原始文本；请求上下文包含玩家消息；引擎拒绝和畸形输出均安全继续。

主要文件：

- `src/game/personaOrchestrator.ts`
- `src/game/personaEngine.ts`
- `src/game/gameMachine.ts`
- `src/App.tsx`
- `src/components/DialogueStage.tsx`
- `src/components/ActionPanel.tsx`
- `src/components/ProbeControls.tsx`
- `src/components/ReplyComposer.tsx`
- `src/components/VoteControls.tsx`
- 对应的 `*.test.ts(x)`

### 3. 核心策略

完成内容：

- `Persona` 增加明确的 `baseDisguiseStrength` 与 `voteBias`；每个内容人格均配置 suspicionWeight、humanBias、tagWeights。
- `chooseAiVote` 是确定性纯函数：综合投票人格偏好、候选人怀疑值、候选标签、真人偏好和以 seed/persona/candidate 加盐的扰动。
- PersonaEngine 投票通过同一接口接收结构化 `voteCandidates`，未来替换为 LLM 时无需绕过状态机或策略契约。
- `rankBestDisguisedAi` 综合基础伪装强度、该局回答表现、怀疑值和玩家对目标 AI 的标签修正。
- 状态机在 probe/task 解析时累计 AI 回答表现；结算把目标标签带入排名。
- 纯函数测试证明相同输入确定、不同人格偏好可选择不同嫌疑人；状态机测试固定其余变量，证明 `natural` / `scripted` 可翻转最佳 AI，并使识别项和总分恰好相差 30 分。

主要文件：

- `src/game/types.ts`
- `src/game/content.ts`
- `src/game/scoring.ts`
- `src/game/personaEngine.ts`
- `src/game/gameMachine.ts`
- `src/game/scoring.test.ts`
- `src/game/gameMachine.test.ts`

### 4. 隐私会话

完成内容：

- 持久化格式升级为 `PlayerSessionCollectionV1`，每局使用 `PlayerSessionV1` 信封。
- 信封包含随机 `sessionId`、稳定 gameKey、授权政策版本 `2026-08-16`、`grantedAt`、可选 `withdrawnAt`、`savedAt` 和版本化快照。
- 同一存储键支持多局；`deleteSession(sessionId)` 仅删除一局，`clearAll()` 清除全部；内存模式保持同一语义。
- `withdrawConsent` 写入撤回时间；同一局后续保存降级到内存，不再覆盖持久副本。
- 兼容旧的裸 `GameSnapshotV1`；读取时规范化，下一次同意保存写成集合信封。
- 拒绝授权保持零持久写入；存储不可用时降级到内存。
- 导出仍由固定字段序列化器 fail-closed 生成，不展开新增内部字段；所有允许的玩家文本递归基础脱敏。
- 导出二次确认明确文件可用于后续 AI 训练、基础脱敏局限以及人工检查要求。

主要文件：

- `src/data/playerDataStore.ts`
- `src/data/playerDataStore.test.ts`
- `src/components/DataManager.tsx`
- `src/components/SettlementScreen.test.tsx`
- `e2e/game.spec.ts`

### 5. 删除语义

采用最小且真实的方案：只删除设备保存副本，不清空当前 React 内存中的结算。

- 成功文案固定为：“已删除设备上的保存副本，当前结算仍在内存。”
- 持久删除失败、纯内存、清空全部均有独立且真实的反馈。
- 删除后仍可查看/导出当前内存结算，没有宣称已清除当前页面数据。
- 单元和 E2E 同时验证文案及 localStorage 结果。

主要文件：

- `src/components/DataManager.tsx`
- `src/components/SettlementScreen.test.tsx`
- `e2e/game.spec.ts`

### 6. Reduced motion

完成内容：

- `RevealStage` 检测 `prefers-reduced-motion: reduce`，初次渲染即显示全部 6 席，不创建 800ms 逐席定时器。
- 为保证身份可读而不瞬间卸载，减少动态效果模式显示“进入结算”按钮；用户无需等待即可继续。
- 对话逐字效果在减少动态效果下也即时显示完整文本。
- 单元测试 mock `matchMedia`；Playwright 用 `page.emulateMedia({ reducedMotion: 'reduce' })`，在 500ms 验收窗口内确认 6 张 reveal card 和立即可用的结算按钮。两种视口均通过。

主要文件：

- `src/components/RevealStage.tsx`
- `src/components/RevealStage.test.tsx`
- `src/components/DialogueStage.tsx`
- `src/components/DialogueStage.test.tsx`
- `e2e/game.spec.ts`

### 7. 审查建议与浏览器证据

完成内容：

- 下载 E2E 不再只检查文件名；实际读取下载文件、JSON.parse，并验证 schema、settlement、`[REDACTED]`、原邮箱消失及 `runtime`/`secret` 不存在。
- 刷新恢复、拒绝零持久写、同意保存/查看/导出/删除、reduced-motion、键盘 Tab/Space/Enter、固定 7 色 token 和边界视口均在桌面/移动项目运行。
- 异步按钮使原键盘 E2E 的固定 Tab 次数出现竞态；测试改为先等待控件 enabled，再使用真实键盘操作，未绕过键盘路径。
- 建议性的重复领域契约清理未执行：`src/game/types.ts` 中的旧 profile session 契约仍由 profile 模块使用；在公共接口没有迁移需求时不冒险扩大本修复波。

## TDD RED 证据

所有行为修复均先增加或修改测试，确认失败后实现最小变更。

1. 会话/隐私/删除首轮 RED
   - 命令：`npm.cmd run test:run -- src/data/playerDataStore.test.ts src/App.test.tsx src/components/SettlementScreen.test.tsx`
   - 原始摘要：3 个测试文件，10 个失败；缺失 session 信封/撤回/多局 API、恢复 UI、导出确认和真实删除文案。
   - GREEN：同一聚焦集合 3 文件 / 39 测试通过；随后全量 15 文件 / 93 测试通过。

2. PersonaEngine/策略/reduced-motion 首轮 RED
   - 命令：`npm.cmd run test:run -- src/game/scoring.test.ts src/game/personaEngine.test.ts src/game/personaOrchestrator.test.ts src/game/gameMachine.test.ts src/components/RevealStage.test.tsx`
   - 原始摘要：5 个测试文件失败；5 个断言失败、25 个通过，另有编排模块不存在的 suite failure。失败分别证明 `chooseAiVote` 缺失、标签未影响排名、voteCandidates 未接入、reducer 仍同步写 6 条消息、reduced-motion 仍只显示 1 席。
   - 初步 GREEN：编排、引擎、策略、Reveal 4 文件通过；状态机旧同步断言按新契约迁移后 16/16 通过。

3. 逐字/无障碍 RED
   - 命令：`npm.cmd run test:run -- src/components/DialogueStage.test.tsx`
   - 原始摘要：1 文件 / 2 失败；没有逐字视觉节点，也没有 reduced-motion 即时路径。
   - GREEN：1 文件 / 2 通过。

4. 全量迁移 RED
   - 命令：`npm.cmd run test:run`
   - 原始摘要：PhaseHeader 旧断言 1 失败、102 通过；提交玩家文本后仍有 AI pending，因此倒计时不应提前消失。
   - 修复测试语义后 18 文件 / 105 测试通过。

5. E2E RED
   - 命令：`npm.cmd run test:e2e`
   - 原始摘要：14 项中 12 通过、2 失败；桌面/移动键盘测试在“进入投票”仍 disabled 时开始固定次数 Tab。
   - 聚焦 GREEN：失败测试桌面/移动 2/2 通过；全量随后 14/14 通过。

6. 自审边界 RED
   - 命令：`npm.cmd run test:run -- src/game/gameMachine.test.ts src/App.test.tsx src/game/personaOrchestrator.test.ts`
   - 原始摘要：40 项中 3 失败；pending probe 被 timeout 重复排队、AI 回答后标签 deadline 丢失、畸形 pending seatId 被错误接受。
   - GREEN：同一集合 40/40 通过。

7. 类型边界 RED
   - 命令：`npm.cmd run typecheck`
   - 原始摘要：`gameMachine.ts` 两个 TS18046（关系校验中的 unknown 数组未显式收窄）。
   - GREEN：显式使用已验证的 `Seat[]` / `Message[]` 后 typecheck 退出码 0。

## 最终门槛原始摘要

### Typecheck

命令：`npm.cmd run typecheck`

```text
> whos-real@0.0.0 typecheck
> tsc -b --pretty false

Exit code: 0
```

### Unit

命令：`npm.cmd run test:run`

```text
Test Files  18 passed (18)
Tests       109 passed (109)
Duration    3.71s
Exit code: 0
```

### Build

命令：`npm.cmd run build`

```text
> tsc -b && vite build
✓ 54 modules transformed.
dist/index.html                   0.40 kB │ gzip:  0.29 kB
dist/assets/index-BAFLyrwD.css    7.97 kB │ gzip:  2.44 kB
dist/assets/index-C6qtE7n9.js   260.48 kB │ gzip: 84.19 kB
✓ built in 601ms
Exit code: 0
```

### E2E

命令：`npm.cmd run test:e2e`

```text
Running 14 tests using 4 workers
14 passed (58.5s)
Exit code: 0
```

覆盖项目：`desktop-chromium` 1280×800、`mobile-chromium` 390×844。两项目均通过固定色板、边界视口、真实键盘、拒绝授权整局、同意授权查看/导出/删除、刷新继续整局和 reduced-motion 整局。

### 静态提交检查

```text
git diff --check
Exit code: 0（无空白错误；仅 Windows 工作树 LF→CRLF 提示）

敏感模式扫描
无 sk-/Google key/私钥头匹配
```

## 提交范围

- `8cfa19a fix: restore versioned private game sessions`
  - 7 个文件；恢复接线、版本化多局会话、授权撤回、删除/导出文案及测试。
- `ebbe2cb fix: resolve persona turns asynchronously`
  - 24 个文件；异步 PersonaEngine 状态机、策略、逐字/动效、双视口 E2E 及测试。
- 本报告将作为单独文档提交，不含产品逻辑。

代码修复相对 `d9023fa` 的范围：29 个文件，1730 行新增、271 行删除。没有依赖或锁文件变化，没有网络客户端，没有色板 token 改动。

## 自审

### 正确性

- 状态机是 AI 内容进入游戏的唯一写入点；App 只编排 engine → validation → delay → typed action。
- `canAdvance` 在当前阶段存在 pending 时返回 false；UI 同时禁用推进，避免仅靠 UI 或仅靠 reducer 的单点保护。
- timeout 与 pending 的竞态有确定性测试；恢复的 pending turn 可重新编排，resolved turn 不重复执行。
- 标签改变最佳 AI 与 30 分结果由状态机级测试固定证明。

### 隐私与安全

- 持久化输入和 PersonaEngine 输出均按边界校验；未知/畸形存档 fail closed。
- 导出继续使用字段白名单，不直接 stringify 内部状态；实际下载文件接受 E2E 检查。
- 删除、撤回、清空互不混淆；UI 不再把设备副本删除描述为当前内存清除。

### 可访问性与响应式

- 完整消息对辅助技术立即可用，视觉逐字 span 对辅助技术隐藏。
- reduced-motion 取消逐字和逐席等待，同时保留身份可读时间与显式继续按钮。
- 真实键盘、固定色板、无横向溢出在两个项目通过。

### 维护性

- `PersonaGenerator` 是未来 LLM 的窄接口；验证和等待独立于具体 engine。
- 投票和排名保持纯函数、seed 确定性，便于复现和测试。
- 旧 V1 快照通过可选字段和 canonical persona 规范化兼容；新内部字段不会自动泄漏到导出。

## 开放关注点

- 当前 PersonaEngine 仍是离线、确定性的本地实现；未来 LLM 适配器必须继续实现 `PersonaGenerator`，不可绕过 `resolvePersonaRequest` 校验和状态机 action。
- 基础脱敏只能识别当前正则覆盖的邮箱、手机号、身份证等模式；确认框已明确要求人工检查，这是产品诚实边界而非已消除风险。
- 建议性的重复旧领域契约未在本波迁移，原因是 profile 模块仍直接使用；若后续统一，应单开迁移并保护公共接口。
- Chrome DevTools MCP 在本会话不可用；浏览器运行证据由项目既有 Playwright Chromium 套件完成，桌面/移动、控制台错误收集、下载与媒体模拟均已实际执行。

除此之外无开放阻塞。
