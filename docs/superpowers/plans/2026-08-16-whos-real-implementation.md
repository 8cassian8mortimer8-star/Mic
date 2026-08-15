# 《谁是真人》离线 Demo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建一个无需网络即可完成 6–8 分钟整局、支持本地画像与脱敏数据导出的《谁是真人》响应式 Web Demo。

**Architecture:** React UI 只消费 `GameState` 并派发 `GameAction`，纯函数 reducer 是游戏规则的唯一事实来源。离线人格引擎通过异步接口生成内容；数据仓库、画像和音频各自隔离，使存储或声音失败不会阻断对局。

**Tech Stack:** Vite、React、TypeScript、Vitest、Testing Library、CSS、Web Audio API、localStorage、Playwright。

## Global Constraints

- 桌面优先并兼容 390px 手机宽度，禁止页面级横向滚动。
- 首版完全离线，不依赖 API Key、远程字体、CDN 或网络素材。
- 使用 Art Bible 固定色板：`#0d1117`、`#161b22`、`#e6edf3`、`#8b949e`、`#ff5c7a`、`#4ecdc4`、`#ffc857`。
- 拒绝数据授权必须仍能完成整局；任何数据不得自动上传。
- 持久化结构必须包含 `schemaVersion`；导出前执行手机号、邮箱和身份证格式脱敏。
- 所有主要操作可键盘完成，支持 `prefers-reduced-motion` 和静音。
- 每项逻辑变更遵守测试先行；最终必须通过类型检查、测试、生产构建和浏览器验收。

---

## File Map

- `package.json`, `vite.config.ts`, `tsconfig*.json`, `index.html`：构建、测试与入口配置。
- `src/game/types.ts`：领域类型和公共接口。
- `src/game/content.ts`：人格、探针、任务和快捷话术内容。
- `src/game/personaEngine.ts`：带种子的离线异步人格生成器。
- `src/game/scoring.ts`：怀疑值、伪装表现和总分计算。
- `src/game/gameMachine.ts`：状态初始化、合法动作和阶段流转。
- `src/data/privacy.ts`：文本脱敏与导出结构。
- `src/data/playerDataStore.ts`：授权、保存、恢复、删除和导出。
- `src/profile/profileEngine.ts`：娱乐性玩家画像。
- `src/audio/audioEngine.ts`：可降级的 Web Audio 合成音效。
- `src/components/*`：授权页、座位区、对话区、行动面板、揭晓与结算。
- `src/App.tsx`, `src/styles.css`：应用编排、响应式视觉与动画。
- `src/**/*.test.ts(x)`：单元与组件测试。
- `e2e/game.spec.ts`：完整对局与响应式浏览器验收。
- `public/assets/avatars/*`：同画风离线头像与主 IP 资产。
- `README.md`：运行、构建、数据和未来 LLM 接口说明。

### Task 1: Scaffold and Domain Contracts

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `tsconfig.app.json`, `index.html`
- Create: `src/main.tsx`, `src/App.tsx`, `src/game/types.ts`
- Test: `src/game/types.test.ts`

**Interfaces:**
- Produces: `Phase`, `Seat`, `Message`, `GameState`, `GameAction`, `Persona`, `Probe`, `Task`, `PlayerSessionV1`.

- [ ] **Step 1: Initialize project metadata and dependencies**

Use scripts `dev`, `build`, `typecheck`, `test`, `test:run`, and `test:e2e`. Runtime dependencies are `react` and `react-dom`; dev dependencies are Vite, TypeScript, Vitest, Testing Library, jsdom, Playwright, and React type packages.

- [ ] **Step 2: Write the failing domain invariant test**

```ts
import { describe, expect, it } from 'vitest';
import { PHASES } from './types';

describe('domain contracts', () => {
  it('defines the eight ordered phases', () => {
    expect(PHASES).toEqual(['lobby','intro','question1','question2','task','vote','reveal','settlement']);
  });
});
```

- [ ] **Step 3: Run the test and observe the missing module failure**

Run: `npm run test:run -- src/game/types.test.ts`
Expected: FAIL because `./types` or `PHASES` does not exist.

- [ ] **Step 4: Define exact domain contracts and minimal React entry**

Define `PHASES` as the tuple above; `GameState` includes `schemaVersion: 1`, `phase`, six seats, messages, tags, votes, score, random seed, timing data, consent state, and optional result. Define actions for setup, submit, select probe/target/tag, advance, vote, reveal, reset, and restore.

- [ ] **Step 5: Install, test, type-check, and build**

Run: `npm install`
Run: `npm run test:run -- src/game/types.test.ts`
Run: `npm run typecheck`
Run: `npm run build`
Expected: all commands exit 0.

- [ ] **Step 6: Initialize Git and commit the working scaffold**

Run: `git init`, then `git add package.json package-lock.json vite.config.ts tsconfig*.json index.html src` and `git commit -m "chore: scaffold whos-real web game"`.

### Task 2: Content Library and Seeded Persona Engine

**Files:**
- Create: `src/game/content.ts`, `src/game/random.ts`, `src/game/personaEngine.ts`
- Test: `src/game/content.test.ts`, `src/game/personaEngine.test.ts`

**Interfaces:**
- Consumes: `Persona`, `Probe`, `Task`, `Message` from `types.ts`.
- Produces: `personas`, `probes`, `tasks`, `quickReplies`, `createSeededRandom(seed)`, and `PersonaEngine.generate(request): Promise<PersonaOutput>`.

- [ ] **Step 1: Write failing content-count and deterministic-output tests**

```ts
expect(personas).toHaveLength(6);
expect(probes.length).toBeGreaterThanOrEqual(20);
expect(tasks.length).toBeGreaterThanOrEqual(10);
const a = await engine.generate({ personaId: 'ai_huobao', phase: 'intro', seed: 42, context: [] });
const b = await engine.generate({ personaId: 'ai_huobao', phase: 'intro', seed: 42, context: [] });
expect(a).toEqual(b);
```

- [ ] **Step 2: Run focused tests and confirm missing exports**

Run: `npm run test:run -- src/game/content.test.ts src/game/personaEngine.test.ts`
Expected: FAIL for missing modules.

- [ ] **Step 3: Implement the minimum complete content library**

Add exactly six named personas from the spec, at least 20 probes across levels 1–3, at least 10 tasks, player quick replies, and multiple response variants per persona for intro, probe, question, task, and vote reason.

- [ ] **Step 4: Implement deterministic asynchronous generation**

Use a small seeded PRNG and select variants by seed plus persona/phase salt. Return `{ text, delayMs, suspicionDelta?, voteFor? }`; clamp delay to 800–2200ms. Reject unknown persona IDs with a safe fallback output rather than throwing.

- [ ] **Step 5: Verify content and engine**

Run: `npm run test:run -- src/game/content.test.ts src/game/personaEngine.test.ts`
Expected: PASS, including a test proving seeds 42 and 43 do not produce an identical full sequence.

- [ ] **Step 6: Commit the content slice**

Run: `git add src/game && git commit -m "feat: add offline persona content engine"`.

### Task 3: Scoring, Suspicion, and Player Profile

**Files:**
- Create: `src/game/scoring.ts`, `src/profile/profileEngine.ts`
- Test: `src/game/scoring.test.ts`, `src/profile/profileEngine.test.ts`

**Interfaces:**
- Produces: `scoreSuspicion(input): number`, `calculateScore(input): ScoreBreakdown`, `rankBestDisguisedAi(input): string`, `buildPlayerProfile(session): PlayerProfile`.

- [ ] **Step 1: Write failing boundary tests**

```ts
expect(calculateScore({ aiVotesForHuman: 0, guessedBestAi: true, completed: true, naturalness: 10 }).total).toBe(100);
expect(calculateScore({ aiVotesForHuman: 5, guessedBestAi: false, completed: false, naturalness: 0 }).total).toBe(0);
expect(scoreSuspicion({ responseMs: 3500, text: '我昨晚煮面还把蛋煎糊了' })).toBeLessThan(0);
```

- [ ] **Step 2: Run focused tests and confirm failure**

Run: `npm run test:run -- src/game/scoring.test.ts src/profile/profileEngine.test.ts`
Expected: FAIL for missing functions.

- [ ] **Step 3: Implement pure scoring functions**

Calculate hiding as `max(0, 50 - aiVotesForHuman * 10)`, identification as 30 or 0, completion as 10 or 0, and clamp naturalness to 0–10. Keep suspicion weights explicit constants and return a reason list for UI explanation.

- [ ] **Step 4: Implement non-diagnostic profile metrics**

Return decision speed, concrete-expression score, suspicion tendency, tag revision count, and AI recognition performance with display labels and a fixed entertainment-only disclaimer.

- [ ] **Step 5: Verify pure logic and commit**

Run: `npm run test:run -- src/game/scoring.test.ts src/profile/profileEngine.test.ts`
Expected: PASS with total always within 0–100.
Run: `git add src/game/scoring* src/profile && git commit -m "feat: add scoring and player profile"`.

### Task 4: Game State Machine and Recovery Snapshot

**Files:**
- Create: `src/game/gameMachine.ts`, `src/game/gameMachine.test.ts`

**Interfaces:**
- Consumes: domain contracts, content IDs, scoring functions.
- Produces: `createGame(config): GameState`, `gameReducer(state, action): GameState`, `canAdvance(state): boolean`, `toSnapshot(state): GameSnapshotV1`.

- [ ] **Step 1: Write failing phase-flow and illegal-action tests**

```ts
let state = createGame({ nickname: '侦探K', avatarId: 'human_1', consent: false, seed: 7 });
expect(state.seats).toHaveLength(6);
expect(state.seats.filter(s => s.isHuman)).toHaveLength(1);
expect(() => gameReducer(state, { type: 'CAST_VOTE', seatId: 2 })).toThrow(/vote phase/i);
```

- [ ] **Step 2: Run test and verify RED**

Run: `npm run test:run -- src/game/gameMachine.test.ts`
Expected: FAIL because state-machine exports do not exist.

- [ ] **Step 3: Implement lobby through task transitions**

Implement setup, intro submission, probe draw/target/answer/tag, AI question/player response, task submission, and deterministic AI content attachment. Each accepted action appends an event timestamp relative to `startedAt`.

- [ ] **Step 4: Implement vote, reveal, settlement, and reset**

Generate five AI votes from suspicion plus seeded jitter, compute best-disguised AI and score, then attach the profile-ready result. Reject phase-incompatible actions without mutating state.

- [ ] **Step 5: Add timeout and snapshot tests**

Test that timeouts select a quick reply or neutral default, and that `toSnapshot` followed by restore preserves phase, seats, seed, messages, and actions without preserving live timer handles.

- [ ] **Step 6: Verify full state machine and commit**

Run: `npm run test:run -- src/game/gameMachine.test.ts`
Expected: PASS for all eight phases and illegal actions.
Run: `git add src/game/gameMachine* && git commit -m "feat: implement complete game state machine"`.

### Task 5: Privacy, Persistence, and Export

**Files:**
- Create: `src/data/privacy.ts`, `src/data/playerDataStore.ts`
- Test: `src/data/privacy.test.ts`, `src/data/playerDataStore.test.ts`

**Interfaces:**
- Produces: `redactPersonalData(text): string`, `createPlayerDataStore(storage): PlayerDataStore`, `exportSession(session): string`.

- [ ] **Step 1: Write failing redaction tests**

```ts
expect(redactPersonalData('联系 13812345678 或 me@example.com')).toBe('联系 [REDACTED] 或 [REDACTED]');
expect(redactPersonalData('身份证 11010519491231002X')).toBe('身份证 [REDACTED]');
```

- [ ] **Step 2: Write failing consent and storage tests**

Assert that `saveSession` performs no write when consent is false, writes `schemaVersion: 1` when true, returns a recoverable in-progress session, and supports `deleteSession` plus `clearAll`.

- [ ] **Step 3: Run focused tests and verify RED**

Run: `npm run test:run -- src/data/privacy.test.ts src/data/playerDataStore.test.ts`
Expected: FAIL for missing modules.

- [ ] **Step 4: Implement redaction and versioned repository**

Use explicit regular expressions for mainland mobile numbers, common email addresses, and 18-character identity-card patterns. Wrap every storage call in `try/catch`, return `{ ok, mode: 'persistent' | 'memory', error? }`, and fall back to an in-memory map.

- [ ] **Step 5: Implement inspect/delete/export behavior**

Export only the documented session fields, redact every player-authored text field recursively, include `exportedAt`, `schemaVersion`, and a field dictionary, and never initiate network requests.

- [ ] **Step 6: Verify and commit**

Run: `npm run test:run -- src/data/privacy.test.ts src/data/playerDataStore.test.ts`
Expected: PASS including simulated quota/security errors.
Run: `git add src/data && git commit -m "feat: add consented local game data export"`.

### Task 6: Playable React Vertical Slice

**Files:**
- Create: `src/components/ConsentScreen.tsx`, `LobbyScreen.tsx`, `SeatLab.tsx`, `DialogueStage.tsx`, `ActionPanel.tsx`, `PhaseHeader.tsx`
- Modify: `src/App.tsx`
- Test: `src/App.test.tsx`, `src/components/ConsentScreen.test.tsx`

**Interfaces:**
- Consumes: `gameReducer`, `PersonaEngine`, `PlayerDataStore`.
- Produces: a keyboard-operable UI from consent through vote.

- [ ] **Step 1: Write failing interaction tests**

Render `App`, assert consent is unchecked, decline and start a game, enter a nickname, submit an intro with a quick reply, draw/select a probe, select a target, and verify the phase header changes without a storage write.

- [ ] **Step 2: Run component tests and verify RED**

Run: `npm run test:run -- src/App.test.tsx src/components/ConsentScreen.test.tsx`
Expected: FAIL because UI components do not exist.

- [ ] **Step 3: Implement consent, lobby, and persistent app shell**

Use semantic form controls and explicit labels. Keep the six-seat lab, dialogue stage, and action panel mounted across game phases to avoid layout jumps.

- [ ] **Step 4: Implement intro, probe, question, task, and vote controls**

Every free-text step provides 2–3 quick replies, an 80-character counter, submit disabled only when neither text nor quick reply exists, and a visible timeout/default explanation. Use `aria-live="polite"` for AI status and new dialogue.

- [ ] **Step 5: Verify component slice and commit**

Run: `npm run test:run -- src/App.test.tsx src/components/ConsentScreen.test.tsx`
Expected: PASS for consent refusal and the full pre-reveal flow.
Run: `git add src/App.tsx src/components && git commit -m "feat: add playable game interface"`.

### Task 7: Reveal, Settlement, Data Controls, Audio, and Visual Assets

**Files:**
- Create: `src/components/RevealStage.tsx`, `SettlementScreen.tsx`, `DataManager.tsx`, `MomentCard.tsx`
- Create: `src/audio/audioEngine.ts`, `src/audio/audioEngine.test.ts`
- Create: `public/assets/avatars/*.webp`
- Modify: `src/App.tsx`
- Test: `src/components/SettlementScreen.test.tsx`

**Interfaces:**
- Produces: reveal-to-settlement flow, `AudioEngine.play(event)`, visible data inspect/delete/export controls.

- [ ] **Step 1: Write failing reveal and data-control tests**

Assert that reveal can be skipped, settlement renders a 0–100 score and entertainment disclaimer, consented sessions expose inspect/delete/export, and non-consented sessions do not claim data was saved.

- [ ] **Step 2: Write a failing audio degradation test**

Inject an `AudioContext` constructor that throws and assert `createAudioEngine().play('vote:cast')` resolves without throwing and reports disabled state.

- [ ] **Step 3: Run tests and verify RED**

Run: `npm run test:run -- src/components/SettlementScreen.test.tsx src/audio/audioEngine.test.ts`
Expected: FAIL for missing components and engine.

- [ ] **Step 4: Implement reveal, settlement, moment card, and data controls**

Reveal seats sequentially with a skip button; render score breakdown, AI vote map, player profile, best-disguised AI, and a deterministic quote card. Export through a `Blob` download only after a second confirmation dialog.

- [ ] **Step 5: Implement synthesized audio with mute**

Map `seat:occupied`, `ai:thinking`, `bubble:show`, `probe:draw`, `tag:placed`, `vote:cast`, `vote:countdown`, `reveal:identity`, `momentcard:generated`, and `settlement:result` to short oscillator/gain envelopes. Lazily initialize after user input and stop loops on phase exit.

- [ ] **Step 6: Generate and integrate consistent offline portraits**

Use the approved Art Bible prompt prefix to generate six square AI portraits, four human-avatar options, and one transparent main-IP portrait. Save optimized local WebP files with descriptive names and alt text; do not load remote URLs at runtime.

- [ ] **Step 7: Verify tests and asset locality, then commit**

Run: `npm run test:run -- src/components/SettlementScreen.test.tsx src/audio/audioEngine.test.ts`
Run: `rg "https?://" src public index.html`
Expected: tests PASS and no runtime remote asset references.
Run: `git add src public && git commit -m "feat: add reveal settlement audio and portraits"`.

### Task 8: Responsive Art Direction and Accessibility

**Files:**
- Create: `src/styles.css`
- Modify: all component files only where class names or ARIA attributes are needed
- Test: `src/accessibility.test.tsx`

**Interfaces:**
- Produces: desktop three-column stage, 390px mobile single-column layout, reduced-motion and visible-focus behavior.

- [ ] **Step 1: Write failing accessibility assertions**

Use Testing Library to assert every textbox has a label, the mute control has an accessible name and pressed state, dialogs have titles, and all main phase actions are reachable as buttons.

- [ ] **Step 2: Run the test and verify RED**

Run: `npm run test:run -- src/accessibility.test.tsx`
Expected: FAIL on missing labels or state attributes.

- [ ] **Step 3: Implement fixed design tokens and desktop composition**

Define the seven required colors as CSS variables, use a three-column grid with minimum center width, consistent 12px panels, neon focus rings, tabular timers, scanning states, and card-flip/reveal effects.

- [ ] **Step 4: Implement mobile and reduced-motion rules**

At `max-width: 760px`, switch to one column, horizontal seat list, vertical dialogue, and sticky bottom action panel. At `prefers-reduced-motion: reduce`, disable transitions, transforms, particles, and typewriter delays while preserving final state.

- [ ] **Step 5: Verify accessibility and commit**

Run: `npm run test:run -- src/accessibility.test.tsx`
Expected: PASS.
Run: `git add src && git commit -m "feat: apply responsive cyber detective interface"`.

### Task 9: End-to-End Verification and Documentation

**Files:**
- Create: `playwright.config.ts`, `e2e/game.spec.ts`, `README.md`
- Modify: implementation files only for defects reproduced by verification

**Interfaces:**
- Consumes: the complete application.
- Produces: verified production build and operator documentation.

- [ ] **Step 1: Write the failing end-to-end scenario**

The Playwright test must decline data consent, start a game, complete all player actions with quick replies, skip reveal, reach settlement, and assert a numeric score. A second scenario grants consent, completes a game, opens data manager, verifies a saved session, triggers export, and deletes it.

- [ ] **Step 2: Add responsive and console checks**

Run both scenarios at 1280×800 and 390×844. Fail on uncaught page errors, console errors, or `document.documentElement.scrollWidth > window.innerWidth`.

- [ ] **Step 3: Run the E2E suite and fix only reproduced defects**

Run: `npm run build`
Run: `npm run test:e2e`
Expected: initial run may fail on integration defects; record each failure, fix its root cause, and rerun until both viewports pass.

- [ ] **Step 4: Write operational documentation**

Document Node requirements, `npm install`, `npm run dev`, `npm run test:run`, `npm run test:e2e`, `npm run build`, local data fields, consent behavior, deletion/export, offline guarantees, and the `PersonaEngine` boundary for future LLM integration.

- [ ] **Step 5: Run the full release gate**

Run: `npm run typecheck`
Run: `npm run test:run`
Run: `npm run build`
Run: `npm run test:e2e`
Expected: every command exits 0; tests show zero failures; browser logs contain no application errors.

- [ ] **Step 6: Review and simplify before final commit**

Review the diff for rule duplication, oversized components, accessibility regressions, accidental remote requests, and collection beyond the approved fields. Simplify only where behavior and tests remain unchanged.

- [ ] **Step 7: Commit the verified product**

Run: `git add README.md playwright.config.ts e2e src package*.json public && git commit -m "test: verify complete offline whos-real demo"`.

