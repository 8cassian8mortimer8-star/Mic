// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAudioEngine } from './audioEngine';

afterEach(() => {
  vi.useRealTimers();
});

describe('createAudioEngine', () => {
  it('degrades to disabled without throwing when AudioContext creation fails', async () => {
    const engine = createAudioEngine({
      AudioContext: class ThrowingAudioContext {
        constructor() {
          throw new Error('audio unavailable');
        }
      },
    });

    await expect(engine.play('vote:cast')).resolves.toBeUndefined();
    expect(engine.state).toBe('disabled');
  });

  it('stops a named looping event without stopping unrelated engine state', async () => {
    vi.useFakeTimers();
    let oscillators = 0;
    class FakeAudioContext {
      state = 'running';
      currentTime = 0;
      destination = {};
      createOscillator() {
        oscillators += 1;
        return {
          type: 'sine',
          frequency: { setValueAtTime() {} },
          connect() {},
          start() {},
          stop() {},
        };
      }
      createGain() {
        return {
          gain: {
            setValueAtTime() {},
            exponentialRampToValueAtTime() {},
          },
          connect() {},
        };
      }
      async resume() {}
      async close() {}
    }
    const engine = createAudioEngine({ AudioContext: FakeAudioContext });

    await engine.play('ai:thinking');
    vi.advanceTimersByTime(650);
    expect(oscillators).toBe(2);

    engine.stop('ai:thinking');
    vi.advanceTimersByTime(2_000);
    expect(oscillators).toBe(2);
    expect(engine.state).toBe('enabled');
  });
});
