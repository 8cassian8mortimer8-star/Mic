// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PhaseHeader } from './PhaseHeader';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('PhaseHeader', () => {
  it('renders and advances a tabular countdown from the phase deadline', () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    render(
      <PhaseHeader
        phase="intro"
        timing={{ phaseStartedAt: 10_000, phaseEndsAt: 40_000, elapsedMs: 10_000 }}
      />,
    );

    expect(screen.getByRole('timer', { name: '剩余时间' })).toHaveTextContent('00:30');
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.getByRole('timer', { name: '剩余时间' })).toHaveTextContent('00:29');
  });

  it('renders a phase status instead of a fabricated timer without a deadline', () => {
    render(
      <PhaseHeader phase="lobby" timing={{ phaseStartedAt: 10_000, elapsedMs: 0 }} />,
    );

    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.getByText('进行中')).toBeInTheDocument();
  });
});
