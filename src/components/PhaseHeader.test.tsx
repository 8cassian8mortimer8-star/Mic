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
        active
        phaseComplete={false}
      />,
    );

    expect(screen.getByRole('timer', { name: '剩余时间' })).toHaveTextContent('00:30');
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.getByRole('timer', { name: '剩余时间' })).toHaveTextContent('00:29');
  });

  it('renders a phase status instead of a fabricated timer without a deadline', () => {
    render(
      <PhaseHeader
        phase="lobby"
        timing={{ phaseStartedAt: 10_000, elapsedMs: 0 }}
        active
        phaseComplete={false}
      />,
    );

    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.getByText('进行中')).toBeInTheDocument();
  });

  it('clears the countdown as soon as a submitted phase becomes complete', () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const timing = { phaseStartedAt: 10_000, phaseEndsAt: 40_000, elapsedMs: 10_000 };
    const { rerender } = render(
      <PhaseHeader phase="intro" timing={timing} active phaseComplete={false} />,
    );

    expect(screen.getByRole('timer', { name: '剩余时间' })).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(1);

    rerender(
      <PhaseHeader phase="intro" timing={timing} active={false} phaseComplete />,
    );

    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.getByText('可继续')).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(0);
    act(() => vi.advanceTimersByTime(5_000));
    expect(screen.getByText('可继续')).toBeInTheDocument();
  });

  it('stops its interval when the deadline reaches zero', () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    render(
      <PhaseHeader
        phase="intro"
        timing={{ phaseStartedAt: 10_000, phaseEndsAt: 11_000, elapsedMs: 10_000 }}
        active
        phaseComplete={false}
      />,
    );

    expect(vi.getTimerCount()).toBe(1);
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.getByRole('timer', { name: '剩余时间' })).toHaveTextContent('00:00');
    expect(vi.getTimerCount()).toBe(0);
  });
});
