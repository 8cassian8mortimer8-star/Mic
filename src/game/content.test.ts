import { describe, expect, it } from 'vitest';
import { personas, personaResponses, probes, quickReplies, tasks } from './content';

describe('offline game content', () => {
  it('ships the six named personas required for one complete table', () => {
    expect(personas.map((persona) => persona.id)).toEqual([
      'ai_shekong',
      'ai_xuebajuan',
      'ai_laoshiren',
      'ai_dushe',
      'ai_wenyi',
      'ai_huobao',
    ]);
  });

  it('offers probes for all three difficulty levels and enough shared tasks', () => {
    expect(probes.length).toBeGreaterThanOrEqual(20);
    expect(new Set(probes.flatMap((probe) => probe.tags.filter((tag) => tag.startsWith('level-'))))).toEqual(
      new Set(['level-1', 'level-2', 'level-3']),
    );
    expect(tasks.length).toBeGreaterThanOrEqual(10);
  });

  it('gives every persona varied lines for each playable AI action', () => {
    for (const persona of personas) {
      const variants = personaResponses[persona.id];
      expect(variants.intro.length).toBeGreaterThan(1);
      expect(variants.probe.length).toBeGreaterThan(1);
      expect(variants.question.length).toBeGreaterThan(1);
      expect(variants.task.length).toBeGreaterThan(1);
      expect(variants.vote.length).toBeGreaterThan(1);
    }
  });

  it('provides player quick replies for every player-writing phase', () => {
    expect(quickReplies.intro.length).toBeGreaterThan(0);
    expect(quickReplies.question.length).toBeGreaterThan(0);
    expect(quickReplies.task.length).toBeGreaterThan(0);
  });
});
