// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGame } from '../game/gameMachine';
import { DialogueStage } from './DialogueStage';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderMessage(reducedMotion: boolean) {
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({
    matches: reducedMotion,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const game = createGame({ nickname: '玩家', avatarId: 'human_1', consent: false, seed: 2 });
  render(<DialogueStage
    seats={game.seats}
    aiStatus="AI 回应已加入对话"
    messages={[{ id: 'm1', seatId: game.seats[0].id, text: '逐字出现', createdAt: 1 }]}
  />);
}

describe('DialogueStage', () => {
  it('types visual text while exposing the complete message to assistive technology', () => {
    vi.useFakeTimers();
    renderMessage(false);

    const visual = screen.getByTestId('typed-message-m1');
    expect(visual).toHaveTextContent('');
    expect(screen.getByText('逐字出现', { selector: '.sr-only' })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(35));
    expect(visual).toHaveTextContent('逐');
  });

  it('shows the whole visual message immediately under reduced motion', () => {
    renderMessage(true);
    expect(screen.getByTestId('typed-message-m1')).toHaveTextContent('逐字出现');
  });
});
