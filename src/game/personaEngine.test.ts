import { describe, expect, it } from 'vitest';
import { PersonaEngine } from './personaEngine';

describe('PersonaEngine', () => {
  const engine = new PersonaEngine();

  it('returns identical output for an identical seeded request', async () => {
    const request = { personaId: 'ai_huobao', phase: 'intro' as const, seed: 42, context: [] };

    await expect(engine.generate(request)).resolves.toEqual(await engine.generate(request));
  });

  it('does not repeat the entire action sequence when the seed changes', async () => {
    const phases = ['intro', 'question1', 'question2', 'task', 'vote'] as const;
    const generateSequence = (seed: number) => Promise.all(
      phases.map((phase) => engine.generate({
        personaId: 'ai_huobao',
        phase,
        seed,
        context: [],
        candidateSeatIds: ['seat-1', 'seat-2'],
      })),
    );

    await expect(generateSequence(42)).resolves.not.toEqual(await generateSequence(43));
  });

  it('uses normalized conversation context in a repeatable reply', async () => {
    const baseRequest = { personaId: 'ai_huobao', phase: 'question1' as const, seed: 42 };
    const umbrellaContext = [{
      id: 'message-1',
      seatId: 'seat-human',
      text: '昨晚下雨，我把伞忘在咖啡店。',
      createdAt: 1,
    }];
    const ticketContext = [{
      id: 'message-1',
      seatId: 'seat-human',
      text: '上周出门，我把票根夹进书里。',
      createdAt: 1,
    }];

    const umbrellaReply = await engine.generate({ ...baseRequest, context: umbrellaContext });
    const repeatedUmbrellaReply = await engine.generate({ ...baseRequest, context: umbrellaContext });
    const ticketReply = await engine.generate({ ...baseRequest, context: ticketContext });

    expect(umbrellaReply).toEqual(repeatedUmbrellaReply);
    expect(umbrellaReply.text).toContain('昨晚下雨，我把伞忘在咖啡店。');
    expect(ticketReply.text).toContain('上周出门，我把票根夹进书里。');
    expect(umbrellaReply).not.toEqual(ticketReply);
  });

  it('keeps thinking delays in the UI-safe range and selects a supplied vote target', async () => {
    const output = await engine.generate({
      personaId: 'ai_wenyi',
      phase: 'vote',
      seed: 8,
      context: [],
      voteCandidates: [
        { id: 'seat-1', isHuman: true, suspicion: 8, tags: [] },
        { id: 'seat-2', isHuman: false, suspicion: -2, tags: [] },
      ],
    });

    expect(output.delayMs).toBeGreaterThanOrEqual(800);
    expect(output.delayMs).toBeLessThanOrEqual(2200);
    expect(['seat-1', 'seat-2']).toContain(output.voteFor);
  });

  it('returns a safe fallback instead of rejecting an unknown persona', async () => {
    await expect(engine.generate({
      personaId: 'missing-persona',
      phase: 'intro',
      seed: 1,
      context: [],
    })).resolves.toEqual({ text: '我先听听大家怎么说。', delayMs: 1200 });
  });
});
