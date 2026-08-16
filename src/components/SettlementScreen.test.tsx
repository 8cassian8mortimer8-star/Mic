// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPlayerDataStore, type StorageLike } from '../data/playerDataStore';
import { createGame, gameReducer, toSnapshot, type GameMachineState } from '../game/gameMachine';
import { DataManager } from './DataManager';
import { RevealStage } from './RevealStage';
import { SettlementScreen } from './SettlementScreen';

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>();

  getItem(key: string) {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    this.values.set(key, value);
  }

  removeItem(key: string) {
    this.values.delete(key);
  }
}

class RejectingSetStorage extends MemoryStorage {
  override setItem() {
    throw new DOMException('quota exceeded', 'QuotaExceededError');
  }
}

class RejectingRemoveStorage extends MemoryStorage {
  override removeItem() {
    throw new DOMException('blocked', 'SecurityError');
  }
}

function createSettledGame(consent = true): GameMachineState {
  let game = createGame({ nickname: '小明', avatarId: 'human_1', consent, seed: 7, startedAt: 0 });
  game = {
    ...game,
    phase: 'settlement',
    votes: Object.fromEntries(game.seats.map((seat) => [seat.id, game.seats[0].id])),
    score: 87,
    scoreBreakdown: {
      hiding: 40,
      identification: 30,
      completion: 10,
      naturalness: 7,
      total: 87,
      reasons: ['隐藏成功 +40', '识别 AI +30', '完成对局 +10', '自然表达 +7'],
    },
    bestDisguisedAiId: game.seats.find((seat) => !seat.isHuman)!.id,
    result: { revealedSeatId: game.seats[0].id, finalScore: 87 },
    messages: [{
      id: 'm-1',
      seatId: game.humanSeatId,
      text: '今天像一杯忘了加糖的咖啡。',
      createdAt: 1_000,
    }],
    profileReadyResult: {
      decisionTimesMs: [1_000],
      tagRevisionCount: 1,
      aiRecognition: { correct: 1, total: 1 },
    },
  };
  return game;
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('RevealStage', () => {
  it('reveals seats sequentially and lets the player skip the animation', () => {
    vi.useFakeTimers();
    const onComplete = vi.fn();
    const game = createSettledGame();

    render(<RevealStage seats={game.seats} onComplete={onComplete} revealIntervalMs={500} />);

    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    act(() => vi.advanceTimersByTime(500));
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: '跳过揭晓' }));

    expect(screen.getAllByRole('listitem')).toHaveLength(6);
    expect(screen.getByText('真人')).toBeInTheDocument();
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});

describe('SettlementScreen', () => {
  it('renders a bounded score, breakdown, vote map, profile, best AI and entertainment disclaimer', () => {
    const game = createSettledGame();
    const store = createPlayerDataStore(new MemoryStorage());

    render(<SettlementScreen game={game} dataStore={store} onRestart={vi.fn()} />);

    const meter = screen.getByRole('meter', { name: '本局得分' });
    expect(meter).toHaveAttribute('min', '0');
    expect(meter).toHaveAttribute('max', '100');
    expect(meter).toHaveAttribute('aria-valuenow', '87');
    expect(screen.getByRole('heading', { name: '得分明细' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'AI 投票图' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '你的玩家画像' })).toBeInTheDocument();
    expect(screen.getByText(/最佳伪装 AI/)).toBeInTheDocument();
    expect(screen.getByText('仅供游戏娱乐，不构成任何人格或心理判断。')).toBeInTheDocument();
    expect(screen.getByRole('figure', { name: '本局名场面' })).toHaveTextContent('今天像一杯忘了加糖的咖啡。');
    expect(screen.getByRole('figure', { name: '本局名场面' }))
      .toContainElement(screen.getByRole('img', { name: '活宝乐子人名场面主形象' }));
    expect(screen.getByRole('img', { name: '活宝乐子人名场面主形象' }))
      .toHaveAttribute('src', '/assets/avatars/main-ip-huobao.webp');
    expect(screen.getByText('87 / 100', { selector: 'strong' })).toBeVisible();
  });
});

describe('DataManager', () => {
  it('exposes inspect, delete, and a twice-confirmed Blob export for consented sessions', () => {
    const storage = new MemoryStorage();
    const store = createPlayerDataStore(storage);
    const snapshot = toSnapshot(createSettledGame());
    const persistenceResult = store.saveSession(snapshot, true);
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:session');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    render(
      <DataManager
        snapshot={snapshot}
        dataStore={store}
        consent
        persistenceResult={persistenceResult}
      />,
    );

    expect(screen.getByText('本局数据已保存在此设备。')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '查看本局数据' }));
    expect(screen.getByRole('region', { name: '本局数据详情' })).toHaveTextContent('schemaVersion');
    fireEvent.click(screen.getByRole('button', { name: '导出本局数据' }));
    expect(screen.getByRole('dialog', { name: '确认导出本局数据' })).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toHaveTextContent('用于后续 AI 训练');
    expect(screen.getByRole('dialog')).toHaveTextContent('基础脱敏无法识别所有个人信息');
    expect(screen.getByRole('dialog')).toHaveTextContent('请人工检查');
    expect(createObjectURL).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '确认导出' }));
    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(createObjectURL.mock.calls[0][0]).toBeInstanceOf(Blob);

    fireEvent.click(screen.getByRole('button', { name: '删除本局数据' }));
    expect(screen.getByRole('status')).toHaveTextContent('已删除设备上的保存副本，当前结算仍在内存');
    expect(screen.queryByText('本局数据已保存在此设备。')).not.toBeInTheDocument();
  });

  it('separates consent withdrawal, one-game deletion, and clearing every saved game', () => {
    const storage = new MemoryStorage();
    const store = createPlayerDataStore(storage);
    const first = toSnapshot(createSettledGame(true));
    const secondGame = createSettledGame(true);
    secondGame.startedAt += 1_000;
    secondGame.randomSeed += 1;
    const second = toSnapshot(secondGame);
    const firstSaved = store.saveSession(first, true);
    store.saveSession(second, true);

    render(<DataManager snapshot={first} dataStore={store} consent persistenceResult={firstSaved} />);

    fireEvent.click(screen.getByRole('button', { name: '撤回保存授权' }));
    expect(screen.getByRole('status')).toHaveTextContent('已撤回本局保存授权');
    expect(store.listSessions()).toHaveLength(2);
    expect(store.listSessions().find((session) => session.sessionId === firstSaved.sessionId)?.consent.withdrawnAt)
      .toEqual(expect.any(Number));

    fireEvent.click(screen.getByRole('button', { name: '删除本局数据' }));
    expect(store.listSessions()).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: '清空全部保存对局' }));
    expect(screen.getByRole('status')).toHaveTextContent('已清空设备上的全部保存对局，当前结算仍在内存');
    expect(store.listSessions()).toEqual([]);
  });

  it('does not claim non-consented session data was saved', () => {
    const store = createPlayerDataStore(new MemoryStorage());
    const snapshot = toSnapshot(createSettledGame(false));
    store.saveSession(snapshot, false);

    render(<DataManager snapshot={snapshot} dataStore={store} consent={false} />);

    expect(screen.queryByText(/已保存在此设备/)).not.toBeInTheDocument();
    expect(screen.getByText('本局数据仅保留在当前页面内存中，关闭页面后不会恢复。')).toBeInTheDocument();
  });

  it('reports memory fallback when a consented save fails', () => {
    const store = createPlayerDataStore(new RejectingSetStorage());
    const snapshot = toSnapshot(createSettledGame(true));
    const persistenceResult = store.saveSession(snapshot, true);

    render(
      <DataManager
        snapshot={snapshot}
        dataStore={store}
        consent
        persistenceResult={persistenceResult}
      />,
    );

    expect(screen.queryByText('本局数据已保存在此设备。')).not.toBeInTheDocument();
    expect(screen.getByText('未能保存在此设备；本局数据仅保留在当前页面内存中。')).toBeInTheDocument();
  });

  it('reports device deletion failure instead of claiming persistent deletion', () => {
    const store = createPlayerDataStore(new RejectingRemoveStorage());
    const snapshot = toSnapshot(createSettledGame(true));
    const persistenceResult = store.saveSession(snapshot, true);

    render(
      <DataManager
        snapshot={snapshot}
        dataStore={store}
        consent
        persistenceResult={persistenceResult}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '删除本局数据' }));

    expect(screen.getByRole('status')).toHaveTextContent('无法删除设备上的保存副本；当前结算仍在内存。');
    expect(screen.getByRole('status')).not.toHaveTextContent(/^本局数据已删除。$/);
  });
});
