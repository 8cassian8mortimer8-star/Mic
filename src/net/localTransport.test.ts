import { describe, expect, it, vi } from 'vitest';
import { LocalHub, LocalTransport, createLocalNetwork } from './localTransport';
import type { NetMessage } from './transport';

describe('LocalTransport 回环传输', () => {
  it('广播：发送者以外的端点收到，发送者自己不收到', () => {
    const { transports } = createLocalNetwork(['host', 'a', 'b']);
    const [host, a, b] = transports;
    const hostRx = vi.fn();
    const aRx = vi.fn();
    const bRx = vi.fn();
    host.subscribe(hostRx);
    a.subscribe(aRx);
    b.subscribe(bRx);

    const msg: NetMessage = { type: 'ping', t:123 };
    a.send(msg);

    expect(hostRx).toHaveBeenCalledWith(msg);
    expect(bRx).toHaveBeenCalledWith(msg);
    expect(aRx).not.toHaveBeenCalled();
  });

  it('点对点投递只到目标端点', () => {
    const hub = new LocalHub();
    const a = new LocalTransport('a', hub);
    const b = new LocalTransport('b', hub);
    const aRx = vi.fn();
    const bRx = vi.fn();
    a.subscribe(aRx);
    b.subscribe(bRx);

    hub.deliver('b', { type: 'ping', t:1 });
    expect(bRx).toHaveBeenCalledTimes(1);
    expect(aRx).not.toHaveBeenCalled();
  });

  it('退订后不再收到消息', () => {
    const { transports } = createLocalNetwork(['a', 'b']);
    const [a, b] = transports;
    const bRx = vi.fn();
    const off = b.subscribe(bRx);
    off();
    a.send({ type: 'ping', t:1 });
    expect(bRx).not.toHaveBeenCalled();
  });

  it('close 后 send 抛错', () => {
    const { transports } = createLocalNetwork(['a', 'b']);
    const [a] = transports;
    a.close();
    expect(() => a.send({ type: 'ping', t:1 })).toThrow();
  });

  it('close 后不再收到消息', () => {
    const { transports } = createLocalNetwork(['a', 'b']);
    const [a, b] = transports;
    const bRx = vi.fn();
    b.subscribe(bRx);
    b.close();
    a.send({ type: 'ping', t:1 });
    expect(bRx).not.toHaveBeenCalled();
  });
});
