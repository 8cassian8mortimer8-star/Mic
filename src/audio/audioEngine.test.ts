import { describe, expect, it } from 'vitest';
import { createAudioEngine } from './audioEngine';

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
});
