// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGame } from '../game/gameMachine';
import { RevealStage } from './RevealStage';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('RevealStage', () => {
  it('shows every seat and completes immediately when reduced motion is preferred', () => {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const onComplete = vi.fn();
    const game = createGame({ nickname: '玩家', avatarId: 'human_1', consent: false, seed: 3 });

    render(<RevealStage seats={game.seats} onComplete={onComplete} />);

    expect(screen.getAllByRole('listitem')).toHaveLength(6);
    expect(screen.queryByRole('button', { name: '跳过揭晓' })).not.toBeInTheDocument();
    expect(onComplete).not.toHaveBeenCalled();
    screen.getByRole('button', { name: '进入结算' }).click();
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
