import { describe, expect, it, vi } from 'vitest';
import {
  resolvePersonaRequest,
  type PersonaGenerator,
} from './personaOrchestrator';

const request = {
  personaId: 'ai_huobao',
  phase: 'intro' as const,
  seed: 9,
  context: [],
};

describe('persona orchestrator', () => {
  it('validates engine output and waits for its real thinking delay before resolving', async () => {
    const engine: PersonaGenerator = {
      generate: vi.fn().mockResolvedValue({ text: '引擎真实输出', delayMs: 800 }),
    };
    const wait = vi.fn().mockResolvedValue(undefined);

    await expect(resolvePersonaRequest(engine, request, wait)).resolves.toEqual({
      output: { text: '引擎真实输出', delayMs: 800 },
      degraded: false,
    });
    expect(wait).toHaveBeenCalledWith(800);
  });

  it('fails closed to a validated response and keeps the round moving when generation rejects', async () => {
    const engine: PersonaGenerator = {
      generate: vi.fn().mockRejectedValue(new Error('offline')),
    };
    const wait = vi.fn().mockResolvedValue(undefined);

    const result = await resolvePersonaRequest(engine, request, wait);

    expect(result.degraded).toBe(true);
    expect(result.output.text).toBeTruthy();
    expect(result.output.delayMs).toBeGreaterThanOrEqual(800);
    expect(result.output.delayMs).toBeLessThanOrEqual(2200);
    expect(wait).toHaveBeenCalledWith(result.output.delayMs);
  });

  it('rejects malformed engine content instead of letting it enter the state machine', async () => {
    const engine: PersonaGenerator = {
      generate: vi.fn().mockResolvedValue({ text: '   ', delayMs: Number.NaN }),
    };

    const result = await resolvePersonaRequest(engine, request, async () => undefined);

    expect(result.degraded).toBe(true);
    expect(result.output.text.trim()).not.toBe('');
    expect(Number.isFinite(result.output.delayMs)).toBe(true);
  });

  it('rejects an unbounded suspicion delta', async () => {
    const engine: PersonaGenerator = {
      generate: vi.fn().mockResolvedValue({ text: '看似正常', delayMs: 800, suspicionDelta: 999 }),
    };

    const result = await resolvePersonaRequest(engine, request, async () => undefined);

    expect(result.degraded).toBe(true);
    expect(result.output.suspicionDelta).toBeUndefined();
  });
});
