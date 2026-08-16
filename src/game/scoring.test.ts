import { describe, expect, it } from 'vitest';
import {
  analyzeSuspicion,
  calculateScore,
  rankBestDisguisedAi,
  scoreSuspicion,
} from './scoring';

describe('scoring', () => {
  it('awards the maximum score when the player stays hidden, identifies AI, and completes a natural response', () => {
    expect(calculateScore({
      aiVotesForHuman: 0,
      guessedBestAi: true,
      completed: true,
      naturalness: 10,
    }).total).toBe(100);
  });

  it('never lets a poor round create a negative score', () => {
    expect(calculateScore({
      aiVotesForHuman: 5,
      guessedBestAi: false,
      completed: false,
      naturalness: 0,
    }).total).toBe(0);
  });

  it('clamps every score component to its UI-safe range and explains the result', () => {
    const score = calculateScore({
      aiVotesForHuman: -4,
      guessedBestAi: true,
      completed: true,
      naturalness: 99,
    });

    expect(score).toMatchObject({ hiding: 50, identification: 30, completion: 10, naturalness: 10, total: 100 });
    expect(score.reasons).toHaveLength(4);
  });

  it('keeps a malformed vote count from breaking the score range', () => {
    const score = calculateScore({
      aiVotesForHuman: Number.NaN,
      guessedBestAi: true,
      completed: true,
      naturalness: Number.NaN,
    });

    expect(score).toMatchObject({ hiding: 50, naturalness: 0, total: 90 });
  });

  it('treats a measured, concrete response as less suspicious and exposes human-readable reasons', () => {
    const input = { responseMs: 3500, text: '昨晚煮面还把蛋煎糊了。' };

    expect(scoreSuspicion(input)).toBeLessThan(0);
    expect(analyzeSuspicion(input).reasons).toContain('回应节奏自然');
  });

  it('ranks the least suspicious AI as the best disguised one and keeps input order for ties', () => {
    expect(rankBestDisguisedAi({
      candidates: [
        { id: 'ai-1', suspicion: 3 },
        { id: 'ai-2', suspicion: -2 },
        { id: 'ai-3', suspicion: -2 },
      ],
    })).toBe('ai-2');
  });
});
