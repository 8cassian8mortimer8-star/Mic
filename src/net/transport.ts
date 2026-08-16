import type { GameMachineAction, GameSnapshotV1 } from '../game/gameMachine';

/**
 * 6 人实时同步的网络消息协议（docs/3d-redesign/05）。
 * schemaVersion 沿用现有快照版本，用于前后兼容协商。
 */

export interface HelloMessage {
  type: 'hello';
  nickname: string;
  avatarId: string;
  clientVersion: number;
}

export interface ActionMessage {
  type: 'action';
  /** 端侧单调序号，主机据此去重/排序 */
  seq: number;
  action: GameMachineAction;
}

export interface WelcomeMessage {
  type: 'welcome';
  seatId: string;
  schemaVersion: number;
  snapshot: GameSnapshotV1;
}

export interface StateMessage {
  type: 'state';
  /** 主机权威序号 */
  seq: number;
  atMs: number;
  /** 全量快照（兜底/重连/校验不一致时下发） */
  snapshot: GameSnapshotV1;
  /** 状态摘要哈希，客户端校验一致性 */
  checksum: string;
}

export interface RejectMessage {
  type: 'reject';
  seq: number;
  reason: string;
}

export interface PingMessage {
  type: 'ping';
  t: number;
}

export interface PongMessage {
  type: 'pong';
  t: number;
}

export type NetMessage =
  | HelloMessage
  | ActionMessage
  | WelcomeMessage
  | StateMessage
  | RejectMessage
  | PingMessage
  | PongMessage;

/**
 * 传输层抽象：游戏逻辑只面向此接口。
 * 默认 LocalTransport（离线回环）；接真实后端时实现 WebSocketTransport。
 */
export interface Transport {
  /** 本端连接标识。 */
  readonly id: string;
  /** 发送一条消息（端→主机 或 主机→端）。 */
  send(message: NetMessage): void;
  /** 订阅消息，返回取消订阅函数。 */
  subscribe(handler: (message: NetMessage) => void): () => void;
  /** 关闭连接。 */
  close(): void;
}
