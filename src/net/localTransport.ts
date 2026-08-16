import type { NetMessage, Transport } from './transport';

/**
 * 进程内回环传输：单机/测试用，零网络，保住离线保证。
 * 两个端点（主机/客户端）通过共享 Hub 互发，消息同步、按序投递。
 */
export class LocalHub {
  private readonly handlers = new Map<string, Set<(message: NetMessage) => void>>();

  register(id: string, handler: (message: NetMessage) => void): () => void {
    let set = this.handlers.get(id);
    if (!set) {
      set = new Set();
      this.handlers.set(id, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
      if (set && set.size === 0) this.handlers.delete(id);
    };
  }

  /** 把消息投递给「除 senderId 外」的所有端点（广播）。 */
  broadcast(senderId: string, message: NetMessage): void {
    for (const [id, set] of this.handlers) {
      if (id === senderId) continue;
      for (const handler of set) handler(message);
    }
  }

  /** 点对点投递。 */
  deliver(targetId: string, message: NetMessage): void {
    const set = this.handlers.get(targetId);
    if (!set) return;
    for (const handler of set) handler(message);
  }

  endpointCount(): number {
    return this.handlers.size;
  }
}

export class LocalTransport implements Transport {
  private closed = false;
  private unsubscribe?: () => void;

  constructor(
    public readonly id: string,
    private readonly hub: LocalHub,
  ) {}

  send(message: NetMessage): void {
    if (this.closed) throw new Error('LocalTransport is closed');
    this.hub.broadcast(this.id, message);
  }

  subscribe(handler: (message: NetMessage) => void): () => void {
    if (this.closed) throw new Error('LocalTransport is closed');
    this.unsubscribe = this.hub.register(this.id, handler);
    return this.unsubscribe;
  }

  close(): void {
    this.closed = true;
    this.unsubscribe?.();
  }
}

/** 便捷工厂：创建一个共享 Hub 与若干端点。 */
export function createLocalNetwork(ids: readonly string[]): { hub: LocalHub; transports: LocalTransport[] } {
  const hub = new LocalHub();
  return { hub, transports: ids.map((id) => new LocalTransport(id, hub)) };
}
