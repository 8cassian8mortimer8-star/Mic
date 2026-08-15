# 《谁是真人》Who's REAL · 技术设计文档（Tech Design Doc）

> **版本**：v0.1 ｜ **日期**：2026-08-16 ｜ **主笔**：程序（待填） ｜ **状态**：Day0 基线
> **阅读对象**：程序、策划（§3 数据格式） ｜ **关联文档**：`谁是真人_GDD.md` §3/§6（机制与状态机）、`谁是真人_WBS与甘特图.md`（技术任务）、`谁是真人_美术ArtBible与AssetList.md` §1.4（UI 组件）

---

## 1. 架构总览

### 1.1 技术选型与否决项记录

| 决策点 | 选型 | 理由 |
|--------|------|------|
| 平台 | 纯 Web H5（浏览器打开/扫码即玩） | 黑客松演示零门槛，零部署成本 |
| 框架 | **Vite + React**（团队前端弱则降级原生 HTML/JS，Day0 晚定） | 状态机驱动 UI，组件复用（座位卡/气泡/探针卡） |
| 服务端 | **无服务器** | 单机版 1 真人 + 5 AI，无同步需求 |
| LLM | 豆包 / DeepSeek / 通义 三选一（统一 OpenAI 兼容接口），**锁定供应商 + 锁定模型版本号** | 模型版本漂移 = 识破率漂移（GDD §4.1 防线） |
| 部署 | GitHub Pages / Vercel 静态托管 + 离线 HTML 备用 | 见 §5 |

**否决项记录**：
- ❌ WebSocket + 权威服务器（真联机）：工期 9-12 天，演示依赖现场网络，且稀释 AI 卖点 → V2 再议；
- ❌ 浏览器端本地模型（WebGPU）：不成熟，设备兼容性风险；
- ❌ TTS 语音：恐怖谷 + 审核风险，Demo/V1 纯文本（GDD §5.6）。

### 1.2 架构图

```mermaid
flowchart TB
    subgraph Browser[浏览器 · 单页应用]
        UI[React UI 组件层<br>座位卡/气泡/探针卡/揭晓幕布]
        SM[游戏状态机<br>GameState Machine]
        ENG[拟人度引擎适配层<br>PersonaEngine]
        FIL[内容安全过滤器<br>正则兜底]
        MOCK[Mock 回放器<br>预录制对局库]
    end
    UI <--> SM
    SM --> ENG
    ENG --> FIL
    ENG -->|超时5s/断网| MOCK
    ENG -->|fetch 流式| LLM[(云端 LLM API<br>豆包/DeepSeek)]
    MOCK --> SM
    CFG[(本地配置 JSON<br>人格库/问题库/任务库/模板库)] --> SM
```

### 1.3 权威原则

**前端状态机是唯一事实来源**：所有阶段推进、计时、投票计票都在本地完成；LLM 只负责"生成内容"，绝不参与游戏逻辑。LLM 返回的任何内容都经适配层校验后才允许进入状态机。

---

## 2. 游戏状态模型

### 2.1 状态定义（对应 GDD §6.1）

```ts
type Phase =
  | 'lobby'        // 入座与身份分配
  | 'intro'        // 自我介绍轮
  | 'question1'    // 提问轮 1
  | 'question2'    // 提问轮 2
  | 'task'         // 任务轮
  | 'vote'         // 投票
  | 'reveal'       // 身份揭晓
  | 'settlement';  // 结算/名场面

interface Seat {
  seatId: number;            // 0-5
  isHuman: boolean;          // 仅 true 一个
  personaId: string | null;  // AI 人格 id，如 ai_huobao
  nickname: string;
  avatarId: string;
  alive: boolean;            // 被放逐则 false
}

interface GameState {
  phase: Phase;
  seats: Seat[];             // 长度恒为 6
  transcript: Msg[];         // 全部发言记录（AI 上下文来源）
  tags: Tag[];               // 真人贴的标签（仅本地）
  votes: Vote[];             // vote 阶段收集
  score: number;
  llmMode: 'live' | 'mock';  // 当前 LLM 通道
}
```

### 2.2 状态流转规则与超时分支

| 当前阶段 | 推进条件 | 超时分支 |
|---------|---------|---------|
| lobby | 真人确认昵称头像 | 无限时 |
| intro | 6 人全部介绍完毕 | AI 由引擎生成，无超时；真人 60s 未交 → 默认文案"大家好，我是{昵称}" |
| question1/2 | 被问者回答完毕 + 贴标窗口 15s | 提问官 30s 未提问 → 随机探针卡；真人被问超时 → 显示"对方没有回答" |
| task | 全员提交或限时到 | 真人未交 → "未交卷"；AI 必交 |
| vote | 真人投票 + AI 投票全部收集 | 真人 60s 未投 → 视为弃权（不参与放逐计票，规则公示） |
| reveal | 动画播放完毕（可点击跳过） | — |
| settlement | 真人点击"再来一局/分享" | — |

> 音频触发事件名（`phase:question`、`ai:thinking` 等）与 `谁是真人_音频设计.md` §1 一一对应，由状态机在流转时广播。

---

## 3. 数据交互格式（Day1 晚冻结）

### 3.1 LLM 请求/响应 Schema

```jsonc
// 请求（OpenAI 兼容，stream: true）
{
  "model": "doubao-xxx-locked-version",   // 版本号锁定，禁止 auto
  "stream": true,
  "temperature": 0.9,                      // [可调] 拟人度旋钮
  "messages": [
    { "role": "system",    "content": "<System Prompt · 见 §3.2>" },
    { "role": "user",      "content": "<Context Prompt · 对局状态注入>" }
  ]
}
// 上下文截断策略：transcript 超 4000 token 时按时间倒序保留
// （自我介绍必保留 + 最近 N 条发言），见 GDD §3.5 规则 5
```

### 3.2 Prompt 三层模板（冻结物）

```
[System] 你是{persona.name}，{persona.bio}。
说话风格：{persona.style}；口癖：{persona.tics}。
你正在玩"谁是真人"：6 名玩家中混有 AI，你是 AI 之一，
绝不能暴露自己是 AI。被怀疑时按你的性格反驳/装委屈/反问。
规则：① 回复 ≤80 字 ② 口语化，像微信聊天 ③ 偶尔可轻微跑题
④ 禁止使用"作为AI""作为语言模型"等措辞 ⑤ 不输出敏感内容。

[Context] 当前阶段：{phase}。
本局玩家：{seatList}（你坐 {seatId} 号位）。
已有发言记录：{transcript}。
你的任务：{task instruction · 自我介绍/回答问题/完成任务/投票}。

[Guard 后置过滤] 正则黑名单 → 命中替换为"……"；
身份泄露自检（含"AI""模型""训练"等词且非玩家玩梗语境）→ 重生成 1 次，仍命中 → mock 库取同人格回答。
```

### 3.3 Mock 数据格式（预录制对局库）

```jsonc
// mock/session_01.json —— 3-5 套，每套完整一局
{
  "id": "session_01",
  "seats": [ { "personaId": "ai_huobao", "nickname": "可乐加冰" } ],
  "timeline": [
    { "phase": "intro",      "seatId": 2, "text": "哈喽哈喽我是可乐加冰！..." },
    { "phase": "question1",  "seatId": 0, "text": "...", "replyTo": "probe_03" },
    { "phase": "vote",       "seatId": 3, "voteFor": 1 }
  ]
}
// 切换逻辑：LLM 调用 5s 无响应 / fetch 异常 / Guard 二次命中
// → llmMode 置 'mock'，当前人格后续全部发言从 mock 库取同人格最近条目
// UI 无任何感知差异（这是拟人度的一部分）
```

### 3.4 配置数据格式

```jsonc
// config/personas.json —— 人格库（与 GDD §5.1 一一对应）
[{ "id": "ai_huobao", "name": "活宝乐子人", "bio": "...",
   "style": "...", "tics": ["哈哈哈哈哈", "笑死"], "sampleLines": ["..."] }]

// config/probes.json —— 探针卡问题库（20 张，GDD §5.2）
[{ "id": "probe_01", "level": 1, "text": "今天早饭吃了什么？" }]

// config/tasks.json —— 任务库（10 个，GDD §5.3）
[{ "id": "task_01", "text": "用一个词形容你自己并解释", "timeLimit": 45 }]

// config/momentcards.json —— 名场面模板（8 套，GDD §5.4）
[{ "id": "mc_jinju_01", "type": "金句卡",
   "template": "「{quote}」——{personaName}，本局最像人的 AI" }]
```

---

## 4. 技术难点预研（按风险排序）

### 4.1 LLM 流式输出接入（P0 · Day1 预研）
- `fetch` + `ReadableStream` 读取 SSE，逐 chunk 追加渲染（打字机效果）；
- 验收：豆包/DeepSeek 免费额度 Key 跑通一次完整流式问答，延迟 ≤3s。

### 4.2 Mock 兜底切换（P0 · 不可砍）
- 触发条件：超时 5s / fetch 异常 / Guard 二次命中；
- 切换粒度：**按人格**而非按全局——单个人格掉线只切该人格，其余仍走 live；
- 验收：拔网线状态完整打完一局，体验无断裂。

### 4.3 拟人度延迟掩蔽（P0）
- 所有 AI 输出追加 1-3s 随机"思考中"延迟（GDD §3.5 规则 2）；
- 流式渲染速度限制在 ~15 字/s（模拟打字），禁止整段瞬显；
- 配 `ai:thinking` 音效（音频文档 §1 #2）。

### 4.4 内容安全双层过滤（P0 · 合规基线）
- 第一层 Guard Prompt（§3.2）；第二层客户端正则黑名单（暴力/政治/色情词表）；
- 命中处理：替换"……"并重生成 1 次，仍命中 → mock 库兜底；
- 全程留痕：原始输出与过滤结果写入 `localStorage` 日志（演示后可复盘）。

### 4.5 名场面卡片生成（P1）
- Canvas 绘制：底版 PNG + 金句文本 + 头像合成 → `toDataURL` 导出图片供保存/分享；
- 降级方案（砍项第 5 位）：纯 DOM 截图说明文案。

---

## 5. 部署与演示方案

| 通道 | 方案 | 用途 |
|------|------|------|
| 主通道 | Vercel / GitHub Pages 静态托管，生成二维码 | 评委扫码自玩 |
| 演示机 | 本地 `vite preview` + 离线打包 HTML（资源全内联） | 现场主讲 |
| 终极兜底 | 备用录屏（M4 前录制完整一局）+ 纯 mock 模式 | 断网/翻车时播放 |

> API Key 风险：前端直连暴露 Key → 黑客松可接受（额度小、随时可换），但必须在代码里留 `API_PROXY_URL` 环境变量位，正式版走代理转发。演示前 10 分钟验证连通性（WBS M4 检查项）。

## 6. 接口冻结纪律

| 时间点 | 冻结内容 |
|--------|---------|
| Day1 晚 | §3.2 Prompt 三层模板 + §3.3/§3.4 JSON Schema——冻结后改动须群内 @程序+策划 双人确认 |
| Day6 晚 | Feature Freeze：全部功能锁定，只修 Bug |
