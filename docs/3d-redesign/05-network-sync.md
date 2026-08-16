# 05 · 网络同步关键逻辑

目标：把现有**单机确定性状态机**扩展为 **6 人实时同步**，同时**不破坏离线保证**。做法是引入「传输层抽象」——游戏逻辑只面对一个 `Transport` 接口，默认用**本地回环实现**（单机/AI 填充），接入真实后端时只替换实现，不动状态机。

## 同步模型：权威主机（Authoritative Host）

社交推理是**回合制、低频、强一致性**场景，不适合帧同步/状态插值。采用**权威主机模型**：

```
        ┌────────── 权威主机 (Host) ──────────┐
        │  唯一运行 gameReducer 的地方          │
        │  校验动作合法性 → 推进状态 → 广播      │
        └──────▲──────────────────────┬───────┘
       action(intent)            state patch/snapshot
        ┌──────┴──────┐          ┌───▼────┐
        │  Client A    │  ……      │ Client F│
        │ 只发意图、渲染│          │ 只渲染  │
        └─────────────┘          └────────┘
```

- **主机**：权威，唯一执行 `gameReducer`；收到各端动作意图后校验、排序、应用，再广播结果。
- **客户端**：不本地推进游戏逻辑，只**发送动作意图**、**接收状态**并渲染（含 3D 场景）。
- AI 席位：不足 6 人时由主机用本地 `PersonaEngine` 填充，与现有单机一致。

## 传输抽象（`src/net/transport.ts`）

```ts
export interface Transport {
  readonly id: string;                       // 本端连接标识
  send(message: NetMessage): void;           // 发送（主机→端 或 端→主机）
  subscribe(handler: (m: NetMessage) => void): () => void; // 订阅
  close(): void;
}
```

- `LocalTransport`：进程内回环，单机/测试用，**默认**，零网络。
- `WebSocketTransport`（预留接口/适配点）：接真实房间服务时实现同一接口。
- 这与 `PersonaEngine` 的「异步边界、未来可换 LLM」是同一设计哲学。

## 消息协议（`NetMessage`，带版本）

| 方向 | 类型 | 载荷 | 说明 |
| --- | --- | --- | --- |
| 端→主机 | `hello` | `{ nickname, avatarId, clientVersion }` | 加入房间/认领席位 |
| 端→主机 | `action` | `{ seq, action: GameMachineAction }` | 玩家操作意图（提交/投票/推进） |
| 主机→端 | `welcome` | `{ seatId, schemaVersion, snapshot }` | 分配席位 + 全量快照 |
| 主机→端 | `state` | `{ seq, patch \| snapshot, atMs }` | 权威状态增量/全量 |
| 主机→端 | `reject` | `{ seq, reason }` | 动作非法被拒 |
| 双向 | `ping/pong` | `{ t }` | 心跳与延迟测量 |

- `schemaVersion` 沿用现有快照版本（当前 1），前后兼容靠版本协商。
- `seq` 单调递增（主机侧权威序号），客户端据此丢弃乱序/重复。

## 关键逻辑点

1. **动作合法性在主机判定**：客户端不预判结果，仅乐观渲染自己的输入回显；非法动作由主机 `reject` 并回滚回显。
2. **状态分发用「补丁优先、快照兜底」**：常态广播增量 patch（动作结果）；新加入/掉队/校验不一致时下发全量 `snapshot`。
3. **一致性校验**：每条 `state` 带状态哈希（如 seats+phase+score 摘要），客户端校验不符即请求全量快照。
4. **断线与重连**：心跳超时判离线；重连后走 `hello`→`welcome` 重新拿快照，席位在宽限期内保留。
5. **确定性回放**：主机记录动作日志（`MachineEvent`），可用于复盘/观战/反作弊校验。
6. **离线兜底**：无网络时退回 `LocalTransport`，行为与现有单机完全一致。

## 隐私边界

沿用 README 的隐私立场：默认不联网；接入真实后端前需单独完成授权、字段最小化、留存策略与内容安全设计（见 README「PersonaEngine 与未来 LLM 边界」）。
