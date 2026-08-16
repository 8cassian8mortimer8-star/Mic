// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGame, gameReducer, type GameMachineState } from '../game/gameMachine';
import { PhaseHeader } from './PhaseHeader';

function createLobby(): GameMachineState {
  return createGame({
    nickname: 'Player',
    avatarId: 'human_1',
    consent: false,
    seed: 7,
    startedAt: 10_000,
  });
}

function createIntro(): GameMachineState {
  return gameReducer(createLobby(), { type: 'ADVANCE', at: 10_000 });
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('PhaseHeader', () => {
  it('renders and advances a tabular countdown from the phase deadline', () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    render(<PhaseHeader game={createIntro()} />);

    expect(screen.getByRole('timer', { name: '剩余时间' })).toHaveTextContent('00:30');
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.getByRole('timer', { name: '剩余时间' })).toHaveTextContent('00:29');
  });

  it('renders a phase status instead of a fabricated timer without a deadline', () => {
    render(<PhaseHeader game={createLobby()} />);

    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.getByText('等待开始')).toBeInTheDocument();
    expect(screen.getByText('准备中')).toBeInTheDocument();
  });

  it('keeps counting down while AI is pending, then clears it when every response resolves', () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const intro = createIntro();
    const { rerender } = render(<PhaseHeader game={intro} />);

    expect(screen.getByRole('timer', { name: '剩余时间' })).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(1);

    let submitted = gameReducer(intro, {
      type: 'SUBMIT_INTRO',
      text: 'hello everyone',
      at: 11_000,
    });
    rerender(<PhaseHeader game={submitted} />);

    expect(screen.getByRole('timer')).toBeInTheDocument();
    for (const turn of submitted.aiTurns.filter((candidate) => candidate.status === 'pending')) {
      submitted = gameReducer(submitted, {
        type: 'RESOLVE_AI_RESPONSE',
        requestId: turn.id,
        output: { text: 'engine output', delayMs: 800 },
        at: 11_800,
      });
    }
    rerender(<PhaseHeader game={submitted} />);

    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.getByText('可继续')).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(0);
    act(() => vi.advanceTimersByTime(5_000));
    expect(screen.getByText('可继续')).toBeInTheDocument();
  });

  it('stops its interval when the deadline reaches zero', () => {
    vi.useFakeTimers();
    vi.setSystemTime(39_000);
    render(<PhaseHeader game={createIntro()} />);

    expect(vi.getTimerCount()).toBe(1);
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.getByRole('timer', { name: '剩余时间' })).toHaveTextContent('00:00');
    expect(vi.getTimerCount()).toBe(0);
  });
});
