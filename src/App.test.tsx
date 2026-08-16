// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ComponentProps, ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import type { StorageLike } from './data/playerDataStore';
import { quickReplies } from './game/content';
import { createGame, gameReducer, toSnapshot } from './game/gameMachine';
import { PersonaEngine, type PersonaOutput, type PersonaRequest } from './game/personaEngine';
import type { AudioEngine, AudioEvent } from './audio/audioEngine';

vi.mock('./scene3d/TavernView', () => ({
  TavernView: () => <div data-testid="3d-tavern" />,
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

class InspectableStorage implements StorageLike {
  readonly values = new Map<string, string>();
  writes = 0;

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.writes += 1;
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

class RejectingPersonaEngine extends PersonaEngine {
  override generate(): Promise<PersonaOutput> {
    return Promise.reject(new Error('persona service unavailable'));
  }
}

class RecordingAudioEngine implements AudioEngine {
  state = 'enabled' as const;
  readonly played: AudioEvent[] = [];
  readonly stopped: AudioEvent[] = [];

  async play(event: AudioEvent) {
    this.played.push(event);
  }

  setMuted() {}

  stop(event: AudioEvent) {
    this.stopped.push(event);
  }

  stopLoops() {}

  async dispose() {}
}

class DeferredPersonaEngine extends PersonaEngine {
  private readonly resolvers: Array<(output: PersonaOutput) => void> = [];

  override generate(): Promise<PersonaOutput> {
    return new Promise((resolve) => {
      this.resolvers.push(resolve);
    });
  }

  resolveAll() {
    for (const resolve of this.resolvers.splice(0)) {
      resolve({ text: '引擎完成', delayMs: 800 });
    }
  }
}

class RecordingPersonaEngine extends PersonaEngine {
  readonly requests: PersonaRequest[] = [];

  override async generate(request: PersonaRequest): Promise<PersonaOutput> {
    this.requests.push(request);
    return { text: `引擎真实输出-${request.personaId}`, delayMs: 800 };
  }
}

class ControlledPersonaDelay {
  readonly delays: number[] = [];
  private readonly resolvers: Array<() => void> = [];

  readonly wait = (delayMs: number) => {
    this.delays.push(delayMs);
    return new Promise<void>((resolve) => this.resolvers.push(resolve));
  };

  resolveAll() {
    for (const resolve of this.resolvers.splice(0)) resolve();
  }
}

const immediatePersonaDelay = async () => undefined;

function TestApp(props: ComponentProps<typeof App>) {
  return <App personaDelay={immediatePersonaDelay} {...props} />;
}

async function flushPersonaWork() {
  await act(async () => {
    for (let index = 0; index < 12; index += 1) await Promise.resolve();
  });
}

function enterIntro(app: ReactElement) {
  render(app);
  fireEvent.click(screen.getByRole('button', { name: '不同意，继续试玩' }));
  fireEvent.change(screen.getByRole('textbox', { name: '玩家昵称' }), {
    target: { value: '小明' },
  });
  fireEvent.click(screen.getByRole('button', { name: '加入对局' }));
  fireEvent.click(screen.getByRole('button', { name: '开始游戏' }));
}

async function playFromLobbyToReveal() {
  fireEvent.change(screen.getByRole('textbox', { name: '玩家昵称' }), {
    target: { value: '小明' },
  });
  fireEvent.click(screen.getByRole('button', { name: '加入对局' }));
  fireEvent.click(screen.getByRole('button', { name: '开始游戏' }));

  fireEvent.click(screen.getAllByRole('button', { name: /^快捷回复：/ })[0]);
  fireEvent.click(screen.getByRole('button', { name: '提交介绍' }));
  await flushPersonaWork();
  fireEvent.click(screen.getByRole('button', { name: '进入探测' }));

  fireEvent.click(screen.getByRole('button', { name: '抽取问题' }));
  fireEvent.click(screen.getAllByRole('radio', { name: /^问题：/ })[0]);
  fireEvent.click(screen.getAllByRole('radio', { name: /^目标：/ })[0]);
  fireEvent.click(screen.getByRole('button', { name: '发送探测' }));
  await flushPersonaWork();
  fireEvent.click(screen.getByRole('radio', { name: '印象：自然' }));
  fireEvent.click(screen.getByRole('button', { name: '进入追问' }));
  await flushPersonaWork();

  fireEvent.click(screen.getAllByRole('button', { name: /^快捷回复：/ })[0]);
  fireEvent.click(screen.getByRole('button', { name: '提交回答' }));
  fireEvent.click(screen.getByRole('button', { name: '进入共创' }));

  fireEvent.click(screen.getAllByRole('button', { name: /^快捷回复：/ })[0]);
  fireEvent.click(screen.getByRole('button', { name: '提交任务' }));
  await flushPersonaWork();
  fireEvent.click(screen.getByRole('button', { name: '进入投票' }));

  fireEvent.click(screen.getAllByRole('radio', { name: /^投票给：/ })[0]);
  fireEvent.click(screen.getByRole('button', { name: '确认投票' }));
  await flushPersonaWork();
  fireEvent.click(screen.getByRole('button', { name: '开始揭晓' }));
}

async function playFromLobbyToSettlement() {
  await playFromLobbyToReveal();
  fireEvent.click(screen.getByRole('button', { name: '跳过揭晓' }));

  expect(screen.getAllByRole('heading', { name: '本局结算' })).not.toHaveLength(0);
}

describe('App', () => {
  it('keeps the 3D tavern present and exposes no 2D view switch', async () => {
    render(<TestApp storage={new InspectableStorage()} />);

    expect(await screen.findByTestId('3d-tavern')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /2D|3D 酒馆/ })).not.toBeInTheDocument();
  });

  it('offers to continue an unfinished compatible snapshot and restores through the game action', () => {
    const storage = new InspectableStorage();
    const storeGame = gameReducer(createGame({
      nickname: '恢复玩家',
      avatarId: 'human_1',
      consent: true,
      seed: 77,
      startedAt: 1_000,
    }), { type: 'ADVANCE', at: 1_001 });
    storage.setItem('whos-real:player-session:v1', JSON.stringify(toSnapshot(storeGame)));

    render(<TestApp storage={storage} />);

    expect(screen.getByRole('heading', { name: '发现未完成对局' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '继续对局' }));
    expect(screen.getByRole('heading', { name: '自我介绍' })).toBeInTheDocument();
    expect(screen.getByText('恢复玩家')).toBeInTheDocument();
  });

  it('deletes the unfinished snapshot before starting over', () => {
    const storage = new InspectableStorage();
    const unfinished = gameReducer(createGame({
      nickname: '旧玩家', avatarId: 'human_1', consent: true, seed: 11, startedAt: 1_000,
    }), { type: 'ADVANCE', at: 1_001 });
    storage.setItem('whos-real:player-session:v1', JSON.stringify(toSnapshot(unfinished)));

    render(<TestApp storage={storage} />);
    fireEvent.click(screen.getByRole('button', { name: '重新开始' }));

    expect(storage.values.size).toBe(0);
    expect(screen.getByRole('heading', { name: '开始之前' })).toBeInTheDocument();
  });

  it('shows a safe recovery error for an unknown archive and can clear it to start new', () => {
    const storage = new InspectableStorage();
    storage.setItem('whos-real:player-session:v1', JSON.stringify({ schemaVersion: 99 }));

    render(<TestApp storage={storage} />);

    expect(screen.getByRole('alert')).toHaveTextContent('无法读取设备上的保存数据');
    fireEvent.click(screen.getByRole('button', { name: '清除旧存档并开始新对局' }));
    expect(storage.values.size).toBe(0);
    expect(screen.getByRole('heading', { name: '开始之前' })).toBeInTheDocument();
  });

  it('derives an explicit waiting status for the lobby', () => {
    render(<TestApp storage={new InspectableStorage()} />);
    fireEvent.click(screen.getByRole('button', { name: '不同意，继续试玩' }));
    fireEvent.change(screen.getByRole('textbox', { name: '玩家昵称' }), {
      target: { value: '小明' },
    });
    fireEvent.click(screen.getByRole('button', { name: '加入对局' }));

    expect(screen.getByText('等待开始')).toBeInTheDocument();
    expect(screen.getByText('准备中')).toBeInTheDocument();
  });

  it('keeps reveal in progress even though the result already exists', async () => {
    render(<TestApp storage={new InspectableStorage()} />);
    fireEvent.click(screen.getByRole('button', { name: '不同意，继续试玩' }));
    await playFromLobbyToReveal();

    expect(screen.getByText('身份揭晓中')).toBeInTheDocument();
    expect(screen.queryByText('可继续')).not.toBeInTheDocument();
  });

  it('derives a completed status for settlement', async () => {
    render(<TestApp storage={new InspectableStorage()} />);
    fireEvent.click(screen.getByRole('button', { name: '不同意，继续试玩' }));
    await playFromLobbyToSettlement();

    expect(screen.getByText('对局已完成')).toBeInTheDocument();
  });

  it('falls back to memory when the browser localStorage getter throws', () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('blocked', 'SecurityError');
      },
    });

    try {
      render(<TestApp />);
      fireEvent.click(screen.getByRole('button', { name: '不同意，继续试玩' }));
      expect(screen.getByRole('heading', { name: '游戏大厅' })).toBeInTheDocument();
    } finally {
      if (descriptor) Object.defineProperty(window, 'localStorage', descriptor);
    }
  });

  it('reports memory-only data through settlement when the localStorage getter throws', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('blocked', 'SecurityError');
      },
    });

    try {
      render(<TestApp />);
      fireEvent.click(screen.getByRole('checkbox', { name: /保存游戏进度/ }));
      fireEvent.click(screen.getByRole('button', { name: '同意并继续' }));
      await playFromLobbyToSettlement();

      expect(screen.queryByText('本局数据已保存在此设备。')).not.toBeInTheDocument();
      expect(screen.getByText('未能保存在此设备；本局数据仅保留在当前页面内存中。')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: '删除本局数据' }));
      expect(screen.getByRole('status')).toHaveTextContent('当前没有设备保存副本；当前结算仍在内存。');
      expect(screen.getByRole('status')).not.toHaveTextContent('设备持久数据');
    } finally {
      if (descriptor) Object.defineProperty(window, 'localStorage', descriptor);
    }
  });

  it('recovers from a rejected persona response without blocking the game', async () => {
    const audio = new RecordingAudioEngine();
    enterIntro(
      <TestApp
        storage={new InspectableStorage()}
        personaEngine={new RejectingPersonaEngine()}
        audioEngine={audio}
      />,
    );
    fireEvent.click(screen.getAllByRole('button', { name: /^快捷回复：/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: '提交介绍' }));

    expect(await screen.findByText('AI 回应暂不可用，游戏仍可继续')).toBeInTheDocument();
    expect(audio.played).toContain('ai:thinking');
    expect(audio.stopped).toContain('ai:thinking');
    fireEvent.click(screen.getByRole('button', { name: '进入探测' }));
    expect(screen.getByRole('heading', { name: '定向探测' })).toBeInTheDocument();
  });

  it('keeps AI thinking audio active until persona generation completes', async () => {
    const audio = new RecordingAudioEngine();
    const persona = new DeferredPersonaEngine();
    enterIntro(<TestApp storage={new InspectableStorage()} personaEngine={persona} audioEngine={audio} />);

    fireEvent.click(screen.getAllByRole('button', { name: /^快捷回复：/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: '提交介绍' }));
    expect(audio.played).toContain('ai:thinking');
    expect(audio.stopped).not.toContain('ai:thinking');

    await act(async () => Promise.resolve());
    persona.resolveAll();
    expect(await screen.findByText('AI 回应已加入对话')).toBeInTheDocument();
    expect(audio.stopped).toContain('ai:thinking');
  });

  it('keeps PersonaEngine output out of the dialogue until its delay resolves, then uses its context-aware content', async () => {
    const persona = new RecordingPersonaEngine();
    const delay = new ControlledPersonaDelay();
    enterIntro(<App
      storage={new InspectableStorage()}
      personaEngine={persona}
      personaDelay={delay.wait}
    />);

    fireEvent.click(screen.getAllByRole('button', { name: /^快捷回复：/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: '提交介绍' }));
    await flushPersonaWork();

    expect(delay.delays).toEqual([800, 800, 800, 800, 800]);
    expect(screen.getByRole('log')).not.toHaveTextContent('引擎真实输出');
    expect(persona.requests.every((request) => request.context.some((message) => message.seatId.includes('seat'))))
      .toBe(true);

    delay.resolveAll();
    await flushPersonaWork();
    expect(screen.getByRole('log')).toHaveTextContent('引擎真实输出');
  });

  it('dispatches phase deadlines and preserves current question and task replies', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    enterIntro(<TestApp storage={new InspectableStorage()} />);

    await act(async () => vi.advanceTimersByTime(30_000));
    await flushPersonaWork();
    expect(screen.getByRole('status')).toHaveTextContent('回答已提交');
    expect(screen.getByRole('log')).not.toHaveTextContent('对话尚未开始');
    fireEvent.click(screen.getByRole('button', { name: '进入探测' }));

    fireEvent.click(screen.getByRole('button', { name: '抽取问题' }));
    fireEvent.click(screen.getAllByRole('radio', { name: /^问题：/ })[0]);
    fireEvent.click(screen.getAllByRole('radio', { name: /^目标：/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: '发送探测' }));
    await flushPersonaWork();
    fireEvent.click(screen.getByRole('radio', { name: '印象：自然' }));
    fireEvent.click(screen.getByRole('button', { name: '进入追问' }));
    await flushPersonaWork();

    fireEvent.change(screen.getByRole('textbox', { name: '你的回答' }), {
      target: { value: '保留这段草稿' },
    });
    await act(async () => vi.advanceTimersByTime(30_000));
    expect(screen.getByRole('log')).toHaveTextContent('保留这段草稿');
    fireEvent.click(screen.getByRole('button', { name: '进入共创' }));

    const taskReply = screen.getAllByRole('button', { name: /^快捷回复：/ })[2].textContent!;
    fireEvent.click(screen.getAllByRole('button', { name: /^快捷回复：/ })[2]);
    await act(async () => vi.advanceTimersByTime(45_000));
    expect(screen.getByRole('log')).toHaveTextContent(taskReply);
  });

  it('still applies the neutral tag deadline after a pending probe response resolves', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    enterIntro(<TestApp storage={new InspectableStorage()} />);
    fireEvent.click(screen.getAllByRole('button', { name: /^快捷回复：/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: '提交介绍' }));
    await flushPersonaWork();
    fireEvent.click(screen.getByRole('button', { name: '进入探测' }));
    fireEvent.click(screen.getByRole('button', { name: '抽取问题' }));
    fireEvent.click(screen.getAllByRole('radio', { name: /^问题：/ })[0]);
    fireEvent.click(screen.getAllByRole('radio', { name: /^目标：/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: '发送探测' }));
    await flushPersonaWork();

    await act(async () => vi.advanceTimersByTime(45_000));

    expect(screen.getByRole('button', { name: '进入追问' })).toBeEnabled();
  });

  it('resets the question draft before task and uses a task default when empty', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    enterIntro(<TestApp storage={new InspectableStorage()} />);

    fireEvent.click(screen.getAllByRole('button', { name: /^快捷回复：/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: '提交介绍' }));
    await flushPersonaWork();
    fireEvent.click(screen.getByRole('button', { name: '进入探测' }));
    fireEvent.click(screen.getByRole('button', { name: '抽取问题' }));
    fireEvent.click(screen.getAllByRole('radio', { name: /^问题：/ })[0]);
    fireEvent.click(screen.getAllByRole('radio', { name: /^目标：/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: '发送探测' }));
    await flushPersonaWork();
    fireEvent.click(screen.getByRole('radio', { name: '印象：自然' }));
    fireEvent.click(screen.getByRole('button', { name: '进入追问' }));
    await flushPersonaWork();

    const questionReply = '只属于追问阶段的文字';
    fireEvent.change(screen.getByRole('textbox', { name: '你的回答' }), {
      target: { value: questionReply },
    });
    fireEvent.click(screen.getByRole('button', { name: '提交回答' }));
    fireEvent.click(screen.getByRole('button', { name: '进入共创' }));

    expect(screen.getByRole('textbox', { name: '你的任务回答' })).toHaveValue('');
    await act(async () => vi.advanceTimersByTime(45_000));

    const humanMessages = within(screen.getByRole('log'))
      .getAllByRole('listitem')
      .map((item) => item.textContent ?? '')
      .filter((message) => message.startsWith('小明：'));
    const taskMessage = humanMessages.at(-1)?.replace('小明：', '');
    expect(taskMessage).not.toBe(questionReply);
    expect(quickReplies.task).toContain(taskMessage);
  });

  it('explains that a deadline keeps current text and defaults only when empty', () => {
    enterIntro(<TestApp storage={new InspectableStorage()} />);

    expect(screen.getByText('30 秒后提交当前内容；内容为空时采用默认快捷话术。')).toBeInTheDocument();
  });

  it('announces when AI dialogue is added after the intro', async () => {
    render(<TestApp storage={new InspectableStorage()} />);

    fireEvent.click(screen.getByRole('button', { name: '不同意，继续试玩' }));
    fireEvent.change(screen.getByRole('textbox', { name: '玩家昵称' }), {
      target: { value: '小明' },
    });
    fireEvent.click(screen.getByRole('button', { name: '加入对局' }));
    fireEvent.click(screen.getByRole('button', { name: '开始游戏' }));
    fireEvent.click(screen.getAllByRole('button', { name: /^快捷回复：/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: '提交介绍' }));

    expect(await screen.findByText('AI 回应已加入对话')).toBeInTheDocument();
  });

  it('plays from declined consent through vote without writing persistent storage', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    const storage = new InspectableStorage();
    const audio = new RecordingAudioEngine();
    render(<TestApp storage={storage} audioEngine={audio} />);

    expect(screen.getByRole('checkbox', { name: /保存游戏进度/ })).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: '不同意，继续试玩' }));

    expect(screen.getByRole('heading', { name: '游戏大厅' })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: '玩家昵称' }), {
      target: { value: '小明' },
    });
    fireEvent.click(screen.getByRole('button', { name: '加入对局' }));

    expect(screen.getByRole('heading', { name: '等待就绪' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem', { name: /^座位/ })).toHaveLength(6);
    fireEvent.click(screen.getByRole('button', { name: '开始游戏' }));

    expect(screen.getByRole('heading', { name: '自我介绍' })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /^快捷回复：/ })[0]);
    expect(screen.getByText(/\d+ \/ 80 字/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '提交介绍' }));
    await flushPersonaWork();
    fireEvent.click(screen.getByRole('button', { name: '进入探测' }));

    expect(screen.getByRole('heading', { name: '定向探测' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '抽取问题' }));
    fireEvent.click(screen.getAllByRole('radio', { name: /^问题：/ })[0]);
    fireEvent.click(screen.getAllByRole('radio', { name: /^目标：/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: '发送探测' }));
    expect(screen.getByRole('button', { name: '重新抽取问题' })).toBeDisabled();
    await flushPersonaWork();
    fireEvent.click(screen.getByRole('radio', { name: '印象：自然' }));
    fireEvent.click(screen.getByRole('button', { name: '进入追问' }));
    await flushPersonaWork();

    expect(screen.getByRole('heading', { name: '反向追问' })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /^快捷回复：/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: '提交回答' }));
    fireEvent.click(screen.getByRole('button', { name: '进入共创' }));

    expect(screen.getByRole('heading', { name: '共创任务' })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /^快捷回复：/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: '提交任务' }));
    await flushPersonaWork();
    fireEvent.click(screen.getByRole('button', { name: '进入投票' }));

    expect(screen.getByRole('heading', { name: '最终投票' })).toBeInTheDocument();
    expect(audio.played).not.toContain('vote:countdown');
    act(() => vi.advanceTimersByTime(24_999));
    expect(audio.played).not.toContain('vote:countdown');
    act(() => vi.advanceTimersByTime(1));
    expect(audio.played).toContain('vote:countdown');
    fireEvent.click(screen.getAllByRole('radio', { name: /^投票给：/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: '确认投票' }));
    await flushPersonaWork();
    expect(audio.stopped).toContain('vote:countdown');

    expect(screen.getByRole('heading', { name: '最终投票' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('投票已提交，等待揭晓');
    expect(storage.writes).toBe(0);
    expect(storage.values.size).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: '开始揭晓' }));
    expect(screen.getAllByRole('heading', { name: '身份揭晓' })).not.toHaveLength(0);
  });
});
